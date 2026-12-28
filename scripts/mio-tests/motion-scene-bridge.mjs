import assert from 'node:assert/strict'
import test from 'node:test'
import { frameClock } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const { createCropContext } = await import(mioSource('components/mio-image-cropper/crop-context.ts'))
const { createCropMotion, BACKDROP_FADE_MS } = await import(mioSource('components/mio-image-cropper/core/crop-motion.ts'))
const { batchValues } = await import(mioSource('shared/mio/motion/scene/value-batch.ts'))
const linear = { duration: 400, ease: 'linear' }

function node() {
    const writes = []
    return { isConnected: true, writes, style: { setProperty: (name, value) => writes.push([name, value]) } }
}

// 替身只保存跨桥消息。真实的数值求解与 UIKit 写入由 motion:test:plan 和 motion:test:ios 验证。
function rig(options, path = 'ios') {
    const time = frameClock()
    const log = { staged: [], opened: [], commands: [], stopped: [], reads: 0, listened: 0 }
    let deliver
    const plugin = {
        prepareMotionNode(id, element) { log.staged.push(element); return !element.reject },
        listenMotionScenes(callback) { log.listened++; deliver = callback },
        attachMotionScene(id, data) {
            const plan = JSON.parse(data)
            log.opened.push({ id, plan })
            log.frame = { revision: 0, events: plan.events.map(id => plan.code[id].op === 'step' ? 0 : false),
                positions: plan.inputs.map(() => 0) }
            return !plugin.reject
        },
        updateMotionScene(id, data) {
            const command = JSON.parse(data)
            log.commands.push(command)
            if (plugin.reject) return false
            Object.assign(log.frame, { revision: command.revision, positions: command.tracks.map(t => t.position) })
            return true
        },
        readMotionScene() { log.reads++; return JSON.stringify(log.frame) },
        stopMotion(id) { log.stopped.push(id) },
        playMotion() { return false }
    }
    const fx = createMotionEngine(options, createBridge(plugin, path), time.clock)
    return {
        ...time, fx, log, plugin,
        signal(update = {}, id = log.opened.at(-1).id) { deliver(id, JSON.stringify({ ...log.frame, ...update })) }
    }
}

for (const path of ['ios', 'android', 'harmony']) {
    test(path + ' 首次写色由原生接管时，普通时间线能直接从当前帧续播', () => {
        const { fx, log, advance } = rig(undefined, path)
        const label = node(), p = fx.value(0)
        label.style.getPropertyValue = () => 'rgb(128, 128, 128)'
        const scene = fx.scene(s => s.bind(label, {
            color: s.mixColor('#000', '#fff', p),
            backgroundColor: s.mixColor('#fff', '#000', p)
        }))
        p.to(1, linear)
        advance(230)
        log.frame.positions = [200]
        fx.to(label, { color: '#000', backgroundColor: '#fff', ...linear })
        assert.equal(scene.active, false)
        assert.deepEqual(label.writes.slice(0, 2), [['color', 'rgba(128,128,128,1)'], ['background-color', 'rgba(128,128,128,1)']])
        advance(200)
        assert.deepEqual(label.writes.slice(-2), [['color', 'rgba(64,64,64,1)'], ['background-color', 'rgba(192,192,192,1)']])
        fx.dispose()
    })

    test(path + ' 旧插件拒绝颜色计划时整组退到脚本，静态颜色和位移都可继续更新', () => {
        const { fx, plugin, log } = rig(undefined, path)
        plugin.reject = true
        const label = node(), p = fx.value(0)
        const scene = fx.scene(s => s.bind(label, {
            color: s.mixColor('#f00', '#00f', p), backgroundColor: '#fff', x: p.mul(20)
        }))
        assert.equal(scene.path, 'script')
        assert.ok(scene.reason)
        assert.deepEqual(label.writes.slice(0, 2), [['color', 'rgba(255,0,0,1)'], ['background-color', 'rgba(255,255,255,1)']])
        p.set(.5)
        assert.deepEqual(label.writes.at(-2), ['color', 'rgba(128,0,128,1)'])
        assert.match(label.writes.at(-1)[1], /translate\(10px,/)
        assert.equal(log.opened.length, 1)
        fx.dispose()
    })

    test(path + ' 文字、背景、滚动和位移共用一个输入，端点只传一次，交接时按最后原生帧冻结', () => {
        const { fx, log, frames, advance } = rig(undefined, path)
        const label = node(), row = Object.assign(node(), { scrollLeft: 7 }), p = fx.value(0)
        const scene = fx.scene(s => {
            const ink = s.mixColor('#FFF', '#0000', p)
            s.bind(label, { color: ink, x: p.mul(128) })
            s.bind(row, { backgroundColor: ink, scrollLeft: p.mul(100) })
        })
        assert.equal(scene.path, path)
        const { plan } = log.opened[0]
        assert.deepEqual(plan.inputs, [0])
        const [text, bg] = plan.layers.map(layer => layer.bindings[0])
        assert.deepEqual(text, { key: 'color', id: 0, colors: [0xffffffff, 0] })
        assert.deepEqual(bg, { ...text, key: 'backgroundColor' })
        p.to(1, linear)
        advance(230)
        assert.deepEqual([frames.size, log.commands.length, log.opened.length, label.writes.length], [0, 1, 1, 0])
        assert.ok(!JSON.stringify(log.commands).includes('colors'))
        log.frame.positions = [200]
        scene.dispose()
        const midpoint = 'rgba(128,128,128,' + 128 / 255 + ')'
        assert.deepEqual(label.writes[0], ['color', midpoint])
        assert.deepEqual(row.writes, [['background-color', midpoint]])
        assert.equal(row.scrollLeft, 7)
        fx.dispose()
    })

    test(path + ' 滚动和位移只提交一次计划，原生运行及卸载均不从脚本写回滚动位置', () => {
        const { fx, log, frames, advance } = rig(undefined, path)
        const box = node(), p = fx.value(10)
        const writes = []
        Object.defineProperty(box, 'scrollLeft', { get: () => 98, set: v => writes.push(v) })
        const scene = fx.scene(s => s.bind(box, { scrollLeft: p, x: p.mul(-1) }))
        assert.equal(scene.path, path)
        assert.deepEqual(log.staged, [box])
        assert.deepEqual(log.opened[0].plan.layers[0].bindings.map(b => b.key), ['scrollLeft', 'x'])
        p.to(110, linear)
        advance(220)
        assert.deepEqual([frames.size, log.commands.length, log.opened.length, box.writes.length], [0, 1, 1, 0])
        log.frame.positions = [200]
        scene.dispose()
        assert.deepEqual(writes, [])
        assert.match(box.writes[0][1], /translate\(-60px,/)
        assert.deepEqual(log.stopped, [log.opened[0].id])
        fx.dispose()
    })

    test(path + ' 静止输入直接提交，同步改两轴只读一次平台并在同一时刻接续', () => {
        const { fx, log, advance, signal, frames } = rig(undefined, path)
        const x = fx.value(0), y = fx.value(0), done = []
        fx.scene(s => s.bind(node(), { x, y }))
        batchValues(fx, () => { x.set(10); y.set(20) })
        assert.deepEqual([log.reads, log.commands.length], [0, 1])
        assert.deepEqual(log.commands[0].tracks.map(t => t.value), [10, 20])
        batchValues(fx, () => { x.to(110, linear); y.to(220, linear) })
        assert.deepEqual([log.reads, log.commands.length], [0, 2])
        advance(250)
        log.frame.positions = [200, 100]
        const late = structuredClone(log.frame)
        batchValues(fx, () => {
            y.to(0, { ...linear, onComplete() { done.push('y') } })
            x.to(0, { ...linear, onComplete() { done.push('x') } })
        })
        assert.deepEqual([log.reads, log.commands.length], [1, 3])
        assert.deepEqual(log.commands[2].tracks.map(t => [t.spans[0].from, t.position]), [[60, 0], [70, 0]])
        signal(late)
        signal({ positions: [400, 400] })
        assert.deepEqual([done, x.value, y.value, frames.size], [['y', 'x'], 0, 0, 0])
        y.set(1)
        assert.deepEqual([log.reads, log.commands.length], [1, 4])
        fx.dispose()
    })

    test(path + ' 同组完成通知抛错不会让其余输入一直处于运行中', () => {
        const { fx, signal } = rig(undefined, path)
        const x = fx.value(0), y = fx.value(0), events = []
        fx.scene(s => s.bind(node(), { x, y }))
        const a = x.to(100, { ...linear, onComplete() { throw Error('callback') } })
        const b = y.to(200, { ...linear, onComplete() { events.push(y.value) } })
        assert.throws(() => signal({ positions: [400, 400] }), /callback/)
        signal({ positions: [400, 400] })
        assert.deepEqual([a.state, b.state, events], ['finished', 'finished', [200]])
        fx.dispose()
    })

    test(path + ' 同值静态输入不读回或重发整组，运行中或暂停的同值赋值仍能取消', () => {
        const { fx, log } = rig(undefined, path)
        const x = fx.value(0), y = fx.value(0), views = Array.from({ length: 10 }, node)
        fx.scene(s => views.forEach(view => s.bind(view, { x, y })))
        const moving = x.to(100, linear)
        const before = [log.reads, log.commands.length]
        for (let i = 0; i < 30; i++) y.set(0)
        assert.deepEqual([log.reads, log.commands.length], before)
        x.set(0)
        assert.equal(moving.state, 'cancelled')
        const paused = x.to(100, linear)
        paused.pause()
        x.set(0)
        assert.equal(paused.state, 'cancelled')
        assert.equal(log.commands.at(-1).tracks[0].direction, 0)
        fx.dispose()
    })
}

test('iOS 跨档只需一条事件，可与条件同报，错误类型触发整组回退', () => {
    const { fx, log, signal, frames } = rig()
    const x = fx.value(0), view = node(), results = []
    const scene = fx.scene(s => {
        s.bind(view, { x })
        s.onStep(x, value => results.push(value))
        s.on(x.gte(50), 'enter', () => results.push('enter'))
    }, { preferHighFrameRate: true })
    const { plan } = log.opened[0]
    assert.deepEqual(plan.events.map(id => plan.code[id].op), ['step', 'gte'])
    assert.equal(plan.preferHighFrameRate, true)
    x.to(100, linear)
    signal({ positions: [48], events: [12, false] })
    signal({ positions: [49], events: [12, false] })
    signal({ positions: [240], events: [60, true] })
    assert.deepEqual([results, frames.size, view.writes.length], [[12, 60, 'enter'], 0, 0])
    signal({ positions: [260], events: [65.5, true] })
    assert.equal(scene.path, 'script')
    assert.equal(frames.size, 1)
    fx.dispose()
})

test('同一实例可为每次联动和二维手势独立选择策略，显式 system 优先于旧开关', () => {
    const { fx, log, plugin } = rig()
    for (const options of [{ frameRate: 'maximum' }, { frameRate: 'system', preferHighFrameRate: true }, {}]) {
        const x = fx.value(0)
        fx.scene(s => s.bind(node(), { x }), options)
    }
    assert.deepEqual(log.opened.map(row => row.plan.preferHighFrameRate), [true, false, undefined])
    let pan
    plugin.attachMotionPan = (id, area, data) => { pan = JSON.parse(data); return true }
    fx.scene(s => {
        const touch = s.pan(node())
        s.bind(node(), { x: touch.x })
        touch.release({ cases: [], fallback: { key: 'restore', to: { x: 0 } } })
    }, { frameRate: 'maximum' })
    assert.equal(pan.scene.preferHighFrameRate, true)
    fx.dispose()
})

test('iOS 场景可以显式取消高刷偏好，不会被省略成原生默认值', () => {
    const { fx, log } = rig()
    const x = fx.value(0)
    fx.scene(s => s.bind(node(), { x }), { preferHighFrameRate: false })
    assert.equal(log.opened[0].plan.preferHighFrameRate, false)
    fx.dispose()
})

test('iOS 显示间隔随到站通知提供，重播清空旧批次，过期和异常统计不能污染新批次', () => {
    const { fx, log, signal, frames } = rig()
    const x = fx.value(0), completed = []
    const scene = fx.scene(s => s.bind(node(), { x }), { measureFrameIntervals: true })
    const { plan } = log.opened[0]
    assert.equal(plan.measureFrameIntervals, true)
    assert.equal(plan.preferHighFrameRate, undefined)
    const stats = { intervals: 47, elapsedMs: 392, longestMs: 10 }
    x.to(100, { ...linear, onComplete: () => completed.push(scene.frameStats) })
    signal({ positions: [400], frameStats: stats })
    assert.deepEqual(completed, [stats])
    x.to(0, linear)
    assert.equal(scene.frameStats, null)
    signal({ revision: 1, positions: [400], frameStats: stats })
    signal({ positions: [400], frameStats: { ...stats, intervals: -1 } })
    assert.equal(scene.frameStats, null)
    assert.equal(frames.size, 0)
    fx.dispose()
})

for (const path of ['ios', 'android', 'harmony']) test(path + ' 联动一次下发指令，普通显示帧不订阅脚本时钟，呈现层与轨迹分开读取', async () => {
    const { fx, frames, advance, log, signal } = rig({}, path)
    const a = node(), b = node(), p = fx.value(0), events = []
    const scene = fx.scene(s => {
        const k = p.map([0, 1], [.9, 1])
        s.bind(a, { y: p.map([0, 1], [24, 0]), scale: k })
        s.bind(b, { opacity: p.mul(.5) })
        s.on(p.gte(.5), 'enter', () => events.push('enter'))
    })
    assert.deepEqual([scene.path, scene.reason], [path, null])
    const job = p.to(1, { ...linear, onComplete: () => events.push('done'), onFallback: assert.fail })
    assert.deepEqual([job.path, job.reason], [path, null])
    assert.deepEqual(log.staged, [a, b])
    const { plan } = log.opened[0]
    assert.deepEqual(plan.inputs, [0])
    assert.deepEqual(plan.layers[0].base, [0, 0, 0, 1, 1])
    assert.equal(plan.layers[0].bindings[1].id, plan.layers[0].bindings[2].id)
    assert.deepEqual(log.commands[0].tracks[0].spans[0].curve, [0])
    const reads = log.reads
    advance(220)
    assert.equal(p.value, .55)
    assert.deepEqual([frames.size, a.writes.length, b.writes.length, log.reads, log.commands.length], [0, 0, 0, reads, 1])
    log.frame.positions = [200]
    const sample = await p.snapshot()
    assert.deepEqual(sample, { source: 'native-frame', timestamp: 220, velocity: 2.5, phase: 'running', target: 1,
        value: .5, remaining: 200 })
    assert.deepEqual((await scene.snapshot()).get(p), sample)
    assert.equal((await scene.presentation()).size, 0)
    log.frame.presentation = [{ transform: [.94, 0, 0, .94, 0, 13], opacity: 1 }, null]
    assert.deepEqual(await scene.presentation(), new Map([[a, log.frame.presentation[0]]]))
    assert.deepEqual(events, [])
    signal({ events: [true] })
    signal({ events: [true] })
    signal({ positions: [400], events: [true] })
    assert.deepEqual(events, ['enter', 'done'])
    assert.equal(job.state, 'finished')
    assert.equal(p.value, 1)
    scene.dispose()
    scene.dispose()
    signal({ events: [false] })
    assert.deepEqual([log.stopped.length, frames.size, (await scene.presentation()).size], [1, 0, 0])
})

test('iOS 联动以最近一次提交为准续播、反向、改目标，旧批次通知失效', async () => {
    const { fx, advance, frames, log, signal } = rig()
    const x = fx.value(0), y = fx.value(2), a = node(), done = []
    const scene = fx.scene(s => s.bind(a, { x, y }))
    const first = x.to(1, { ...linear, onCancel: () => done.push('cancel') })
    advance(222)
    log.frame.positions[0] = 200
    const other = y.spring(50, { duration: 500, delay: 100, stiffness: 120, damping: 14, velocity: -1 })
    const command = () => log.commands.at(-1).tracks
    assert.equal(command()[0].position, 200)
    assert.deepEqual(command()[1].spans[0].curve, [2, 120, 14, -1])
    const old = structuredClone(log.frame)
    const next = x.to(0, { ...linear, onComplete: () => done.push('new') })
    assert.equal(first.state, 'cancelled')
    assert.equal(command()[0].spans[0].from, .5)
    log.frame.positions = [120, 50]
    const frame = await scene.snapshot()
    assert.equal(frame.get(x).timestamp, frame.get(y).timestamp)
    assert.equal(frame.get(x).velocity, -1.25)
    assert.equal(frame.get(y).phase, 'delayed')
    next.pause()
    assert.deepEqual(command()[0], { value: .35, direction: 0, duration: 0, position: 0, spans: [] })
    next.seek(200)
    assert.equal(x.value, .25)
    next.reverse()
    next.resume()
    assert.deepEqual([command()[0].direction, command()[0].position], [-1, 200])
    signal({ ...old, positions: [400, 600] })
    assert.equal(next.state, 'running')
    assert.equal(other.state, 'running')
    signal({ positions: [0, 180] })
    assert.equal(x.value, .5)
    assert.equal(other.state, 'running')
    log.frame.positions[1] = 180
    other.cancel()
    assert.equal(command()[1].direction, 0)
    assert.deepEqual(done, ['cancel', 'new'])
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('iOS 联动到站事件内反播，下一次到站时才完成，立即复位不重复触发', () => {
    const { fx, log, signal } = rig()
    const p = fx.value(0), events = []
    let job
    fx.scene(s => {
        s.on(p.gte(1), 'enter', () => { events.push('in'); job.reverse() })
        s.on(p.gte(1), 'leave', () => events.push('out'))
    })
    job = p.to(1, { ...linear, onComplete: () => events.push('done') })
    Object.assign(log.frame, { positions: [400], events: [true, true] })
    signal()
    assert.equal(job.state, 'running')
    assert.equal(log.commands.at(-1).tracks[0].direction, -1)
    signal({ positions: [0], events: [false, false] })
    p.set(0)
    assert.deepEqual(events, ['in', 'out', 'done'])
    assert.equal(job.state, 'finished')
    fx.dispose()
})

test('iOS 联动拒绝宿主、拒绝计划、缺少插件、布局属性与强制兼容都整组退回', () => {
    for (const mode of ['missing', 'target', 'attach', 'layout', 'forced']) {
        const { fx, log, plugin, frames, advance } = rig({ driver: mode === 'forced' ? 'script' : 'auto' })
        const p = fx.value(0), a = node(), b = node()
        if (mode === 'missing') delete plugin.attachMotionScene
        if (mode === 'target') b.reject = true
        if (mode === 'attach') plugin.reject = true
        const group = fx.scene(s => {
            s.bind(a, { x: p })
            s.bind(b, mode === 'layout' ? { width: p } : { opacity: p })
        })
        assert.equal(group.path, 'script')
        assert.ok(group.reason)
        assert.equal(log.stopped.length, ['target', 'attach'].includes(mode) ? 1 : 0)
        const job = p.to(1, linear)
        assert.equal(job.path, 'script')
        assert.equal(frames.size, 1)
        advance(200)
        assert.equal(a.writes.length, 2)
        assert.equal(b.writes.length, 2)
        assert.equal(log.commands.length, 0)
        fx.dispose()
        assert.equal(frames.size, 0)
    }
})

test('原生场景中途退回脚本，透明度和输入共享保留手动滚动，新滚动指令仍能接管', () => {
    for (const mode of ['shared', 'opacity', 'settled', 'scroll']) {
        const { fx, plugin, signal } = rig()
        const row = Object.assign(node(), { tagName: 'SCROLL-VIEW', scrollLeft: 10 })
        const left = fx.value(10), alpha = fx.value(1)
        const group = fx.scene(s => s.bind(row, { scrollLeft: left, opacity: alpha }))
        if (mode === 'settled') {
            left.to(20, linear)
            signal({ positions: [400, 0] })
        } else left.set(20)
        row.scrollLeft = 93
        if (mode === 'shared') fx.scene(s => s.bind(node(), { opacity: alpha }))
        else {
            plugin.reject = true
            if (mode === 'scroll') left.set(35)
            else alpha.set(.6)
        }
        assert.equal(group.path, 'script')
        alpha.set(.4)
        assert.equal(row.scrollLeft, mode === 'scroll' ? 35 : 93, mode)
        left.set(71)
        assert.equal(row.scrollLeft, 71)
        fx.dispose()
    }
})

test('iOS 联动原生轨道被拒、输入共享和非法通知均从同一时刻接回一条脚本订阅', () => {
    for (const mode of ['update', 'shared', 'bad']) {
        const { fx, frames, advance, log, signal, plugin } = rig()
        const a = node(), b = node(), x = fx.value(0), y = fx.value(0)
        const group = fx.scene(s => { s.bind(a, { x }); s.bind(b, { opacity: y }) })
        const first = x.to(100, linear)
        y.to(1, linear)
        advance(100)
        log.frame.positions = [100, 100]
        if (mode === 'shared') {
            const other = fx.scene(s => s.bind(node(), { x }))
            assert.equal(other.path, 'script')
        } else if (mode === 'bad') signal({ positions: [] })
        else {
            plugin.reject = true
            y.to(1, { duration: 300, ease: 'linear' })
        }
        assert.equal(group.path, 'script')
        assert.equal(first.path, 'script')
        assert.equal(frames.size, 1)
        assert.equal(log.stopped.length, 1)
        assert.match(a.writes.at(-1)[1], /translate\(25px/)
        signal({ positions: [400, 400] })
        advance(100)
        assert.equal(x.value, 50)
        assert.equal(y.value, .5)
        advance(200)
        assert.equal(first.state, 'finished')
        assert.equal(frames.size, 0)
        fx.dispose()
    }
})

test('iOS 联动接管普通时间线时从末次平台位置起跑，失效后释放整组且只通知一次', () => {
    const { fx, log, signal, frames, advance } = rig()
    const a = node(), b = node(), x = fx.value(0), failures = []
    const scene = fx.scene(s => s.bind(a, { x }))
    x.to(100, linear)
    advance(240)
    log.frame.positions = [200]
    fx.to(a, { x: 150, ...linear })
    assert.equal(scene.active, false)
    assert.match(a.writes.at(-1)[1], /translate\(50px/)
    advance(200)
    assert.match(a.writes.at(-1)[1], /translate\(100px/)
    const next = fx.scene(s => s.bind(b, { y: x }), { onError: reason => failures.push(reason) })
    signal({ error: '联动目标节点已卸载' })
    signal({ error: '重复通知' })
    assert.equal(next.active, false)
    assert.equal(log.listened, 1)
    assert.deepEqual(failures, ['联动目标节点已卸载'])
    fx.dispose()
    assert.equal(frames.size, 0)
})

const square = { id: 'square', aspect: 1 }
function cropper(t, preferences, platform) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const test = rig(undefined, platform), { fx, log, signal } = test
    const ctx = createCropContext()
    ctx.stage.value = { x: 0, y: 0, width: 400, height: 600 }
    ctx.image.value = { width: 1200, height: 800 }
    ctx.initialize(square)
    const layers = { selection: node(), rotation: node() }
    const motion = createCropMotion(ctx.edit, fx, () => layers, preferences)
    const turn = () => motion.run('rotate', () => ctx.rotate(square))
    const flip = () => motion.run('mirror', ctx.flip)
    const tracks = () => log.commands.at(-1).tracks
    const frame = time => {
        log.frame.positions = tracks().map(t => t.direction ? time : 0)
    }
    const complete = () => {
        frame(Math.max(...tracks().map(t => t.duration)))
        signal()
    }
    t.after(() => fx.dispose())
    return { ...test, ctx, motion, turn, flip, tracks, layers, frame, complete }
}

for (const platform of ['ios', 'android', 'harmony']) {
    test(platform + ' 裁剪原生联动只在建立选区轨道时读取刷新率，连续改目标不重启', t => {
        const frameRate = { value: 'system' }
        const { turn, flip, complete, log } = cropper(t, { frameRate, instant: { value: false } }, platform)
        turn()
        frameRate.value = 'maximum'
        t.mock.timers.tick(BACKDROP_FADE_MS)
        assert.equal(log.opened[0].plan.preferHighFrameRate, true)
        frameRate.value = 'system'
        flip()
        assert.equal(log.opened.length, 1)
        complete()
        flip()
        t.mock.timers.tick(BACKDROP_FADE_MS)
        assert.equal(log.opened[1].plan.preferHighFrameRate, false)
        complete()
        frameRate.value = undefined
        turn()
        t.mock.timers.tick(BACKDROP_FADE_MS)
        assert.equal('preferHighFrameRate' in log.opened[2].plan, false)
    })
}

test('iOS 裁剪固定选区只在改目标时读一次位置，旋转续速、镜像制动，归还临时变换层', t => {
    const { turn, flip, log, tracks, motion, frame, complete, layers, frames, signal } = cropper(t)
    turn()
    assert.equal(log.opened.length, 0)
    t.mock.timers.tick(BACKDROP_FADE_MS)
    assert.deepEqual(log.staged, [layers.selection, layers.rotation])
    assert.equal(frames.size, 0)
    assert.equal(log.commands.length, 1)
    const angle = tracks().findIndex(x => x.direction && x.spans[0].to === 90)
    assert.deepEqual(tracks()[angle].spans[0].curve, [3])
    const stale = structuredClone(log.frame)
    frame(150)
    turn()
    assert.equal(log.reads, 1)
    const next = tracks()[angle].spans[0]
    assert.ok(Math.abs(next.from - 45) < 1e-7)
    assert.equal(next.to, 180)
    assert.equal(next.curve[0], 7)
    assert.ok(Math.abs(next.curve[1] * (next.to - next.from) * 1000 / (next.end - next.start) - 150 * Math.PI) < .001)
    frame(160)
    flip()
    const mirror = tracks().findIndex(x => x.spans[0]?.curve[0] === 4)
    assert.deepEqual(tracks()[angle].spans[0], next)
    frame(290)
    flip()
    assert.equal(log.reads, 3)
    assert.deepEqual(tracks()[mirror].spans.map(s => s.curve[0]), [6, 7])
    assert.ok(Math.abs(tracks()[mirror].spans[0].from) < 1e-7)
    signal(stale)
    assert.ok(motion.selectionMotion.value)
    complete()
    assert.equal(motion.selectionMotion.value, null)
    assert.equal(motion.preview.value.angle, 180)
    assert.equal(motion.preview.value.mirror, 1)
    assert.equal(log.commands.length, 4, '末帧由模板合并提交，不提前归零临时层')
    assert.deepEqual([log.opened.length, log.stopped.length, frames.size], [1, 1, 0])
})

test('iOS 裁剪中途换比例、原生拒绝续播、复原都从原生最后提交的 45 度交给脚本', t => {
    const { turn, ctx, motion, frames, frame, advance, plugin, log } = cropper(t)
    for (const mode of ['layout', 'rejected', 'reset']) {
        ctx.initialize(square)
        turn()
        t.mock.timers.tick(BACKDROP_FADE_MS)
        frame(150)
        if (mode === 'layout') motion.run('move', () => ctx.select({ id: 'wide', aspect: 16 / 9 }))
        if (mode === 'reset') motion.run('reset', ctx.reset)
        if (mode === 'rejected') {
            plugin.reject = true
            turn()
            plugin.reject = false
        }
        assert.ok(Math.abs(motion.preview.value.angle - 45) < 1e-6, mode + ' 交接应保留半程角度')
        assert.equal(frames.size, 1)
        advance(1000)
        assert.equal(frames.size, 0)
        assert.equal(motion.selectionMotion.value, null)
        assert.equal(motion.preview.value.angle, mode === 'layout' ? 90 : mode === 'reset' ? 0 : 180)
    }
    assert.equal(log.stopped.length, 3)
})

test('iOS 裁剪触摸打断与换源卸载不保留残留回调或显示时钟', t => {
    const { turn, motion, frames, frame, fx, log, signal } = cropper(t)
    turn()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    frame(75)
    motion.finish()
    const { id } = log.opened[0]
    turn()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    signal({ revision: 1 }, id)
    assert.ok(motion.selectionMotion.value)
    fx.dispose()
    assert.deepEqual([log.opened.length, log.stopped.length, frames.size], [2, 2, 0])
})

test('iOS 联动读取丢失只返回轨迹估计，下一次控制命令才整组交接并通知一次', async () => {
    const { fx, frames, advance, plugin, log } = rig()
    const p = fx.value(0), a = node(), reasons = []
    const group = fx.scene(s => s.bind(a, { x: p }))
    const job = p.to(1, { ...linear, onFallback: message => reasons.push(message) })
    advance(100)
    plugin.readMotionScene = () => ''
    assert.equal((await p.snapshot()).source, 'trajectory')
    assert.equal((await group.snapshot()).get(p).source, 'trajectory')
    assert.deepEqual([group.path, frames.size, a.writes.length, log.stopped.length, reasons.length], ['ios', 0, 0, 0, 0])
    job.pause()
    assert.equal(p.value, .25)
    assert.equal(job.path, 'script')
    assert.deepEqual(reasons, [group.reason])
    assert.equal(job.reason, group.reason)
    job.resume()
    advance(300)
    assert.equal(job.state, 'finished')
    assert.equal(reasons.length, 1)
    fx.dispose()
})

test('iOS 联动命令被拒仍保留本次越界和相同数值暂停，脚本不重复提交', () => {
    const { fx, plugin, frames, advance } = rig()
    const p = fx.value(0), a = node(), events = []
    const group = fx.scene(s => {
        s.bind(a, { x: p })
        s.on(p.gte(.5), 'enter', () => events.push('enter'))
    })
    const job = p.to(1, { ...linear, onFallback: () => events.push('fallback') })
    job.pause()
    plugin.reject = true
    job.seek(200)
    assert.equal(group.path, 'script')
    assert.equal(job.state, 'paused')
    assert.deepEqual(events, ['enter', 'fallback'])
    assert.equal(a.writes.length, 1)
    job.resume()
    advance(200)
    assert.deepEqual(events, ['enter', 'fallback'])
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('iOS 联动挂载在脚本最后两帧之间时不会遗留已经到站的运行任务', () => {
    const { fx, clock, frames } = rig()
    const p = fx.value(0), log = []
    const job = p.to(1, { ...linear, onComplete: () => log.push('done') })
    clock.now = () => 401
    const scene = fx.scene(s => s.bind(node(), { x: p }))
    assert.deepEqual([scene.path, p.value, job.state, frames.size], ['ios', 1, 'finished', 0])
    assert.deepEqual(log, ['done'])
    fx.dispose()
})

test('iOS 裁剪原生运行中失效，从最后提交帧接回脚本，迟到的完成不覆盖重定向', t => {
    const { turn, motion, frame, log, signal, advance, frames } = cropper(t)
    turn()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    frame(150)
    signal({ error: '模拟宿主中断' })
    assert.equal(frames.size, 1)
    assert.ok(Math.abs(motion.preview.value.angle - 45) < 1e-6)
    turn()
    signal({ positions: log.frame.positions.map(() => 300) })
    assert.equal(frames.size, 1)
    advance(400)
    assert.deepEqual([motion.preview.value.angle, log.stopped.length, frames.size], [180, 1, 0])
})

test('iOS 裁剪读取异常时以轨迹估算改目标，重新定向整组走脚本', t => {
    const { turn, motion, plugin, frames, advance, log } = cropper(t)
    turn()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(150)
    plugin.readMotionScene = () => 'invalid'
    turn()
    assert.equal(frames.size, 1)
    assert.ok(Math.abs(motion.preview.value.angle - 45) < 1e-6)
    assert.equal(log.stopped.length, 1)
    advance(400)
    assert.equal(motion.preview.value.angle, 180)
    assert.equal(frames.size, 0)
})

test('iOS 联动到站通知还在跨桥时，另一输入改值不会把到站任务永久留在 running', () => {
    const { fx, log, signal, advance, frames } = rig()
    const x = fx.value(0), y = fx.value(0), events = []
    fx.scene(s => s.bind(node(), { x, y }))
    const job = x.to(1, { ...linear, onComplete: () => events.push('done') })
    advance(400)
    log.frame.positions = [400, 0]
    const late = structuredClone(log.frame)
    y.set(2)
    signal(late)
    assert.deepEqual([job.state, x.value, y.value, frames.size], ['finished', 1, 2, 0])
    assert.deepEqual(events, ['done'])
    fx.dispose()
})

test('iOS 联动替换时取消回调可查询新任务，旧轨道进度不会错套到新一轮', async () => {
    const { fx, log, advance } = rig()
    const x = fx.value(0), y = fx.value(0)
    const scene = fx.scene(s => s.bind(node(), { x, y }))
    let peek
    x.to(1, { ...linear, onCancel: () => { peek = scene.snapshot() } })
    advance(200)
    log.frame.positions[0] = 200
    const next = x.to(0, linear)
    assert.equal((await peek).get(x).value, .5)
    assert.equal(next.time, 0)
    assert.equal(log.commands.at(-1).tracks[0].position, 0)
    fx.dispose()
})

test('iOS 双输入联动在 4,000 步交错控制和独立到站时与通用时钟一致', async () => {
    function create(options) {
        const host = rig(options)
        const values = [host.fx.value(0), host.fx.value(0)]
        const scene = host.fx.scene(s => s.bind(node(), { x: values[0], y: values[1] }))
        return { ...host, values, scene, jobs: [], events: [] }
    }
    const native = create(), script = create({ driver: 'script' })
    let seed = 517
    function random(n) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return Math.floor(n * seed / 0x100000000)
    }
    function tick(ms) {
        script.advance(ms)
        native.advance(ms)
        // 不重复实现采样，只模拟原生显示时钟前进，以及终点处的稀疏通知。
        const last = native.log.commands.at(-1)
        if (!last) return
        let reached = false
        const times = native.log.frame.positions
        last.tracks.forEach(({ direction, duration }, i) => {
            const before = times[i]
            times[i] = Math.max(0, Math.min(duration, before + direction * ms))
            if (before !== times[i] && times[i] === (direction > 0 ? duration : 0)) reached = true
        })
        if (reached) native.signal()
    }
    for (let step = 0; step < 4000; step++) {
        const i = random(2), op = random(16), target = random(100) - 50, amount = random(320)
        const delay = random(3) * 15, duration = [0, 47, 140, 300][random(4)]
        const ease = ['linear', 'ease-out', { stiffness: 121, damping: 16 }][random(3)]
        if (op >= 10) tick(amount % 72)
        else for (const host of [native, script]) {
            const p = host.values[i], job = host.jobs[i]
            switch (op) {
                case 0: p.set(target); break
                case 1: job?.pause(); break
                case 2: job?.resume(); break
                case 3: job?.reverse(); break
                case 4: job?.seek(amount); break
                case 5: job?.finish(); break
                case 6: p.stop(); break
                default:
                    host.jobs[i] = p.to(target, { duration, delay, ease,
                        onComplete: () => host.events.push('done' + i),
                        onCancel: () => host.events.push('cancel' + i) })
            }
        }
        assert.equal(native.frames.size, 0)
        assert.equal(native.scene.path, 'ios')
        const observed = await native.scene.snapshot()
        const expected = await script.scene.snapshot()
        for (let axis = 0; axis < 2; axis++) {
            const a = observed.get(native.values[axis]), b = expected.get(script.values[axis])
            const description = 'step ' + step + ' op ' + op + ' axis ' + axis
            assert.deepEqual({ ...a, source: b.source }, b, description)
            assert.equal(native.jobs[axis]?.state, script.jobs[axis]?.state, description)
        }
        assert.deepEqual(native.events, script.events, 'step ' + step)
        native.events.length = script.events.length = 0
    }
    native.fx.dispose()
    script.fx.dispose()
})
