import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const source = file => import(mioSource('shared/mio/motion/' + file + '.ts', new Set(['WEB'])))
const { createMotionEngine } = await source('core/engine')
const { createBridge } = await source('platform/native/bridge')
const { cssGradient } = await source('platform/shared/gradient-css')
const { web } = await source('platform/web/web')
const { weixin } = await source('platform/weixin/weixin')
const browser = { ...web, attachGradient: cssGradient('web', () => true) }
const from = { colors: ['#456', '#ffff', '#445566ff'], width: .5, position: -.25 }
const to = { position: 1.25 }
const slide = { value: 1, duration: 1000, ease: 'linear' }

function engine(backend = browser, options = {}) {
    let now = 0
    const clocks = new Set()
    const fx = createMotionEngine(options, backend, {
        now: () => now, subscribe(fn) { clocks.add(fn); return () => clocks.delete(fn) }
    })
    return { fx, clocks, advance(ms) { now += ms; for (const fn of [...clocks]) fn(now) } }
}

function node(values = {}) {
    const priorities = {}, animations = []
    return {
        values, priorities, animations, isConnected: true,
        style: {
            getPropertyValue(key) { return values[key] || '' },
            getPropertyPriority(key) { return priorities[key] || '' },
            setProperty(key, value, priority) {
                if (priority) priorities[key] = priority
                else delete priorities[key]
                values[key] = value
            },
            removeProperty(key) { delete values[key]; delete priorities[key] }
        },
        animate(keys, timing) {
            const animation = { keys, timing, cancel() { this.stopped = true } }
            animations.push(animation)
            return animation
        }
    }
}

test('渐变先校验颜色、停靠点、中心、宽度和裁切，拒绝时不打断已有的光带', () => {
    const { fx } = engine(), el = node()
    const text = fx.gradient(el, { ...from, clip: 'text' }, to)
    const job = fx.to(text, slide)
    const initial = { ...el.values }
    for (const invalid of [
        { colors: [] }, { colors: ['#fff'] }, { colors: ['red', '#fff'] }, { stops: [0, 1] },
        { stops: [0, .8, .7] }, { stops: [0, NaN, 1] }, { stops: [-1, 0, 1] },
        { width: 0 }, { width: 1.1 }, { angle: Infinity }, { position: -.51 }, { position: 1.51 }, { clip: 'line' }
    ]) assert.throws(() => fx.gradient(el, { ...from, ...invalid }))
    assert.throws(() => fx.gradient(el, from, { colors: ['#fff', '#000'] }), /数量/)
    assert.throws(() => fx.mask(el, from, { width: NaN }))
    assert.throws(() => fx.mask({ ...el, isConnected: false }, from))
    assert.equal(text.active, true)
    assert.equal(job.state, 'running')
    assert.deepEqual(el.values, initial)
    fx.dispose()
})

test('单个文字目标按方向投影，原始色标快照、背景、优先级及宿主新写入独立保存', () => {
    const { fx } = engine()
    const el = node({ 'background-image': 'url(before)', color: 'red', 'background-position': '2px 3px' })
    el.priorities['background-image'] = 'important'
    const colors = ['#456', '#0000', '#456'], stops = [0, .25, 1]
    const p = fx.gradient(el, { clip: 'text', angle: 0, position: 0, colors, stops }, { position: 1, angle: 180 })
    colors.pop(); stops[1] = .6
    assert.equal(p.active, true)
    assert.equal(el.values['background-clip'], 'text')
    assert.equal(el.values['-webkit-text-fill-color'], 'transparent')
    assert.equal(el.values['background-size'], '100% 300%')
    assert.equal(el.values['background-position'], '50% 25%')
    p.write(.25)
    assert.equal(el.values['background-position'], '62.5% 37.5%')
    assert.match(el.values['background-image'], /45deg,rgba\(68,85,102,1\).*rgba\(0,0,0,0\) 41\.66/)
    p.write(2)
    assert.equal(p.value, 1)
    assert.equal(el.values['background-position'], '50% 25%')
    assert.throws(() => p.write(NaN))
    el.values['background-size'] = 'contain'
    p.dispose()
    p.dispose()
    assert.deepEqual(el.values, { 'background-image': 'url(before)', 'background-size': 'contain',
        color: 'red', 'background-position': '2px 3px' })
    assert.equal(el.priorities['background-image'], 'important')
    assert.throws(() => p.write(.5), /释放/)
})

test('渐变颜色、透明度、停靠点、角度和宽度同时插值，随整组跳转与反播', () => {
    const { fx, clocks, advance } = engine()
    const el = node()
    const p = fx.gradient(el, { colors: ['#0000', '#000', '#fff'], stops: [0, .2, 1], width: .5, angle: 60 },
        { colors: ['#ffff', '#fff', '#000'], stops: [0, .8, 1], width: 1, angle: 120 })
    const job = fx.timeline().to(p, slide).to(el, { opacity: 0, duration: 1000, ease: 'linear' }, 0).play()
    assert.equal(job.path, 'script')
    assert.match(job.reason, /渐变/)
    assert.equal(clocks.size, 1)
    advance(500)
    assert.equal(el.values.opacity, '0.5')
    assert.match(el.values['background-image'], /^linear-gradient\(90deg,rgba\(128,128,128,0\.50196.* 37\.5%,rgba\(128,128,128,1\) 50%,rgba\(128,128,128,1\) 62\.5%\)$/)
    job.pause()
    job.seek(800)
    assert.equal(p.value, .8)
    job.reverse()
    job.resume()
    advance(800)
    assert.equal(job.state, 'finished')
    assert.equal(clocks.size, 0)
    assert.equal(p.value, 0)
    assert.equal(p.active, true)
    fx.dispose()
    assert.deepEqual(el.values, { opacity: '1' })
})

test('Web 同节点背景、透明遮罩与变换分轨并行，中止后按当前位置重播，释放整组不再写样式', () => {
    const { fx, clocks, advance } = engine()
    const el = node(), fill = fx.gradient(el, from, to), mask = fx.mask(el, from, to)
    const job = fx.timeline({ repeat: -1 }).to([fill, mask], slide)
        .to(el, { x: 20, duration: 1000, ease: 'linear' }, 0).play()
    assert.equal(job.path, 'web')
    assert.equal(clocks.size, 0)
    const [a, b, c] = el.animations
    assert.deepEqual(a.keys.map(f => f.backgroundPosition), ['87.5% 50%', '12.5% 50%'])
    assert.deepEqual(b.keys.map(f => f.maskPosition), ['87.5% 50%', '12.5% 50%'])
    assert.equal(c.timing.iterations, Infinity)
    advance(1500)
    job.pause()
    assert.equal(el.values['background-position'], '50% 50%')
    assert.equal(el.values['mask-position'], '50% 50%')
    assert.equal(fill.value, .5)
    job.reverse()
    job.resume()
    assert.equal(el.animations[3].timing.delay, -500)
    const stale = el.animations[3].onfinish
    mask.dispose()
    assert.equal(job.state, 'cancelled')
    assert.ok(el.animations.every(a => a.stopped))
    assert.equal(fill.active, true)
    assert.equal(el.values['mask-position'], undefined)
    const next = fx.to(fill, slide)
    stale()
    assert.equal(next.state, 'running')
    fx.dispose()
    assert.equal(next.state, 'cancelled')
    assert.equal(el.values['background-image'], undefined)
})

test('MotionValue 同时驱动位移与渐变，首次绑定验证整组，释放绘制层解除订阅', () => {
    const { fx } = engine()
    const el = node(), p = fx.gradient(el, from, to), value = fx.value(0)
    const scene = fx.scene(s => {
        s.bind(el, { x: value.mul(80) })
        s.bind(p, { value: value.mul(2) })
    })
    assert.equal(scene.path, 'script')
    assert.match(scene.reason, /渐变/)
    value.set(.25)
    assert.equal(el.values['background-position'], '50% 50%')
    assert.match(el.values.transform, /translate\(20px/)
    assert.throws(() => fx.scene(s => s.bind(p, { opacity: 0 })), /value/)
    assert.throws(() => fx.scene(s => { s.bind(p, { value: 0 }); s.bind(p, { value: .5 }) }), /重复/)
    assert.equal(scene.active, true)
    p.dispose()
    assert.equal(scene.active, false)
    assert.throws(() => fx.scene(s => s.bind(p, { value: 0 })), /挂载/)
    value.set(1)
    assert.match(el.values.transform, /translate\(20px/)
    fx.dispose()
})

test('绘制层与普通时间线相互接管，已释放的渐变不能抢走其他目标', () => {
    const { fx } = engine()
    const el = node(), p = fx.gradient(el, from, to)
    const scene = fx.scene(s => s.bind(p, { value: .3 }))
    const later = fx.timeline().to(el, { opacity: 0 }).to(p, slide)
    const job = fx.to(p, slide)
    assert.equal(scene.active, false)
    assert.equal(el.animations[0].keys[0].backgroundPosition, '65% 50%')
    const replacement = fx.gradient(el, from, to)
    assert.equal(job.state, 'cancelled')
    assert.equal(p.active, false)
    const live = fx.to(el, { opacity: .1 })
    assert.throws(() => later.play(), /释放/)
    assert.equal(live.state, 'running')
    assert.equal(replacement.active, true)
    fx.dispose()
})

test('旧基座、缺失裁切能力与样式提交半途失败时保持原文字可读，静态句柄可安全释放', () => {
    for (const backend of [null, createBridge({}), { ...web, attachGradient: cssGradient('web', () => false) }, browser]) {
        const { fx } = engine(backend)
        const el = node({ color: 'green', 'background-image': 'url(before)' })
        const set = el.style.setProperty
        el.style.setProperty = (key, value) => {
            if (key === '-webkit-text-fill-color') throw new Error('unavailable')
            set(key, value)
        }
        const p = fx.gradient(el, { ...from, clip: 'text' }, to)
        assert.equal(p.active, false)
        assert.equal(p.path, 'instant')
        assert.ok(p.reason)
        assert.deepEqual(el.values, { color: 'green', 'background-image': 'url(before)' })
        assert.throws(() => fx.to(p, slide))
        p.dispose()
        fx.dispose()
    }
})

test('微信背景与遮罩一轮只在两端写入，暂停后恢复各自通道与原始过渡', async t => {
    const { clock } = await source('core/clock')
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(clock, 'now', () => Date.now())
    const { fx, advance, clocks } = engine(weixin)
    const el = node({ transition: 'color 20ms linear', color: 'red' })
    // 微信的样式代理可能把不存在的方法读成空字符串。
    el.style.getPropertyPriority = el.style.removeProperty = ''
    const p = fx.gradient(el, { ...from, clip: 'text' }, to)
    const mask = fx.mask(el, from, to)
    const job = fx.to([p, mask], { ...slide, repeat: -1 })
    assert.equal(job.path, 'weixin')
    assert.equal(el.values['-webkit-background-clip'], 'text')
    assert.equal(clocks.size, 0)
    assert.equal(el.values['background-position'], '87.5% 50%')
    const tick = ms => { advance(ms); t.mock.timers.tick(ms) }
    tick(16)
    assert.match(el.values.transition, /background-position 1000ms linear -16ms/)
    assert.match(el.values.transition, /-webkit-mask-position 1000ms linear -16ms/)
    assert.equal(el.values['-webkit-mask-position'], '12.5% 50%')
    tick(984)
    assert.equal(el.values['background-position'], '87.5% 50%')
    tick(500)
    job.pause()
    assert.equal(el.values['-webkit-mask-position'], '50% 50%')
    assert.equal(el.values.transition, 'color 20ms linear')
    job.reverse()
    job.resume()
    tick(16)
    assert.equal(el.values['background-position'], '87.5% 50%')
    fx.dispose()
    const last = { ...el.values }
    tick(4000)
    assert.deepEqual(el.values, last)
    assert.equal(el.values.transition, 'color 20ms linear')
    assert.equal(el.values['-webkit-text-fill-color'], '')
    assert.equal(el.values['-webkit-mask-image'], '')
})

test('iOS 只注册宿主与提交光带计划，平移期间不逐帧调用插件，反向交接与销毁保留同一图层', () => {
    const el = node()
    const calls = [], frames = []
    let paint
    const { fx, advance, clocks } = engine(createBridge({
        attachMotionGradient(id, host, data) {
            paint = id
            assert.equal(host, el)
            const { from, clip, slide } = JSON.parse(data)
            assert.equal(clip, 'text')
            assert.equal(slide, true)
            assert.deepEqual(from.colors, [0x445566ff, 0xffffffff, 0x445566ff])
            assert.deepEqual(from.stops, [0, .5, 1])
            return true
        },
        setMotionGradient(id, value) { assert.equal(id, paint); calls.push(value); return true },
        detachMotionGradient(id) { assert.equal(id, paint); calls.push('dispose') },
        prepareMotionNode(_, host) { assert.equal(host, el); calls.push('node'); return true },
        playMotion(_, data) { frames.push(JSON.parse(data)); return true },
        stopMotion() { calls.push('stop') }
    }))
    const p = fx.gradient(el, { ...from, clip: 'text' }, to)
    assert.ok(p.active)
    const job = fx.to(p, slide)
    assert.equal(job.path, 'ios')
    assert.deepEqual(frames[0].layers[0].paint, { id: paint, times: [0, 1], curves: [[0, 0, 1, 1]], values: [[0], [1]] })
    advance(300)
    assert.equal(clocks.size, 0)
    assert.deepEqual(calls, [0, 'node'])
    job.reverse()
    assert.deepEqual(frames[1].layers[0].paint.values, [[1], [0]])
    assert.equal(frames[1].offset, 700)
    p.dispose()
    assert.equal(job.state, 'cancelled')
    fx.dispose()
    assert.deepEqual(calls, [0, 'node', 'stop', .3, 'node', 'dispose', 'stop'])
})

test('强制兼容不探测 iOS 插件，浏览器仍可用同一绘制层和通用时钟播放', () => {
    const ios = engine(createBridge({ attachMotionGradient: assert.fail }), { driver: 'script' })
    assert.equal(ios.fx.gradient(node(), from, to).active, false)
    const { fx, advance } = engine(browser, { driver: 'script' })
    const el = node(), p = fx.gradient(el, from, to)
    const job = fx.to(p, slide)
    assert.equal(job.path, 'script')
    advance(250)
    assert.equal(el.animations.length, 0)
    assert.equal(el.values['background-position'], '68.75% 50%')
    el.isConnected = false
    advance(300)
    assert.equal(job.state, 'failed')
    fx.dispose()
})

test('弹簧与超调曲线不会让遮罩移出可绘制范围，跳到端点的进度与当前位置一致', () => {
    const { fx } = engine()
    const p = fx.mask(node(), from, to)
    const job = fx.to(p, { ...slide, ease: [.2, 2, .8, 2] })
    assert.equal(job.path, 'script')
    job.seek(500)
    assert.equal(p.value, 1)
    job.finish()
    const spring = fx.fromTo(p, { value: 0 }, { ...slide, ease: { stiffness: 200, damping: 2 } })
    assert.equal(spring.path, 'script')
    spring.finish()
    assert.equal(p.value, 1)
    fx.dispose()
})

test('渐变替换中取消回调再次挂载时，最晚接管者保有唯一绘制权', () => {
    const { fx } = engine(), el = node()
    const first = fx.gradient(el, from, to)
    let last
    const job = fx.to(first, { ...slide, onCancel() { last = fx.gradient(el, { ...from, angle: 270 }, to) } })
    const middle = fx.gradient(el, from, to)
    assert.equal(job.state, 'cancelled')
    assert.equal(first.active, false)
    assert.equal(middle.active, false)
    assert.equal(last.active, true)
    assert.match(el.values['background-image'], /270deg/)
    middle.dispose()
    assert.equal(last.active, true)
    fx.dispose()
    assert.deepEqual(el.values, {})
})

test('Vue ref 保留渐变身份，释放时同步撤下平台轨道和关联的联动', async () => {
    const { ref } = await import('vue')
    const { fx } = engine()
    const el = node(), p = fx.gradient(el, from, to)
    const state = ref({ paint: p })
    assert.equal(state.value.paint, p)
    const job = fx.to(state.value.paint, slide)
    assert.equal(job.path, 'web')
    state.value.paint.dispose()
    assert.equal(job.state, 'cancelled')
    assert.deepEqual(el.values, {})
})

test('销毁期间拒绝取消回调新建的循环、绘制层与联动，回调抛错仍释放并允许事后复用', () => {
    const { fx, clocks } = engine(browser, { driver: 'script' })
    const el = node(), p = fx.gradient(el, from, to), value = fx.value(0)
    const deferred = fx.timeline({ repeat: -1 }).to(el, { x: 20 })
    let job, scene, late, input
    fx.to(p, { ...slide, onCancel() {
        fx.dispose()
        job = deferred.play()
        scene = fx.scene(s => s.bind(el, { y: value }))
        input = value.to(99)
        late = fx.mask(el, from, to)
        throw new Error('取消异常')
    } })
    const other = fx.to(el, { x: 2, repeat: -1 })
    assert.throws(() => fx.dispose(), /取消异常/)
    assert.deepEqual([job.state, input.state, scene.active, late.active], ['cancelled', 'cancelled', false, false])
    assert.equal(other.state, 'cancelled')
    assert.equal(p.active, false)
    assert.equal(el.values['background-image'], undefined)
    assert.equal(clocks.size, 0)
    assert.equal(deferred.play().state, 'running')
    fx.dispose()
    assert.equal(clocks.size, 0)
})
