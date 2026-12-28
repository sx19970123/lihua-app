import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { mioSource } from './runtime.mjs'

const source = (platform, file) => import(mioSource('shared/mio/motion/' + file + '.ts', new Set([platform])))
const { createMotion: webMotion } = await source('WEB', 'index')
const { web } = await source('WEB', 'platform/web/web')
const { createMotionEngine } = await source('WEB', 'core/engine')

function element() {
    const values = {}, animations = []
    return {
        values, animations,
        ownerDocument: { timeline: { currentTime: 123 } },
        style: {
            getPropertyValue(key) { return values[key] || '' },
            getPropertyPriority() { return '' },
            setProperty(key, value) { values[key] = value }
        },
        animate(frames, options) {
            const player = { frames, options, cancel() { this.stopped = true; this.oncancel?.() } }
            animations.push(player)
            return player
        },
        get x() { return values.transform ? parseFloat(values.transform.split('(')[1]) : 0 }
    }
}

function engine(backend) {
    let now = 0
    const pending = new Set()
    const api = createMotionEngine({}, backend, {
        now: () => now,
        subscribe(fn) { pending.add(fn); return () => pending.delete(fn) }
    })
    return { api, pending, tick(ms) { now += ms; for (const fn of pending) fn(now) } }
}
const timing = { duration: 100, ease: 'linear' }

test('Web 中断按浏览器当前帧交接，初始等待和反向偏移只计算一次', () => {
    const { api, tick, pending } = engine(web), a = element()
    const job = api.keyframes(a, [{ x: 0 }, { x: 100 }], { ...timing, startDelay: 40 })
    tick(23)
    a.animations.at(-1).currentTime = 15
    job.pause()
    job.resume()
    assert.equal(a.animations.at(-1).options.delay, 25)
    tick(63)
    a.animations.at(-1).currentTime = 75
    assert.equal(job.time, 50)
    job.reverse()
    assert.equal(a.x, 50)
    assert.equal(a.animations.at(-1).options.delay, -50)
    tick(5)
    a.animations.at(-1).currentTime = 16
    const next = api.to(a, { x: 0, ...timing })
    assert.equal(a.x, 34)
    assert.equal(job.state, 'cancelled')
    tick(50)
    a.animations.at(-1).currentTime = null
    next.cancel()
    assert.equal(a.x, 17)
    assert.equal(pending.size, 0)
})

test('Web 相对位移和透明度共用循环，首次等待不计入单轮时长，换向或跳转后不重复等待', () => {
    const { api, tick, pending } = engine(web), a = element()
    const frames = [{ x: -100, opacity: 0 }, { x: 0, opacity: 1 }, { x: 100, opacity: 0 }]
    const job = api.keyframes(a, frames, { ...timing, translateUnit: '%', repeat: -1, startDelay: 40 })
    assert.equal(job.path, 'web')
    assert.equal(job.duration, 100)
    assert.equal(a.animations.length, 1)
    const first = a.animations[0]
    assert.equal(first.options.delay, 40)
    assert.match(first.frames[0].transform, /-100%, 0%/)
    assert.deepEqual(first.frames.map(f => f.opacity), [0, 1, 0])
    tick(13)
    job.pause()
    tick(30)
    assert.equal(job.time, 0)
    job.resume()
    assert.equal(a.animations.at(-1).options.delay, 27)
    tick(152)
    job.pause()
    assert.equal(job.time, 25)
    assert.match(a.values.transform, /-50%, 0%/)
    assert.equal(a.values.opacity, '0.5')
    job.seek(160)
    job.reverse()
    job.resume()
    assert.equal(a.animations.at(-1).options.delay, -40)
    assert.equal(pending.size, 0)
    assert.throws(() => api.keyframes(a, frames, { startDelay: Infinity }), RangeError)
    assert.throws(() => api.keyframes(a, frames, { translateUnit: 'em' }), RangeError)
    assert.equal(job.state, 'running')
    api.dispose()
    assert.ok(a.animations.every(p => p.stopped))
})

test('Web 曲线不同的循环分别提交，负延迟直接从对应相位开始，回退后沿用百分比', () => {
    const { api, tick, pending } = engine(web), a = element()
    const frames = [{ x: -100 }, { x: 100 }]
    const job = api.keyframes(a, frames, { ...timing, translateUnit: '%', repeat: -1, startDelay: -125 })
    assert.equal(a.animations.length, 1)
    assert.equal(job.time, 25)
    assert.equal(a.animations[0].options.delay, -25)
    assert.match(a.values.transform, /-50%, 0%/)
    tick(15)
    a.animations[0].oncancel()
    assert.equal(job.path, 'script')
    assert.match(a.values.transform, /-20%, 0%/)
    tick(25)
    assert.match(a.values.transform, /30%, 0%/)
    job.cancel()
    const b = element()
    api.timeline({ repeat: -1 }).to(b, { ...timing, x: 30 })
        .to(b, { ...timing, opacity: 0, ease: 'ease-in' }, 0).play()
    assert.equal(b.animations.length, 2)
    api.dispose()
    assert.equal(pending.size, 0)
})

test('不支持 Web Animations 时首次等待支持暂停、接管、跳转和迟到的首帧', () => {
    const { api, tick, pending } = engine(web), a = element()
    delete a.animate
    const run = () => api.keyframes(a, [{ x: 0 }, { x: 100 }], { ...timing, startDelay: 90, repeat: -1 })
    const first = run()
    tick(30)
    assert.equal(first.time, 0)
    first.pause()
    assert.equal(pending.size, 0)
    tick(1000)
    first.resume()
    tick(83)
    assert.equal(a.x, 23)
    tick(100)
    assert.equal(a.x, 23)
    const next = run()
    assert.equal(first.state, 'cancelled')
    tick(15)
    next.seek(59)
    assert.equal(a.x, 59)
    tick(16)
    assert.equal(a.x, 75)
    run()
    api.dispose()
    assert.equal(pending.size, 0)
})

test('Web 多节点、独立缓动共用文档时间，最后一条完成才释放填充并提交终态', () => {
    const a = element(), b = element()
    const { api, pending } = engine(web)
    let count = 0
    const job = api.timeline({ onComplete() { count++ } })
        .to([a, b], { ...timing, x: 100, stagger: 50 })
        .to(a, { opacity: 0, duration: 100, ease: 'ease-in' }, 0).play()
    assert.equal(job.path, 'web')
    assert.equal(pending.size, 0)
    const all = [...a.animations, ...b.animations]
    assert.deepEqual(all.map(a => a.startTime), [123, 123, 123])
    assert.equal(all[0].frames[0].easing, 'cubic-bezier(0.42,0,1,1)')
    assert.equal(all[2].options.duration, 150)
    assert.equal(all[2].frames[1].offset, 1 / 3)
    all[0].onfinish()
    all[2].onfinish()
    assert.equal(job.state, 'running')
    all[1].onfinish()
    assert.equal(count, 1)
    assert.ok(all.every(a => a.stopped && !a.onfinish && !a.oncancel))
    assert.equal(b.x, 100)
    assert.equal(a.values.opacity, '0')
})

test('Web 反播、暂停和重新接管保留已播放的相位，忽略上一轮通知', () => {
    const a = element(), { api, tick } = engine(web)
    const h = api.to(a, { ...timing, x: 100 })
    tick(40)
    const old = a.animations[0].onfinish
    h.pause()
    assert.equal(a.x, 40)
    h.reverse()
    h.resume()
    assert.equal(a.animations.at(-1).options.delay, -60)
    assert.match(a.animations.at(-1).frames[0].transform, /100px/)
    old()
    assert.equal(h.state, 'running')
    tick(10)
    const repeat = api.to(a, { ...timing, x: 200, repeat: -1, yoyo: true })
    assert.equal(h.state, 'cancelled')
    assert.equal(a.x, 30)
    repeat.seek(535)
    const player = a.animations.at(-1)
    assert.equal(player.options.iterations, Infinity)
    assert.equal(player.options.direction, 'alternate')
    assert.equal(player.options.delay, -135)
    api.dispose()
    assert.ok(player.stopped)
})

test('Web 部分提交失败、浏览器撤销或混合效果都由同一个时钟整组接续', () => {
    const a = element(), b = element(), { api, tick, pending } = engine(web)
    b.animate = () => { throw new Error('refused') }
    const first = api.to([a, b], { ...timing, x: 100 })
    assert.equal(first.path, 'script')
    assert.ok(a.animations[0].stopped)
    tick(50)
    assert.equal(a.x, b.x)
    assert.equal(a.x, 50)
    const second = api.to(a, { ...timing, x: 150, opacity: 0 })
    tick(20)
    a.animations.at(-1).oncancel()
    assert.equal(second.path, 'script')
    assert.equal(a.x, 70)
    assert.equal(pending.size, 1)
    tick(80)
    assert.equal(a.x, 150)
    assert.equal(pending.size, 0)
    const mixed = api.timeline().to(a, { x: 0 }).to(api.effect(0, () => {}), { value: 10 }).play()
    assert.equal(mixed.path, 'script')
    assert.equal(a.animations.length, 3)
    api.dispose()
    const forced = webMotion({ driver: 'script' }).to(a, { ...timing, x: 0 })
    assert.equal(forced.path, 'script')
    forced.finish()
    assert.equal(a.animations.length, 3)
})

test('Web 主指针捕获、次指忽略、正交滚动、丢失捕获、离开页面与注销', () => {
    const a = element(), api = webMotion()
    const events = new Map(), win = new Map()
    const listen = map => ({
        addEventListener(k, v) { map.set(k, v) },
        removeEventListener(k, v) { assert.equal(map.get(k), v); map.delete(k) }
    })
    const area = Object.assign(element(), listen(events), {
        setPointerCapture(id) { this.id = id }, hasPointerCapture(id) { return id === this.id },
        releasePointerCapture() { this.id = null }
    })
    area.ownerDocument.defaultView = { ...listen(win), PointerEvent: class {} }
    area.values['touch-action'] = 'manipulation'
    const drag = api.bindDrag(area, { axis: 'x', range: [0, 100],
        bindings: [{ target: a, property: 'x', output: [0, 100] }] })
    assert.equal(drag.path, 'web')
    assert.equal(drag.reason, null)
    assert.equal(area.values['touch-action'], 'pan-y pinch-zoom')
    const send = (kind, x = 0, y = 0, id = 1) => events.get(kind)({
        pointerId: id, isPrimary: id === 1, button: 0, clientX: x, clientY: y
    })
    send('pointerdown')
    send('pointermove', 35, 0, 2)
    assert.equal(a.x, 0)
    send('pointermove', 35)
    assert.equal(a.x, 35)
    send('lostpointercapture')
    assert.equal(a.x, 0)
    send('pointerdown')
    send('pointermove', 1, 30)
    send('pointermove', 80)
    send('pointerup')
    assert.equal(a.x, 0)
    send('pointerdown')
    send('pointermove', 12)
    win.get('blur')()
    assert.equal(a.x, 0)
    send('pointerdown')
    api.dispose()
    assert.equal(area.id, null)
    assert.equal(events.size + win.size, 0)
    assert.equal(area.values['touch-action'], 'manipulation')
    assert.equal(drag.path, 'web')
})

const { createMotion: wxMotion, onMotionDrag } = await source('MP-WEIXIN', 'index')
const { clock } = await source('MP-WEIXIN', 'core/clock')

function timers(t) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(clock, 'now', () => Date.now())
    return ms => t.mock.timers.tick(ms)
}

test('微信普通场景用共享进度同步文字颜色、背景和位移', () => {
    const api = wxMotion(), title = element(), marker = element(), p = api.value(0)
    const scene = api.scene(s => {
        const ink = s.mixColor('#f00', '#00f', p)
        s.bind(title, { color: ink })
        s.bind(marker, { backgroundColor: ink, x: p.mul(160) })
    })
    assert.equal(scene.path, 'script')
    p.set(.5)
    assert.equal(title.values.color, 'rgba(128,0,128,1)')
    assert.equal(marker.values['background-color'], title.values.color)
    assert.equal(marker.x, 80)
    api.dispose()
})

test('微信滚动只向 scroll-view 下发变化的坐标，首次量测未返回也能定位', () => {
    const api = wxMotion(), box = element(), commands = []
    Object.assign(box, { tagName: 'SCROLL-VIEW', getAttribute: k => k === 'id' ? 'strip' : null, scrollLeft: NaN, scrollTop: NaN,
        scrollTo(options) { commands.push(options) } })
    const x = api.value(20), y = api.value(40), alpha = api.value(1)
    api.scene(s => s.bind(box, { scrollLeft: x, scrollTop: y, opacity: alpha }))
    assert.deepEqual(commands, [{ left: 20, top: 40, animated: false }])
    box.scrollLeft = 84
    alpha.set(.5)
    y.set(-5)
    x.set(72)
    assert.deepEqual(commands.slice(1), [{ top: 0, animated: false }, { left: 72, animated: false }])
    assert.equal(box.scrollLeft, 84)
    assert.throws(() => api.scene(s => s.bind(element(), { scrollTop: y })), /scrollTop/)
    api.dispose()
})

test('微信多段平移和渐隐只提交端点，接入半程后按剩余曲线播放，下一轮恢复完整曲线', async t => {
    const { curveFor } = await source('MP-WEIXIN', 'core/easing')
    const tick = timers(t), api = wxMotion(), node = element()
    const write = node.style.setProperty
    let moves = 0
    node.style.setProperty = (key, value) => { if (key === 'transform') moves++; write(key, value) }
    const ease = [.36, .12, .77, .5]
    const job = api.keyframes(node, [
        { x: -100, opacity: 0 }, { offset: .2, x: -80, opacity: .5, ease: 'ease-out' },
        { offset: .8, x: 20, opacity: 1, ease }, { x: 80, opacity: 0 }
    ], { ...timing, translateUnit: '%', duration: 1000, startDelay: -500, repeat: -1 })
    assert.equal(job.path, 'weixin')
    const at = curveFor(ease, 600).at
    assert.ok(Math.abs(node.x - (-80 + 100 * at(.5))) < 1e-6)
    tick(16)
    assert.match(node.values.transition, /opacity 300ms cubic-bezier.*-16ms, transform 300ms cubic-bezier.*-16ms/)
    const tail = node.values.transition.match(/transform 300ms cubic-bezier\(([^)]+)\)/)[1].split(',').map(Number)
    const remaining = curveFor(tail, 300).at
    for (let i = 0; i <= 100; i++) {
        const expected = at(.5 + i / 200)
        const actual = at(.5) + (1 - at(.5)) * remaining(i / 100)
        assert.ok(Math.abs(actual - expected) < 1e-6)
    }
    assert.match(node.values.transform, /20%, 0%/)
    for (let i = 0; i < 17; i++) tick(16)
    assert.equal(moves, 2)
    tick(12)
    assert.equal(node.x, 80)
    tick(200)
    assert.equal(node.x, -100)
    tick(16)
    assert.match(node.values.transition, /transform 200ms cubic-bezier\(0,0,0.58,1\)/)
    tick(184)
    assert.match(node.values.transition, /transform 600ms cubic-bezier\(0.36,0.12,0.77,0.5\)/)
    job.pause()
    assert.equal(node.x, -80)
    assert.equal(node.values.transition, 'none')
    api.dispose()
    const stopped = moves
    tick(5000)
    assert.equal(moves, stopped)
})

test('微信关键帧只在首次起步等待，等待中暂停、离开、接管和迟到均不丢相位', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const run = () => api.keyframes(a, [{ x: 0, opacity: 0 }, { x: 100, opacity: 1 }],
        { ...timing, duration: 200, startDelay: 90, repeat: -1 })
    const first = run()
    tick(40)
    first.pause()
    tick(1000)
    assert.equal(first.time, 0)
    first.resume()
    tick(60)
    assert.equal(first.path, 'weixin')
    assert.equal(first.time, 10)
    assert.equal(a.x, 5)
    tick(16)
    assert.match(a.values.transition, /transform 190ms linear -16ms/)
    tick(184)
    assert.equal(first.time, 10)
    const second = run()
    assert.equal(first.state, 'cancelled')
    tick(20)
    api.dispose()
    assert.equal(second.state, 'cancelled')
    tick(1000)
    assert.equal(a.x, 0)
    assert.equal(a.values.transition, 'none')
})

test('Web 五秒匀速整圈只提交五个关键帧，避免回退和脚本逐帧改样式', () => {
    const api = webMotion(), node = element()
    const job = api.fromTo(node, { rotate: 0 }, { rotate: 360, duration: 5000, ease: 'linear', repeat: -1 })
    assert.equal(job.path, 'web')
    assert.deepEqual(node.animations[0].frames.map(v => v.offset), [0, .25, .5, .75, 1])
    api.dispose()
})

test('微信匀速纯旋转按整圈提交过渡，暂停与反向沿用角度，复杂转动继续回退', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const spin = api.fromTo(a, { rotate: 0 }, { rotate: 360, duration: 1000, ease: 'linear', repeat: -1 })
    assert.equal(spin.path, 'weixin')
    tick(16)
    assert.match(a.values.transition, /transform 1000ms linear -16ms/)
    assert.match(a.values.transform, /rotate\(360deg\)/)
    tick(234)
    spin.pause()
    assert.match(a.values.transform, /rotate\(90deg\)/)
    spin.reverse()
    spin.resume()
    tick(16)
    assert.match(a.values.transition, /transform 250ms linear -16ms/)
    assert.match(a.values.transform, /rotate\(0deg\)/)
    spin.cancel()
    for (const props of [{ rotate: 720 }, { rotate: 360, x: 10 }, { rotate: 360, ease: 'ease-in' }]) {
        const job = api.fromTo(a, { rotate: 0 }, { ...timing, ...props })
        assert.equal(job.path, 'script')
        job.cancel()
    }
    api.dispose()
})

test('微信等速关键帧合成整圈，零点反播从上一轮的末角度衔接', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const frames = [0, 90, 180, 270, 360].map(rotate => ({ rotate }))
    let writes = 0
    const set = a.style.setProperty
    a.style.setProperty = (key, value) => { if (key === 'transform') writes++; set(key, value) }
    const spin = api.keyframes(a, frames, { duration: 1000, ease: 'linear', repeat: -1 })
    assert.equal(spin.path, 'weixin')
    tick(16)
    assert.equal(a.values.transition, 'transform 1000ms linear -16ms')
    assert.match(a.values.transform, /rotate\(360deg\)/)
    for (let i = 0; i < 60; i++) tick(16)
    assert.equal(writes, 2)
    spin.seek(0)
    spin.reverse()
    assert.match(a.values.transform, /rotate\(360deg\)/)
    tick(16)
    assert.equal(a.values.transition, 'transform 1000ms linear -16ms')
    assert.match(a.values.transform, /rotate\(0deg\)/)
    tick(234)
    spin.pause()
    assert.match(a.values.transform, /rotate\(270deg\)/)
    api.dispose()
})

test('微信变速、停留、换向只在分段边界换过渡，反播与取消不影响其他通道', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const spin = api.timeline({ repeat: -1 })
        .fromTo(a, { rotate: 10 }, { rotate: 70, duration: 200, ease: 'linear' })
        .to(a, { rotate: 190, duration: 200, ease: 'linear' })
        .to(a, { rotate: 0, duration: 300, ease: 'ease-in' }, 500).play()
    const fade = api.to(a, { opacity: 0, duration: 3000, ease: 'linear' })
    assert.equal(spin.path, 'weixin')
    tick(16)
    assert.match(a.values.transform, /rotate\(70deg\)/)
    tick(184)
    assert.match(a.values.transition, /transform 200ms linear 0ms/)
    assert.match(a.values.transform, /rotate\(190deg\)/)
    tick(200)
    assert.match(a.values.transition, /transform 300ms cubic-bezier\(0.42,0,1,1\) 100ms/)
    assert.match(a.values.transform, /rotate\(0deg\)/)
    tick(50)
    spin.reverse()
    assert.match(a.values.transform, /rotate\(190deg\)/)
    tick(16)
    assert.match(a.values.transition, /transform 200ms linear 34ms/)
    assert.match(a.values.transform, /rotate\(70deg\)/)
    tick(134)
    spin.cancel()
    assert.match(a.values.transform, /rotate\(130deg\)/)
    assert.match(a.values.transition, /^opacity /)
    tick(800)
    assert.match(a.values.transform, /rotate\(130deg\)/)
    assert.equal(fade.state, 'running')
    api.dispose()
    assert.equal(a.values.transition, 'none')
})

test('微信多段旋转跨过整段或多轮后恢复当前轮次，非连续或过短轨迹安全回退', t => {
    const tick = timers(t), api = wxMotion(), a = element(), b = element()
    const frames = [0, 45, -45, 0].map(rotate => ({ rotate }))
    const spin = api.keyframes([a, b], frames, { duration: 600, stagger: 100, repeat: 3, ease: 'linear' })
    assert.equal(spin.path, 'weixin')
    tick(16)
    assert.match(b.values.transition, /200ms linear 84ms/)
    tick(450)
    assert.match(a.values.transform, /rotate\(-45deg\)/)
    tick(16)
    assert.match(a.values.transition, /200ms linear -82ms/)
    tick(1100)
    tick(16)
    assert.match(a.values.transform, /rotate\(45deg\)/)
    assert.match(a.values.transition, /200ms linear -198ms/)
    tick(1202)
    assert.equal(spin.state, 'finished')
    assert.equal(a.values.transition, 'none')
    for (const line of [
        api.timeline().to(a, { ...timing, rotate: 90 }).fromTo(a, { rotate: 180 }, { ...timing, rotate: 240 }),
        api.timeline().keyframes(a, frames, { duration: 60, ease: 'linear' }),
        api.timeline().keyframes(a, frames, { duration: 600, ease: { stiffness: 200, damping: 16 } })
    ]) {
        const job = line.play()
        assert.equal(job.path, 'script')
        job.cancel()
    }
    api.dispose()
})

test('微信保留只有一段实际变化的普通关键帧过渡', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const job = api.keyframes(a, [{ x: 0 }, { x: 0 }, { x: 100 }], { duration: 200, ease: 'linear' })
    assert.equal(job.path, 'weixin')
    tick(16)
    assert.equal(a.values.transition, 'transform 100ms linear 84ms')
    tick(184)
    assert.equal(job.state, 'finished')
    api.dispose()
})

test('微信分段计时器迟到后单独保留校准帧，邻近节点换段不会提前覆盖', t => {
    const tick = timers(t), api = wxMotion(), a = element(), b = element()
    const frames = [0, 45, -45, 0].map(rotate => ({ rotate }))
    const spin = api.timeline()
        .keyframes(a, frames, { duration: 600, ease: 'linear' })
        .keyframes(b, frames, { duration: 1470, ease: 'linear' }, 0).play()
    assert.equal(spin.path, 'weixin')
    tick(16)
    tick(469)
    assert.match(a.values.transform, /rotate\(-45deg\)/)
    tick(5)
    assert.match(b.values.transform, /rotate\(-45deg\)/)
    assert.match(a.values.transform, /rotate\(-45deg\)/)
    tick(11)
    assert.equal(a.values.transition, 'transform 200ms linear -101ms')
    assert.match(a.values.transform, /rotate\(0deg\)/)
    api.dispose()
})

test('微信单段过渡分开发送首尾帧，共有节点上的两条通道可以独立暂停、接管和释放', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const x = api.to(a, { ...timing, x: 100 })
    const fade = api.to(a, { opacity: 0, duration: 80, ease: 'ease-out' })
    assert.equal(x.path, 'weixin')
    assert.equal(a.x, 0)
    tick(16)
    assert.match(a.values.transition, /transform 100ms linear -16ms/)
    assert.match(a.values.transition, /opacity 80ms cubic-bezier/)
    assert.equal(a.x, 100)
    tick(14)
    x.pause()
    assert.equal(a.x, 30)
    assert.doesNotMatch(a.values.transition, /transform/)
    assert.match(a.values.transition, /opacity/)
    x.reverse()
    x.resume()
    tick(16)
    assert.match(a.values.transition, /transform 30ms linear/)
    tick(14)
    assert.equal(x.state, 'finished')
    assert.equal(a.x, 0)
    assert.equal(fade.state, 'running')
    tick(20)
    assert.equal(fade.state, 'finished')
    assert.equal(a.values.transition, 'none')
    assert.equal(a.values.opacity, '0')
})

test('微信重播按绝对时间切轮，暂停或销毁后不再写旧终点', t => {
    const tick = timers(t), api = wxMotion(), a = element()
    const loop = api.to(a, { ...timing, x: 100, repeat: -1 })
    tick(16)
    assert.equal(a.x, 100)
    tick(84)
    assert.equal(a.x, 0)
    tick(16)
    assert.equal(a.x, 100)
    tick(25)
    loop.pause()
    assert.equal(a.x, 41)
    loop.seek(260)
    loop.resume()
    tick(16)
    assert.match(a.values.transition, /40ms/)
    api.dispose()
    tick(300)
    assert.equal(a.x, 76)
    assert.equal(a.values.transition, 'none')
    api.fromTo(a, { x: 15 }, { ...timing, x: 55 }).cancel()
    tick(100)
    assert.equal(a.x, 15)
})

test('微信多段、混合和非线性中途反播整组回退，回退后不重复上报', t => {
    const tick = timers(t), api = wxMotion(), a = element(), b = element()
    const jobs = [
        api.timeline().to(a, { x: 90 }).to(b, { x: 100 }).to(b, { x: 0 }),
        api.timeline().to(a, { x: 90 }).fromTo(b, { height: 20 }, { height: 90, duration: 200 }, 0),
        api.timeline({ repeat: 1, yoyo: true }).to(a, { x: 90 })
    ]
    for (const line of jobs) {
        const h = line.play()
        assert.equal(h.path, 'script')
        assert.equal(a.values.transition, undefined)
        h.cancel()
    }
    let count = 0
    const h = api.to(a, { ...timing, x: 100, ease: 'ease-in', onFallback() { count++ } })
    tick(16)
    tick(34)
    h.reverse()
    assert.equal(h.path, 'script')
    assert.ok(a.x > 0 && a.x < 50)
    h.pause()
    h.resume()
    tick(50)
    assert.equal(count, 1)
    assert.equal(h.state, 'finished')
    assert.equal(a.x, 0)
})

const wxs = readFileSync(new URL('../../shared/mio/motion/platform/weixin/motion-drag.wxs', import.meta.url), 'utf8')
function view(t, { forced = false, missing = false, ...config } = {}) {
    const tick = timers(t), api = wxMotion({ driver: forced ? 'script' : 'auto' })
    const module = { exports: {} }, state = {}, messages = [], frames = []
    runInNewContext(wxs, { module, Date })
    const wx = module.exports
    const thumb = element(), fill = element()
    thumb.getAttribute = () => 'thumb'
    fill.getAttribute = () => 'fill'
    const painted = { '#thumb': {}, '#fill': {} }
    const owner = {
        selectComponent(id) {
            if (missing && id === '#fill') return null
            return { setStyle(style) { Object.assign(painted[id], style) } }
        },
        callMethod(method, message) {
            assert.equal(method, 'onMotionDrag')
            messages.push(message)
            onMotionDrag(message)
        }
    }
    const instance = { getState: () => state, requestAnimationFrame: cb => frames.push(cb) }
    const handle = api.bindDrag({}, {
        axis: 'x', range: [0, 100], step: 10, initial: 20,
        bindings: [{ target: thumb, property: 'x', output: [0, 100] },
            { target: thumb, property: 'scale', output: [1, 2] },
            { target: fill, property: 'x', output: [-100, 0] },
            { target: fill, property: 'opacity', output: [0, 1] }],
        onView: command => wx.sync(command, state.motion ? 'previous' : '', owner, instance), ...config
    })
    t.after(() => api.dispose())
    return {
        handle, thumb, fill, painted, messages,
        frame(ms) { tick(ms); for (const cb of frames.splice(0)) cb() },
        send(kind, clientX, clientY = 0, timeStamp = 0, identifier = 1) {
            const p = { clientX, clientY, identifier }
            const touches = ['end', 'cancel'].includes(kind) ? [] : [p]
            return wx[kind]({ instance, timeStamp, touches, changedTouches: [p] }, owner)
        }
    }
}

test('微信使用实际 WXS 跟手，同步把手与色条且不逐帧回传，多指和纵向滚动让行', t => {
    const { send, frame, painted, messages, thumb, fill, handle } = view(t)
    assert.equal(handle.path, 'weixin')
    send('start', 0)
    assert.equal(send('move', 3), undefined)
    assert.equal(send('move', 1, 9), undefined)
    assert.equal(send('move', 40), undefined)
    assert.equal(messages.length, 0)
    send('start', 0)
    send('move', 30, 0, 5, 2)
    assert.equal(messages.length, 0)
    assert.equal(send('move', 22, 0, 10), false)
    assert.match(painted['#thumb'].transform, /translate\(42px, 0px\).*scale\(1\.42, 1\.42\)/)
    assert.match(painted['#fill'].transform, /translate\(-58px/)
    assert.equal(painted['#fill'].opacity, '0.42')
    assert.equal(thumb.x, 20)
    assert.equal(fill.x, -80)
    assert.deepEqual(messages.map(m => m.phase), ['start'])
    send('end', 22, 0, 105)
    frame(161)
    assert.deepEqual(messages.map(m => m.phase), ['start', 'release', 'complete'])
    assert.equal(thumb.x, 40)
    assert.equal(handle.value, 40)
    const old = messages[0]
    handle.set(80)
    onMotionDrag(old)
    assert.equal(handle.value, 80)
    handle.dispose()
    send('start', 0)
    send('move', 60)
    assert.equal(messages.length, 3)
})

test('微信 WXS 越界回弹中重抓会撤销旧完成通知，取消回到本次抓取处', t => {
    const values = []
    const { send, frame, painted, messages, handle } = view(t, { overshoot: 10, onChange: n => values.push(n) })
    send('start', 0)
    send('move', 140, 0, 30)
    const x = () => parseFloat(painted['#thumb'].transform.split('(')[1])
    assert.ok(x() > 100 && x() < 110)
    assert.deepEqual(values, [100])
    send('end', 140, 0, 45)
    frame(50)
    const at = x()
    send('start', 130, 0, 105)
    frame(500)
    assert.equal(x(), at)
    send('move', 40, 0, 150)
    send('cancel', 40, 0, 170)
    assert.equal(handle.value, 100)
    assert.equal(x(), 100)
    assert.equal(messages.filter(m => m.phase === 'complete').length, 0)
    assert.equal(messages.at(-1).phase, 'cancel')
})

for (const mode of ['forced', 'missing']) {
    test('微信' + (mode === 'forced' ? '强制兼容' : '缺少一个联动目标') + '时由 WXS 转发触点，整组使用通用手势', t => {
        const { send, handle, thumb, fill, painted } = view(t, { [mode]: true })
        send('start', 0)
        assert.equal(send('move', 40, 0, 20), false)
        assert.equal(handle.path, 'script')
        assert.match(handle.reason, mode === 'forced' ? /已指定/ : /未找到/)
        assert.equal(thumb.x, 60)
        assert.equal(fill.x, -40)
        assert.deepEqual(painted['#thumb'], {})
        send('end', 40)
        assert.equal(handle.value, 60)
    })
}

test('微信外部改回原值时恢复视图，换档回调发起的补间从连续位置接管', t => {
    let next
    const { send, handle, painted, thumb, frame } = view(t, {
        onChange(n) {
            if (n === 60) handle.set(20)
            if (n === 40) next = wxMotion().to(thumb, { ...timing, x: 100 })
        }
    })
    send('start', 0)
    send('move', 39, 0, 15)
    assert.match(painted['#thumb'].transform, /translate\(20px/)
    send('start', 0)
    send('move', 22, 0, 20)
    assert.equal(handle.active, false)
    assert.equal(handle.path, 'weixin')
    assert.equal(handle.value, 40)
    assert.equal(thumb.x, 42)
    assert.equal(next.path, 'weixin')
    frame(100)
    assert.equal(thumb.x, 100)
})
