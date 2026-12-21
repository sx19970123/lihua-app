import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'
import { frameClock } from './motion-view.mjs'

const webFlags = new Set(['WEB'])
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts', webFlags))
const { web } = await import(mioSource('shared/mio/motion/platform/web/web.ts', webFlags))
const { sampler } = await import(mioSource('shared/mio/motion/platform/web/web-sampling.ts', webFlags))
const { batchValues } = await import(mioSource('shared/mio/motion/scene/value-batch.ts', webFlags))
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

test('Web 成组更新只提交一份样式或动画，分开调用 set 仍同步写入有变化的节点', () => {
    const { mount, a, b, x, y, fx, seek, frames } = rig()
    mount()
    batchValues(fx, () => { x.set(20); y.set(33) })
    assert.deepEqual([a.writes.length, b.writes.length], [2, 2])
    assert.match(a.writes.at(-1)[1], /translate\(20px, 33px\)/)
    y.set(44)
    assert.deepEqual([a.writes.length, b.writes.length], [3, 2])
    const done = []
    batchValues(fx, () => {
        y.to(55, { ...linear, onComplete: () => done.push('y') })
        x.to(100, { ...linear, onComplete: () => done.push('x') })
    })
    assert.deepEqual([a.jobs.length, b.jobs.length, frames.size], [1, 1, 0])
    assert.match(a.job.points[0].transform, /translate\(20px, 44px\)/)
    seek(400)
    a.job.onfinish()
    b.job.onfinish()
    assert.deepEqual(done, ['y', 'x'])
    fx.dispose()
})

test('Web 不给静止层分配动画，整组静止只保留一条时间线并按时完成', () => {
    const { mount, a, b, x, y, fx, frames } = rig()
    const scene = mount()
    const job = y.to(50, linear)
    assert.deepEqual([scene.path, a.jobs.length, b.jobs.length], ['web', 1, 0])
    a.job.currentTime = 60
    x.set(25)
    assert.equal(b.jobs.length, 0)
    assert.deepEqual(b.writes, [['opacity', '0'], ['opacity', '0.25']])
    assert.equal(a.job.timing.duration, 340)
    a.job.onfinish()
    assert.equal(job.state, 'finished')
    assert.equal(b.writes.length, 2)
    const idle = y.to(50, linear)
    assert.equal(a.jobs.length + b.jobs.length, 3)
    assert.deepEqual([idle.state, frames.size], ['running', 0])
    const active = [...a.jobs, ...b.jobs].filter(item => !item.cancels)
    assert.equal(active.length, 1)
    active[0].onfinish()
    assert.equal(idle.state, 'finished')
    fx.dispose()
})

test('Web 旧动画提交终态时触发新命令，不会把刚提交的动画一起撤销', () => {
    const { mount, a, b, x, fx, seek } = rig()
    mount()
    x.to(100, linear)
    seek(400)
    const original = a.style
    let replacement
    Object.defineProperty(a, 'style', { value: {
        setProperty(key, value) {
            original.setProperty(key, value)
            if (!replacement) replacement = x.to(60, linear)
        }
    } })
    a.job.onfinish()
    b.job.onfinish()
    assert.deepEqual([replacement.state, a.job.cancels, b.job.cancels], ['running', 0, 0])
    seek(400)
    a.job.onfinish()
    b.job.onfinish()
    assert.equal(replacement.state, 'finished')
    assert.equal(x.value, 60)
    fx.dispose()
})

test('Web 未跨档时复用事件结果，越界和主动快照不修改旧事件', () => {
    const run = sampler({
        code: [{ op: 'input', args: [0] }, { op: 'step', args: [0] },
            { op: 'constant', args: [1] }, { op: 'gte', args: [0, 2] }],
        inputs: [0], events: [1, 3], layers: []
    }, [{ direction: 1, position: 0, duration: 100, value: 0,
        spans: [{ start: 0, end: 100, from: 0, to: 2, curve: [0] }] }])
    const start = run.events(0)
    assert.strictEqual(run.events(20, start), start)
    const next = run.events(50, start)
    assert.deepEqual(next, [1, true])
    assert.deepEqual(start, [0, false])
    assert.notStrictEqual(run.events(50), next)
    assert.strictEqual(run.events(51, next), next)
})

test('Web 短轨道完成回调抛错后仍观察同组长轨道，不遗留额外订阅', () => {
    const { mount, a, b, x, y, fx, clock, frames, seek, advance } = rig()
    // 真实共享时钟会移除抛错的订阅。
    clock.subscribe = fn => {
        const tick = now => {
            try { fn(now) } catch (error) { frames.delete(tick); throw error }
        }
        frames.add(tick)
        return () => frames.delete(tick)
    }
    const events = []
    mount(s => s.onStep(x.div(25), step => events.push(step)))
    const long = x.to(100, linear)
    const short = y.to(80, { duration: 100, ease: 'linear', onComplete() { throw Error('callback') } })
    seek(100)
    assert.throws(() => advance(100), /callback/)
    assert.deepEqual([short.state, long.state, frames.size], ['finished', 'running', 1])
    seek(200)
    advance(100)
    seek(400)
    a.job.onfinish()
    b.job.onfinish()
    assert.deepEqual(events, [1, 2, 4])
    assert.deepEqual([long.state, frames.size], ['finished', 0])
    fx.dispose()
})

test('Web 静态输入重复赋同值不重启同组的浏览器动画', () => {
    const { mount, a, b, x, y, fx } = rig()
    mount()
    x.to(100, linear)
    for (let i = 0; i < 30; i++) y.set(0)
    assert.deepEqual([a.jobs.length, b.jobs.length, a.job.cancels, b.job.cancels], [1, 1, 0, 0])
    y.set(10)
    assert.equal(a.jobs.length, 2)
    fx.dispose()
})

test('Web 只在阈值依赖的输入运动时订阅帧，其他层持续运动不会阻止休眠', () => {
    const { clock, mount, x, y, a, b, frames, seek, advance, fx } = rig()
    const wakes = new Map(), events = []
    clock.wake = (ms, tick) => {
        wakes.set(ms, tick)
        return () => wakes.delete(ms)
    }
    mount(s => {
        s.onStep(x.add(5).div(10), n => events.push(n))
        s.on(x.gte(12), 'enter', () => events.push('enter'))
    })
    const long = y.to(150, { ...linear, duration: 3000 })
    assert.deepEqual([frames.size, wakes.size], [0, 0])
    const short = x.to(20, { ...linear, delay: 500, duration: 200 })
    assert.deepEqual([frames.size, ...wakes.keys()], [0, 500])
    seek(500)
    const wake = wakes.get(500)
    wakes.clear()
    wake()
    assert.equal(frames.size, 1)
    for (const ms of [600, 700]) { seek(ms); advance(100) }
    assert.deepEqual([short.state, long.state, frames.size, wakes.size], ['finished', 'running', 0, 0])
    // 挂载时已在第 1 档，只有后续实际跨档才通知。
    assert.deepEqual(events, [2, 3, 'enter'])
    seek(3000)
    a.job.onfinish()
    b.job.onfinish()
    assert.equal(long.state, 'finished')
    fx.dispose()
})

test('Web 一分钟等待只在变化时预采样并观察阈值，中途到站不需要常驻帧', () => {
    const { clock, mount, x, y, a, b, frames, seek, advance, fx } = rig()
    const wakes = new Map(), events = []
    clock.wake = (ms, tick) => {
        wakes.set(ms, tick)
        return () => wakes.delete(ms)
    }
    function wake(delay, position) {
        seek(position)
        const tick = wakes.get(delay)
        assert.ok(tick)
        wakes.delete(delay)
        tick(clock.now())
    }
    const scene = mount(s => s.on(x.gte(50), 'enter', () => events.push('enter')))
    x.to(100, { ...linear, delay: 60000, onComplete: () => events.push('end') })
    assert.equal(scene.path, 'web')
    assert.ok(a.job.points.length < 24)
    assert.equal(frames.size, 0)
    wake(60000, 60000)
    assert.equal(frames.size, 1)
    seek(60200)
    advance(16)
    assert.deepEqual(events, ['enter'])
    a.job.onfinish()
    b.job.onfinish()
    assert.deepEqual(events, ['enter', 'end'])
    assert.equal(frames.size, 0)
    scene.dispose()
    mount()
    x.to(0, linear)
    y.to(10, { ...linear, duration: 200, onComplete: () => events.push('y') })
    assert.equal(frames.size, 0)
    wake(200, 200)
    assert.equal(events.at(-1), 'y')
    assert.equal(frames.size, 0)
    fx.dispose()
    assert.equal(wakes.size, 0)
})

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
