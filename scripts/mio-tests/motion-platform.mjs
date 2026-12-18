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
