import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'
import { frameClock } from './motion-view.mjs'

const webFlags = new Set(['WEB'])
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts', webFlags))
const { web } = await import(mioSource('shared/mio/motion/platform/web/web.ts', webFlags))
const linear = { duration: 400, ease: 'linear' }

function rig(options = {}) {
    const timer = frameClock()
    const doc = { timeline: { currentTime: 10 } }
    const fx = createMotionEngine(options, web, timer.clock)
    const make = () => ({
        writes: [], jobs: [], ownerDocument: doc, isConnected: true,
        get job() { return this.jobs.at(-1) },
        get style() { return { setProperty: (...args) => this.writes.push(args) } },
        animate(points, timing) {
            if (this.reject) throw new Error('no resource')
            const item = {
                points, timing, currentTime: 0, cancels: 0,
                cancel() { this.cancels++; this.currentTime = null }
            }
            this.jobs.push(item)
            return item
        }
    })
    const a = make(), b = make(), x = fx.value(0), y = fx.value(0)
    function mount(add) {
        return fx.scene(s => {
            s.bind(a, { x, y, scale: x.map([0, 100], [.9, 1]) })
            s.bind(b, { opacity: x.div(100) })
            add?.(s)
        })
    }
    const seek = ms => { doc.timeline.currentTime = (a.job.startTime ?? 10) + ms; a.job.currentTime = b.job.currentTime = ms }
    return { ...timer, a, b, fx, x, y, mount, seek }
}

test('Web 跨档按浏览器播放位置合并，跳帧不逐档追赶', () => {
    const { mount, x, advance, seek, fx } = rig()
    const results = []
    const scene = mount(s => s.onStep(x, value => results.push(value)))
    x.to(100, linear)
    for (const ms of [1, 2, 5, 160, 161, 320]) {
        seek(ms)
        advance(8)
    }
    assert.equal(scene.path, 'web')
    assert.deepEqual(results, [1, 40, 80])
    fx.dispose()
})

test('Web 联动同一时间线整组提交，多节点只在首尾写样式，结束等待全组', async () => {
    const { mount, x, a, b, frames, advance, seek } = rig()
    const scene = mount(), done = []
    const job = x.to(100, { ...linear, onComplete: () => done.push(1) })
    assert.deepEqual([scene.path, scene.reason, job.path, a.job.startTime, b.job.startTime], ['web', null, 'web', 10, 10])
    assert.equal(a.job.timing.duration, 400)
    assert.equal(b.job.points.at(-1).opacity, 1)
    assert.equal(a.job.points.at(-1).transform, 'translate(100px, 0px) rotate(0deg) scale(1, 1)')
    assert.equal(frames.size, 0)
    advance(235)
    seek(168)
    assert.equal(x.value, 58.75)
    const frame = (await scene.snapshot()).get(x)
    assert.deepEqual([frame.value, frame.velocity, frame.source], [42, 250, 'web-animation'])
    assert.equal((await x.snapshot()).value, 42)
    assert.equal((await scene.presentation()).size, 0)
    seek(400)
    a.job.onfinish()
    assert.deepEqual([a.writes.length, b.writes.length, done.length], [1, 1, 0])
    b.job.onfinish()
    assert.deepEqual([a.writes.length, b.writes.at(-1), done, job.state], [2, ['opacity', '1'], [1], 'finished'])
    assert.equal(a.job.cancels, 1)
    assert.equal(b.job.cancels, 1)
})

test('Web 暂停、改目标、折返、重抓使用浏览器读数，旧完成回调无权结算新任务', () => {
    const { mount, x, a, b, seek, advance, fx } = rig()
    const scene = mount()
    const job = x.to(100, linear)
    const stale = [a.job.onfinish, b.job.onfinish]
    advance(220)
    seek(120)
    job.pause()
    assert.equal(x.value, 30)
    assert.equal(b.writes.at(-1)[1], '0.3')
    advance(100)
    job.resume()
    assert.equal(a.job.timing.duration, 280)
    seek(60)
    job.reverse()
    assert.equal(a.job.timing.duration, 180)
    assert.equal(b.job.points.at(-1).opacity, 0)
    seek(100)
    const replacement = x.to(70, linear)
    assert.equal(b.job.points[0].opacity, .2)
    stale.forEach(done => done())
    assert.deepEqual([job.state, replacement.state], ['cancelled', 'running'])
    seek(40)
    fx.set(a, { x: 90 })
    assert.equal(scene.active, false)
    assert.equal(b.writes.at(-1)[1], '0.25')
    assert.equal(replacement.path, 'script')
    fx.dispose()
})

test('Web 异步到站与阈值只校准时间，延时等待不插值，结束与卸载撤销订阅', () => {
    const { x, y, a, b, seek, advance, frames, mount } = rig()
    const events = []
    const scene = mount(s => s.on(x.gte(50), 'enter', () => events.push('enter')))
    x.to(100, { ...linear, onComplete: () => events.push('x') })
    y.to(50, { duration: 100, delay: 55, ease: 'linear', onComplete: () => events.push('y') })
    assert.equal(a.job.points.find(p => p.offset === 55 / 400).transform.includes(', 0px)'), true)
    assert.equal(frames.size, 1)
    for (const ms of [100, 155, 200, 216]) { seek(ms); advance(16) }
    assert.deepEqual([events, a.writes.length, b.writes.length], [['y', 'enter'], 1, 1])
    seek(400)
    a.job.onfinish()
    b.job.onfinish()
    assert.deepEqual(events, ['y', 'enter', 'x'])
    assert.equal(frames.size, 0)
    scene.dispose()
})

test('Web 部分提交失败、浏览器中断与多实例共享都整组交接，回退不重复完成', () => {
    for (const action of ['reject', 'cancel', 'share']) {
        const { x, fx, a, b, mount, frames, advance, seek } = rig()
        const scene = mount()
        if (action === 'reject') b.reject = true
        const events = []
        const job = x.to(100, { ...linear, onFallback: () => events.push('fallback'), onComplete: () => events.push('done') })
        if (action !== 'reject') {
            advance(170)
            seek(120)
            if (action === 'cancel') { a.job.currentTime = null; a.job.oncancel() }
            else fx.scene(s => s.bind({ style: a.style }, { x }))
            assert.equal(x.value, 30)
        }
        assert.deepEqual([scene.path, job.path, a.job.cancels, frames.size], ['script', 'script', 1, 1])
        advance(400)
        assert.deepEqual(events, ['fallback', 'done'])
        assert.equal(b.writes.at(-1)[1], '1')
        assert.equal(frames.size, 0)
    }
})

test('Web 无法保留跳变语义、动态除数、无 WAAPI 或强制兼容时整组在脚本运行', () => {
    for (const mode of ['when', 'div', 'missing', 'forced']) {
        const { x, y, a, b, mount, frames, fx } = rig(mode === 'forced' ? { driver: 'script' } : {})
        if (mode === 'missing') b.animate = undefined
        const scene = mount(s => {
            if (mode === 'when') s.bind(a, { opacity: s.when(x.gte(20), 0, 1) })
            if (mode === 'div') s.bind(a, { opacity: x.div(y.add(1)) })
        })
        x.to(100, linear)
        assert.equal(scene.path, 'script')
        assert.ok(scene.reason)
        assert.deepEqual([frames.size, a.jobs.length, b.jobs.length], [1, 0, 0])
        fx.dispose()
        assert.equal(frames.size, 0)
    }
})

test('Web 非线性轨迹在两次采样之间保留弹簧过冲、精确端点及方向', () => {
    const { x, a, mount, fx } = rig()
    mount()
    x.spring(100, { stiffness: 230, damping: 12, velocity: 1, duration: 700 })
    const points = a.job.points
    const coords = points.map(p => parseFloat(p.transform.slice(10)))
    assert.ok(Math.max(...coords) > 110 && points.length < 512)
    assert.equal(coords.at(-1), 100)
    const reference = frameClock()
    const source = createMotionEngine({}, undefined, reference.clock).value(0)
    source.spring(100, { stiffness: 230, damping: 12, velocity: 1, duration: 700 })
    let i = 1
    for (let ms = 1; ms <= 700; ms++) {
        reference.advance(1)
        while (points[i].offset < ms / 700) i++
        const p = (ms / 700 - points[i - 1].offset) / (points[i].offset - points[i - 1].offset)
        assert.ok(Math.abs(source.value - (coords[i - 1] + p * (coords[i] - coords[i - 1]))) < .06)
    }
    fx.dispose()
})

test('Web 整组动画和文档时钟同时失效时，接续最后有效读数且不提前完成', async () => {
    const { x, a, b, mount, frames, advance, seek } = rig()
    const scene = mount()
    const done = []
    const job = x.to(100, { ...linear, onComplete: () => done.push(1) })
    seek(120)
    assert.equal((await x.snapshot()).value, 30)
    a.job.currentTime = b.job.currentTime = a.ownerDocument.timeline.currentTime = null
    const stale = b.job.oncancel
    a.job.oncancel()
    stale()
    assert.deepEqual([scene.path, x.value, job.state, frames.size], ['script', 30, 'running', 1])
    advance(100)
    assert.ok(Math.abs(x.value - 55) < 1e-10)
    advance(180)
    assert.deepEqual([job.state, done, frames.size], ['finished', [1], 0])
})

test('Web 对称缓动和双侧限幅即使中点共线也保留非线性，过密弹簧整组回退', () => {
    const { x, a, b, fx } = rig()
    const scene = fx.scene(s => {
        s.bind(a, { x })
        s.bind(b, { opacity: x.mul(3).sub(1) })
    })
    x.to(1, { duration: 24, ease: 'ease-in-out' })
    assert.ok(b.job.points.some(p => p.offset > 0 && p.offset < .5 && p.opacity === 0))
    assert.ok(b.job.points.some(p => p.offset < 1 && p.offset > .5 && p.opacity === 1))
    x.spring(4, { duration: 900, stiffness: 1e9, damping: 0 })
    assert.equal(scene.path, 'script')
    assert.deepEqual([a.job.cancels, b.job.cancels], [1, 1])
    fx.dispose()
})

test('Web 保留采样间隔内的窄峰值，正放、反向和非线性输入都经过相同分段点', () => {
    for (const ease of ['linear', 'ease-in-out']) {
        const { a, x, fx } = rig()
        const scene = fx.scene(s => s.bind(a, { opacity: x.mul(2).map([0, 7.8, 8, 8.2, 200], [0, 0, 1, 0, 0]) }))
        const job = x.to(100, { duration: 400, ease })
        const peak = () => a.job.points.find(point => point.opacity > .9999)
        assert.equal(scene.path, 'web')
        const forward = peak().offset * 400
        if (ease === 'linear') assert.ok(Math.abs(forward - 16) < 1e-6)
        a.job.currentTime = 200
        job.reverse()
        assert.ok(Math.abs(peak().offset * 200 + forward - 200) < .001)
        fx.dispose()
    }
})

test('Web 组合映射、限幅和距离在两个采样点之间折返也能达到峰值', () => {
    for (const shape of [
        x => x.map([3.8, 4], [0, 1]).sub(x.map([4, 4.2], [0, 1])),
        x => x.sub(3.8).clamp(0, .2).sub(x.sub(4).clamp(0, .2)).mul(5),
        x => x.sub(4).abs().map([0, .2], [1, 0]),
        x => x.sub(4).hypot(0).map([0, .2], [1, 0]),
        x => x.sub(4).mul(x.sub(4)).map([0, .04], [1, 0])
    ]) {
        const { a, x, fx } = rig()
        const scene = fx.scene(s => s.bind(a, { opacity: shape(x) }))
        x.to(100, linear)
        assert.equal(scene.path, 'web')
        assert.ok(a.job.points.some(p => Math.abs(p.offset * 400 - 16) < .001 && p.opacity > .9999))
        assert.deepEqual([a.job.points[0].opacity, a.job.points.at(-1).opacity], [0, 0])
        fx.dispose()
    }
})

test('Web 样式预采样不求值事件中未命中的短路分支', () => {
    const { a, x, fx, mount } = rig()
    const scene = mount(s => {
        const hidden = x.mul(1e307).map([0, 1, 2], [0, 1, 0])
        s.on(x.lt(0).and(hidden.gt(0)), 'enter', () => assert.fail('未命中分支'))
    })
    x.to(100, linear)
    assert.deepEqual([scene.path, a.jobs.length], ['web', 1])
    fx.dispose()
})

test('Web 条件表达式在中途或结束时溢出均停组一次，不提交无效帧', () => {
    for (const atEnd of [false, true]) {
        const { x, a, b, fx, advance, frames, seek } = rig()
        const errors = []
        const scene = fx.scene(s => {
            s.bind(a, { x })
            s.bind(b, { opacity: x.div(100) })
            s.on(x.mul(1e307).gt(20), 'enter', () => errors.push('不应触发'))
        }, { onError: reason => errors.push(reason) })
        x.to(100, linear)
        const stale = b.job.onfinish
        seek(atEnd ? 400 : 100)
        if (atEnd) { a.job.onfinish(); stale() }
        else advance(100)
        stale()
        assert.equal(scene.active, false)
        assert.equal(errors.length, 1)
        assert.match(errors[0], /有限数/)
        assert.equal(b.writes.at(-1)[1], '0')
        assert.equal(a.job.cancels, 1)
        fx.dispose()
        assert.equal(frames.size, 0)
    }
})
