import assert from 'node:assert/strict'
import test from 'node:test'
import { reactive, watchEffect } from 'vue'
import { frameClock } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { batchValues } = await import(mioSource('shared/mio/motion/scene/value-batch.ts'))
const linear = { duration: 400, ease: 'linear' }
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b)

test('组件内部合并输入时每个场景只交付一次，事件重入及其他实例的公开 set 仍立即生效', () => {
    const fx = createMotionEngine(), other = createMotionEngine()
    const x = fx.value(0), y = fx.value(0), z = other.value(0)
    const a = node(), b = node(), c = node(), events = []
    fx.scene(s => {
        s.bind(a, { x, y })
        s.on(x.add(y).gt(2), 'enter', () => {
            events.push([a.x, a.y])
            y.set(5)
            events.push([a.x, a.y])
        })
    })
    fx.scene(s => s.bind(b, { x }))
    other.scene(s => s.bind(c, { x: z }))
    batchValues(fx, () => {
        x.set(1)
        batchValues(fx, () => { x.set(2); y.set(2) })
        z.set(3)
        assert.deepEqual([x.value, y.value, a.x, c.x], [2, 2, 0, 3])
    })
    assert.deepEqual(events, [[2, 2], [2, 5]])
    assert.deepEqual([a.writes.length, b.writes.length], [3, 2])
    assert.throws(() => batchValues(fx, () => { x.set(4); y.set(NaN) }), /有限数/)
    assert.equal(a.x, 4)
    x.set(6)
    assert.equal(a.x, 6)
    y.set(8)
    assert.equal(a.y, 8)
    batchValues(fx, () => { x.set(9); fx.dispose() })
    assert.equal(a.x, 6)
    other.dispose()
})

function node() {
    const styles = {}, writes = []
    return {
        isConnected: true, styles, writes,
        style: { setProperty(key, value) { styles[key] = value; writes.push([key, value]) } },
        get x() { return parseFloat(styles.transform.split('(')[1]) },
        get y() { return parseFloat(styles.transform.split(',')[1]) },
        get opacity() { return Number(styles.opacity) }
    }
}

function setup(options = {}, backend) {
    const time = frameClock()
    return { ...time, fx: createMotionEngine(options, backend, time.clock) }
}

test('颜色表达式复用同一进度，按 RGBA 四通道四舍五入，过冲与重色不触发重复写入', () => {
    const { fx } = setup()
    const p = fx.value(-.25), label = node(), marker = node()
    const group = fx.scene(s => {
        const tint = s.mixColor('#f008', '#00ff00FF', p)
        s.bind(label, { color: tint, backgroundColor: '#123' })
        s.bind(marker, { backgroundColor: tint, x: p.mul(80) })
    })
    assert.deepEqual(label.styles, { color: 'rgba(255,0,0,' + 136 / 255 + ')', 'background-color': 'rgba(17,34,51,1)' })
    p.set(0)
    assert.equal(label.writes.length, 2)
    p.set(.5)
    assert.equal(label.styles.color, 'rgba(128,128,0,' + 196 / 255 + ')')
    assert.equal(marker.styles['background-color'], label.styles.color)
    assert.equal(marker.x, 40)
    p.set(1)
    p.set(1.4)
    assert.equal(marker.x, 112)
    assert.equal(label.styles.color, 'rgba(0,255,0,1)')
    assert.equal(label.writes.length, 4)
    group.dispose()
    fx.dispose()
})

test('文字色和背景色可单独接管，动作覆盖同一颜色须在写入前失败', () => {
    const { fx, advance } = setup()
    const p = fx.value(0), label = node()
    const text = fx.scene(s => s.bind(label, { color: s.mixColor('#000000', '#fff', p.sub(1).abs()) }))
    const bg = fx.scene(s => s.bind(label, { backgroundColor: '#f00' }))
    p.set(.5)
    assert.equal(label.styles.color, 'rgba(128,128,128,1)')
    assert.throws(() => fx.scene(s => {
        s.bind(label, { color: s.mixColor('#fff', '#f00', p) })
        s.onEnter(p.gt(.5), { target: label, keyframes: [{ color: '#000' }, { color: '#fff' }] })
    }), /覆盖/)
    assert.ok(text.active && bg.active)
    fx.to(label, { color: '#000', ...linear })
    assert.ok(!text.active && bg.active)
    advance(200)
    assert.equal(label.styles.color, 'rgba(64,64,64,1)')
    assert.equal(label.styles['background-color'], 'rgba(255,0,0,1)')
    fx.dispose()
})

// 浏览和惯性直接改变滚动位置，不能计为 Motion 的写入。
function scroller() {
    const offset = [12, 34], changes = []
    return Object.defineProperties(Object.assign(node(), { offset, changes }), {
        scrollLeft: { get: () => offset[0], set(v) { offset[0] = v; changes.push(['left', v]) } },
        scrollTop: { get: () => offset[1], set(v) { offset[1] = v; changes.push(['top', v]) } }
    })
}

test('滚动绑定与指示条共用逻辑像素，位置改变才写属性，手动浏览后可从实际位置接续', () => {
    const { fx, advance, frames } = setup({ driver: 'script' })
    const box = scroller(), marker = node(), left = fx.value(12), fade = fx.value(1)
    const group = fx.scene(s => {
        s.bind(box, { scrollLeft: left, opacity: fade })
        s.bind(marker, { x: left.add(15) })
    })
    left.to(213, linear)
    advance(200)
    assert.deepEqual(box.offset, [112.5, 34])
    assert.equal(marker.x, 127.5)
    left.stop()
    const writes = box.changes.length
    for (const x of [160, 199, 222]) {
        box.offset[0] = x
        fade.set(x / 300)
        assert.equal(box.scrollLeft, x)
    }
    assert.equal(box.changes.length, writes)
    left.set(box.scrollLeft)
    left.to(10, linear)
    advance(200)
    assert.equal(box.scrollLeft, 116)
    advance(200)
    assert.equal(box.scrollLeft, 10)
    assert.ok(box.writes.every(([key]) => key === 'opacity'))
    assert.equal(frames.size, 0)
    group.dispose()
    left.set(22)
    assert.equal(box.scrollLeft, 10)
})

test('两条滚动轴独立交接，重复、无效绑定不抢占，负值钳制到起点', () => {
    const { fx } = setup()
    const box = scroller(), x = fx.value(5), y = fx.value(50)
    const horizontal = fx.scene(s => s.bind(box, { scrollLeft: x }))
    const vertical = fx.scene(s => s.bind(box, { scrollTop: y.mul(2) }))
    assert.throws(() => fx.scene(s => {
        s.bind(box, { scrollTop: 0 })
        s.bind(box, { scrollTop: 10 })
    }), /重复/)
    assert.throws(() => fx.scene(s => s.bind(node(), { scrollTop: y })), /scrollTop/)
    assert.throws(() => fx.scene(s => s.bind(Object.assign(scroller(), { tagName: 'VIEW' }), { scrollLeft: x })), /scrollLeft/)
    assert.throws(() => fx.scene(s => s.bind(box, { scrollLeft: Infinity })), /有限数/)
    assert.throws(() => fx.set(box, { scrollLeft: 9 }), /不支持/)
    x.set(-1)
    y.set(44.25)
    assert.deepEqual(box.offset, [0, 88.5])
    const other = fx.scene(s => s.bind(box, { scrollTop: 16 }))
    assert.equal(horizontal.active, true)
    assert.equal(vertical.active, false)
    y.set(2)
    assert.deepEqual(box.offset, [0, 16])
    const whole = fx.scene(s => s.bind(box, { scrollLeft: 72, scrollTop: -4 }))
    assert.equal(horizontal.active || other.active, false)
    assert.deepEqual(box.offset, [72, 0])
    assert.deepEqual(box.writes, [])
    whole.dispose()
})

test('滚动绑定遇旧插件整组退回脚本，Web 禁止将滚动当成变换发送给浏览器', () => {
    for (const path of ['ios', 'android', 'harmony', 'web']) {
        let attempts = 0
        const { fx, advance } = setup({}, { path, attachScene(nodes, plan) {
            attempts++
            assert.equal(plan.layers[0].bindings[0].key, 'scrollTop')
            return '旧插件'
        } })
        const box = scroller(), p = fx.value(0)
        const scene = fx.scene(s => s.bind(box, { scrollTop: p.mul(100), x: p.mul(20) }))
        assert.equal(attempts, path === 'web' ? 0 : 1)
        assert.equal(scene.path, 'script')
        assert.match(scene.reason, path === 'web' ? /滚动/ : /旧插件/)
        p.to(1, linear)
        advance(200)
        assert.deepEqual([box.scrollTop, box.x], [50, 10])
        fx.dispose()
    }
})

test('onStep 同档继续移动，跨多档只回传最终值，回调读到本帧且允许销毁', () => {
    const { fx } = setup({ driver: 'script' })
    const p = fx.value(1.25), target = node(), log = []
    const scene = fx.scene(s => {
        s.bind(target, { x: p })
        s.onStep(p, value => {
            log.push([value, target.x])
            if (value === 8) scene.dispose()
        })
        s.on(p.gte(5), 'enter', () => log.push('late'))
    })
    p.set(1.49)
    assert.equal(target.x, 1.49)
    assert.deepEqual(log, [])
    for (const v of [1.5, 2.25, -1.5, -1.51, 8.1, 20]) p.set(v)
    assert.deepEqual(log, [[2, 1.5], [-1, -1.5], [-2, -1.51], [8, 8.1]])
    assert.throws(() => fx.scene(s => s.onStep(p, null)), /跨档回调/)
})

test('MotionValue 一个进度驱动面板和遮罩，初始、半程、终点各合成一次', async () => {
    const { fx, frames, advance } = setup({ driver: 'script' })
    const panel = node(), mask = node(), progress = fx.value(0)
    const scene = fx.scene(s => {
        s.bind(panel, { y: progress.map([0, 1], [24, 0]), scale: progress.map([0, 1], [.9, 1]) })
        s.bind(mask, { opacity: progress.mul(.5) })
    })
    assert.equal(frames.size, 0)
    assert.equal(scene.path, 'script')
    assert.equal((await progress.snapshot()).phase, 'idle')
    const job = progress.to(1, linear)
    for (const [t, value, y, scale, opacity] of [[0, 0, 24, .9, 0], [200, .5, 12, .95, .25], [400, 1, 0, 1, .5]]) {
        if (t) advance(200)
        assert.equal(progress.value, value)
        assert.equal(panel.styles.transform, 'translate(0px, ' + y + 'px) rotate(0deg) scale(' + scale + ', ' + scale + ')')
        assert.equal(mask.opacity, opacity)
        const snap = await progress.snapshot()
        assert.equal(snap.timestamp, t)
        assert.equal(snap.source, 'trajectory')
        assert.equal(snap.value, value)
        assert.equal(snap.remaining, 400 - t)
        close(snap.velocity, t === 400 ? 0 : 2.5)
        assert.deepEqual((await scene.snapshot()).get(progress), snap)
    }
    assert.deepEqual([panel.writes.length, mask.writes.length], [3, 3])
    assert.equal(job.state, 'finished')
    assert.equal(frames.size, 0)
    scene.dispose()
})

test('MotionValue 半程同向或反向改目标，旧句柄和迟到的帧不再生效', async () => {
    for (const end of [.9, 0]) {
        const { fx, advance, frames } = setup()
        const progress = fx.value(0), panel = node(), log = []
        fx.scene(s => s.bind(panel, { x: progress.mul(100) }))
        const first = progress.to(1, { ...linear, onCancel: () => log.push('cancel'), onComplete: () => log.push('old') })
        const stale = [...frames][0]
        advance(200)
        const before = await progress.snapshot()
        assert.deepEqual([before.value, before.target, before.remaining], [.5, 1, 200])
        close(before.velocity, 2.5)
        const next = progress.to(end, { ...linear, onComplete: () => log.push('done') })
        const after = await progress.snapshot()
        assert.deepEqual([after.value, after.target, after.remaining], [.5, end, 400])
        close(after.velocity, (end - .5) / .4)
        assert.equal(first.state, 'cancelled')
        first.finish()
        first.seek(400)
        stale(9999)
        assert.equal(next.state, 'running')
        assert.equal(panel.x, 50)
        advance(200)
        close(panel.x, 50 * (.5 + end))
        advance(200)
        assert.equal(panel.x, end * 100)
        assert.deepEqual(log, ['cancel', 'done'])
        assert.equal(frames.size, 0)
    }
})

test('MotionValue 取消停在当前位置，复位与立即结束只更新当前轮，卸载回收所有订阅', () => {
    const { fx, advance, frames } = setup()
    const progress = fx.value(0), panel = node(), log = []
    const scene = fx.scene(s => s.bind(panel, { x: progress }))
    const options = { ...linear, onCancel: () => log.push('cancel'), onComplete: () => log.push('done') }
    const job = progress.to(100, options)
    advance(100)
    job.cancel()
    advance(400)
    assert.deepEqual([panel.x, progress.value, frames.size], [25, 25, 0])
    const next = progress.to(100, options)
    next.finish()
    next.finish()
    assert.equal(panel.x, 100)
    progress.set(0)
    assert.equal(panel.x, 0)
    progress.to(80, options)
    advance(100)
    progress.stop()
    assert.equal(panel.x, 20)
    scene.dispose()
    scene.dispose()
    progress.set(0)
    const last = progress.to(200, options)
    advance(100)
    fx.dispose()
    advance(400)
    assert.equal(last.state, 'cancelled')
    assert.equal(panel.x, 20)
    assert.deepEqual(log, ['cancel', 'done', 'cancel', 'cancel'])
    assert.equal(frames.size, 0)
})

test('联动 共享派生值、分段反向映射、比较及阈值事件都按写完的整组节点取样', () => {
    const { fx, frames } = setup()
    const x = fx.value(0), y = fx.value(4), panel = node(), hint = node(), log = []
    const range = [-3, 0, 3], output = [10, 4, 1]
    const depth = x.map(range, output)
    const hit = x.abs().gte(3).and(y.lt(5)).or(y.gt(6))
    fx.scene(s => {
        s.bind(panel, { x: depth, y: x.hypot(y) })
        s.bind(panel, { rotate: x.add(y).sub(1).mul(2).div(2).clamp(-5, 5) })
        s.bind(hint, { x: depth, opacity: s.when(hit, 2, -1) })
        s.on(hit, 'enter', () => log.push([panel.x, panel.y, hint.x, hint.opacity]))
        s.on(hit, 'leave', () => log.push('leave'))
    })
    range[1] = 1
    output[1] = 42
    x.set(-1.5)
    assert.equal(panel.x, 7)
    x.set(-3)
    x.set(-4)
    x.set(0)
    x.set(1.5)
    assert.equal(panel.x, 2.5)
    x.set(3)
    assert.equal(panel.styles.transform, 'translate(1px, 5px) rotate(5deg) scale(1, 1)')
    assert.deepEqual(log, [[10, 5, 10, 1], 'leave', [1, 5, 1, 1]])
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('联动 多个运动值同一帧只写一次，沿途不产生虚假阈值事件', async () => {
    const { fx, advance, frames } = setup()
    const x = fx.value(0), y = fx.value(100), panel = node(), log = []
    const scene = fx.scene(s => {
        s.bind(panel, { x, y })
        s.on(x.add(y).gt(100), 'enter', () => log.push('bad'))
    })
    x.to(100, linear)
    y.to(0, linear)
    assert.equal(frames.size, 1)
    advance(160)
    const frame = await scene.snapshot()
    assert.equal(frame.get(x).timestamp, frame.get(y).timestamp)
    assert.deepEqual([panel.x, panel.y, panel.writes.length], [40, 60, 2])
    advance(240)
    assert.deepEqual([panel.x, panel.y, panel.writes.length], [100, 0, 3])
    assert.deepEqual(log, [])
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('MotionValue 等待、暂停、跳转、反播和瞬时任务共享位置与目标', async () => {
    const { fx, advance, frames } = setup()
    const x = fx.value(10), panel = node(), done = []
    fx.scene(s => s.bind(panel, { x }))
    const job = x.to(90, { ...linear, delay: 100, onComplete: () => done.push(panel.x) })
    assert.equal(job.duration, 500)
    advance(70)
    const waiting = await x.snapshot()
    assert.deepEqual([waiting.value, waiting.phase, waiting.velocity, waiting.remaining], [10, 'delayed', 0, 430])
    assert.equal(panel.writes.length, 1)
    advance(130)
    job.pause()
    advance(500)
    assert.equal(frames.size, 0)
    assert.deepEqual([job.time, x.value, x.target, x.velocity], [200, 30, 90, 0])
    job.seek(300)
    job.reverse()
    const paused = await x.snapshot()
    assert.deepEqual([paused.value, paused.target, paused.phase, paused.remaining], [50, 10, 'paused', 300])
    job.resume()
    assert.equal(x.velocity, -200)
    advance(150)
    assert.deepEqual([panel.x, job.time], [20, 150])
    advance(150)
    assert.deepEqual([panel.x, x.target, job.state, frames.size], [10, null, 'finished', 0])
    const instant = x.to(50, { duration: 0, onComplete: () => done.push(panel.x) })
    assert.equal(instant.path, 'instant')
    assert.equal(instant.state, 'finished')
    assert.deepEqual(done, [10, 50])
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('MotionValue 快照在两帧之间按时钟求值，快照和改目标不依赖上一帧间隔', async () => {
    let now = 0
    const clock = { now: () => now, subscribe: () => () => {} }
    const fx = createMotionEngine({}, undefined, clock)
    const panel = node(), x = fx.value(10), y = fx.value(0)
    const scene = fx.scene(s => s.bind(panel, { x, y }))
    x.to(90, linear)
    const first = y.to(40, linear)
    now = 125
    const frame = await scene.snapshot()
    assert.deepEqual([frame.get(x).value, frame.get(y).value, frame.get(y).velocity], [35, 12.5, 100])
    assert.equal(panel.writes.length, 1)
    y.to(0, linear)
    assert.equal(first.state, 'cancelled')
    assert.equal(panel.y, 12.5)
    now = 225
    y.stop()
    assert.equal(panel.y, 9.375)
    x.stop()
    assert.equal(panel.x, 55)
    fx.dispose()
})

test('MotionValue 非线性速度来自曲线，弹簧复用原有时间线的曲线和终点', async () => {
    const { fx, advance, frames } = setup()
    const x = fx.value(0), panel = node()
    fx.scene(s => s.bind(panel, { x }))
    x.to(100, { duration: 400, ease: 'outCubic' })
    advance(200)
    const snap = await x.snapshot()
    close(snap.value, 87.5)
    assert.ok(Math.abs(snap.velocity - 187.5) < .01)
    const ease = { stiffness: 260, damping: 12, velocity: 1 }
    const ref = fx.effect(snap.value, () => {})
    fx.to(ref, { value: -10, duration: 500, ease })
    const job = x.spring(-10, { duration: 500, ...ease })
    for (const step of [1, 35, 82, 71, 167, 100, 44]) {
        advance(step)
        close(x.value, ref.value)
        assert.equal(panel.x, x.value)
        assert.ok(Number.isFinite(x.velocity))
    }
    assert.deepEqual([job.state, x.value, x.velocity, frames.size], ['finished', -10, 0, 0])
    fx.dispose()
})

test('MotionValue 非法输入、时间和曲线在接管前拒绝，旧任务继续运行', () => {
    const { fx, advance } = setup()
    const x = fx.value(0)
    const old = x.to(100, linear)
    advance(50)
    for (const bad of [NaN, Infinity, -Infinity]) {
        for (const run of [
            () => fx.value(bad), () => x.set(bad), () => x.to(bad), () => x.mul(bad),
            () => x.map([0, 1], [bad, 2]), () => x.clamp(bad, 10), () => old.seek(bad)
        ]) assert.throws(run, /有限/)
    }
    assert.throws(() => x.to(90, { duration: -1 }), /毫秒/)
    assert.throws(() => x.to(90, { delay: -1 }), /毫秒/)
    assert.throws(() => x.to(90, { ease: 'wrong' }), /缓动/)
    assert.throws(() => x.spring(90, { stiffness: 0, damping: 1 }), /弹簧/)
    assert.equal(old.state, 'running')
    advance(350)
    assert.equal(x.value, 100)
})

test('联动 声明预检拒绝缺失节点、重复轴、非法表达式及跨实例输入，旧场景保持原状', () => {
    const { fx } = setup()
    const x = fx.value(1), a = node(), b = node()
    const old = fx.scene(s => s.bind(a, { x }))
    const other = setup().fx.value(1)
    const fake = {}
    fake.input = fake
    for (const [bad, message] of [
        [s => s.bind(null, { x }), /节点/],
        [s => s.bind({ style: { setProperty: 1 } }, { x }), /节点/],
        [s => s.bind({ style: b.style, isConnected: false }, { x }), /节点/],
        [s => s.bind(a, { x }), /重复/],
        [s => s.bind(b, { scale: x, scaleX: 1 }), /重复/],
        [s => s.bind(b, { color: x }), /不支持/],
        [s => s.bind(b, { color: { kind: 'motion-color' } }), /不支持/],
        [s => s.bind(b, { backgroundColor: 'red' }), /十六进制/],
        [s => s.bind(b, { color: s.mixColor('#00', '#fff', x) }), /十六进制/],
        [s => s.bind(b, { color: s.mixColor('#000', 'var(--text)', x) }), /十六进制/],
        [s => s.bind(b, { color: s.mixColor('#000', '#fff', Infinity) }), /有限/],
        [s => s.bind(b, { color: s.mixColor('#000', '#fff', other) }), /同一/],
        [s => s.bind(b, { opacity: s.mixColor('#000', '#fff', x) }), /表达式/],
        [s => { s.bind(b, { color: '#000' }); s.bind(b, { color: '#fff' }) }, /重复/],
        [s => s.bind(b, { y: NaN }), /有限/],
        [s => s.bind(b, { x: x.map([0], [1]) }), /两点/],
        [s => s.bind(b, { x: x.map([0, 2, 1], [2, 1, 0]) }), /递增/],
        [s => s.bind(b, { x: x.map([0, 1], [0, 1, 2]) }), /等长/],
        [s => s.bind(b, { x: x.clamp(4, 2) }), /下限/],
        [s => s.bind(b, { x: x.div(x.sub(1)) }), /除数/],
        [s => s.bind(b, { x: x.add(other) }), /同一/],
        [s => s.bind(b, { x: fake }), /表达式/],
        [s => s.bind(b, { x: x.gt(0) }), /表达式/],
        [s => s.on(x, 'enter', () => {}), /条件/],
        [s => s.on(x.gt(0), 'frame', () => {}), /事件/]
    ]) {
        assert.throws(() => fx.scene(s => { s.bind(a, { x: 999 }); bad(s) }), message)
        assert.equal(old.active, true)
        assert.equal(a.writes.length, 1)
        assert.equal(b.writes.length, 0)
    }
    x.set(2)
    assert.equal(a.x, 2)
    fx.dispose()
})

test('联动 运行时除零或溢出整组停止且不提交半帧，受保护的分支和其他场景可继续', () => {
    for (const overflow of [false, true]) {
        const { fx } = setup()
        const x = fx.value(1), a = node(), b = node(), c = node(), errors = []
        const expr = overflow ? x.mul(Number.MAX_VALUE) : x.div(x)
        const group = fx.scene(s => {
            s.bind(a, { x })
            s.bind(b, { x: expr })
        }, { onError: reason => errors.push(reason) })
        const good = fx.scene(s => s.bind(c, { x: s.when(x.eq(0), -1, x.add(1).div(x)) }))
        x.set(overflow ? 2 : 0)
        assert.equal(group.active, false)
        assert.equal(good.active, true)
        assert.match(group.reason, overflow ? /有限/ : /除数/)
        assert.equal(c.x, overflow ? 1.5 : -1)
        x.set(3)
        assert.deepEqual([a.writes.length, b.writes.length], [1, 1])
        assert.deepEqual(errors, [group.reason])
        assert.equal(c.x, 4 / 3)
        fx.dispose()
    }
})

test('联动 同一运动值可跨场景，替换一个变换撤销该场景整组并保留独立透明度', () => {
    const { fx, advance, frames } = setup()
    const x = fx.value(0), a = node(), b = node()
    const older = fx.to(a, { x: 5, ...linear })
    const group = fx.scene(s => { s.bind(a, { x }); s.bind(b, { y: x.mul(2) }) })
    const other = fx.scene(s => s.bind(a, { opacity: x.div(100) }))
    assert.equal(older.state, 'cancelled')
    x.to(100, linear)
    advance(100)
    const player = fx.timeline().to(a, { rotate: 120, ...linear }).play()
    assert.equal(group.active, false)
    group.dispose()
    assert.equal(other.active, true)
    advance(100)
    assert.deepEqual([a.x, b.y, a.opacity], [25, 50, .5])
    assert.equal(player.state, 'running')
    fx.dispose()
    assert.equal(other.active, false)
    assert.equal(frames.size, 0)
})

test('联动 与 bindDrag 使用同一写入权，双向接管都移除旧绑定', () => {
    const { fx } = setup()
    const x = fx.value(1), a = node(), listeners = new Set()
    const area = {
        addEventListener(name) { listeners.add(name); return name },
        removeEventListener(name) { listeners.delete(name) }
    }
    const group = fx.scene(s => s.bind(a, { x }))
    const drag = fx.bindDrag(area, { axis: 'x', range: [0, 10], bindings: [{ target: a, property: 'x', output: [0, 10] }] })
    assert.equal(group.active, false)
    x.set(3)
    assert.equal(a.x, 0)
    assert.equal(listeners.size, 4)
    fx.scene(s => s.bind(a, { y: x }))
    assert.equal(drag.active, false)
    assert.equal(listeners.size, 0)
    assert.equal(a.y, 3)
    fx.dispose()
})

test('联动 初次挂载只建立阈值基线，跨越后可以重新进入，事件里销毁拦截旧回调', () => {
    const { fx } = setup()
    const x = fx.value(1), a = node(), events = []
    const scene = fx.scene(s => {
        const hit = x.gte(1)
        s.bind(a, { x })
        s.on(hit, 'enter', () => { events.push(a.x); scene.dispose() })
        s.on(hit, 'enter', () => events.push('late'))
    })
    x.set(2)
    assert.deepEqual(events, [])
    x.set(0)
    x.set(3)
    x.set(4)
    assert.deepEqual(events, [3])
    assert.equal(a.x, 3)
    fx.dispose()
})

test('联动 节点脱离时整组停止，后续运动与销毁不再写入', () => {
    const { fx, advance } = setup()
    const a = node(), b = node(), x = fx.value(0)
    const scene = fx.scene(s => { s.bind(a, { x }); s.bind(b, { x }) })
    x.to(40, linear)
    advance(100)
    b.isConnected = false
    advance(100)
    assert.equal(scene.active, false)
    assert.match(scene.reason, /卸载/)
    advance(200)
    assert.deepEqual([a.x, b.x], [10, 10])
    fx.dispose()
})

test('联动 自动和强制兼容均走整组脚本，已有平台接口不接收分拆后的任务', () => {
    for (const driver of ['auto', 'script']) {
        const { fx, frames } = setup({ driver }, { path: 'ios', submit: assert.fail })
        const x = fx.value(0), a = node(), reasons = []
        const scene = fx.scene(s => s.bind(a, { x, opacity: x }))
        const job = x.to(1, { ...linear, onFallback: reason => reasons.push(reason) })
        assert.equal(scene.path, 'script')
        assert.equal(job.path, 'script')
        assert.equal(job.reason, scene.reason)
        assert.deepEqual(reasons, driver === 'script' ? [] : [job.reason])
        job.pause()
        fx.dispose()
        assert.equal(job.state, 'cancelled')
        assert.equal(frames.size, 0)
    }
})

test('联动 两帧间挂载、设值和接管都使用同一时刻的所有输入', async () => {
    let now = 0
    const fx = createMotionEngine({}, undefined, { now: () => now, subscribe: () => () => {} })
    const a = node(), x = fx.value(0), y = fx.value(0)
    x.to(100, linear)
    y.to(40, linear)
    now = 80
    const scene = fx.scene(s => s.bind(a, { x, y }))
    assert.deepEqual([a.x, a.y], [20, 8])
    now = 160
    y.to(0, linear)
    assert.deepEqual([a.x, a.y], [40, 16])
    now = 320
    y.set(50)
    assert.deepEqual([a.x, a.y], [80, 50])
    assert.equal((await scene.snapshot()).get(x).value, a.x)
    fx.dispose()
})

test('联动 末帧阈值回调里反向，旧方向不能紧接着结束新方向', () => {
    const { fx, advance, frames } = setup()
    const a = node(), x = fx.value(0), done = []
    fx.scene(s => {
        s.bind(a, { x })
        s.on(x.gte(100), 'enter', () => job.reverse())
    })
    const job = x.to(100, { ...linear, onComplete: () => done.push(x.value) })
    advance(400)
    assert.deepEqual([job.state, a.x, frames.size], ['running', 100, 1])
    advance(100)
    assert.equal(a.x, 75)
    advance(300)
    assert.deepEqual(done, [0])
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('MotionValue 取消回调中的新命令优先于触发取消的旧命令', () => {
    const { fx, advance, frames } = setup()
    const a = node(), x = fx.value(0)
    fx.scene(s => s.bind(a, { x }))
    x.to(50, { ...linear, onCancel() { x.set(7) } })
    x.set(0)
    assert.equal(a.x, 7)
    x.to(90, { ...linear, onCancel() { x.to(33, linear) } })
    advance(80)
    const old = x.to(100, linear)
    assert.equal(old.state, 'cancelled')
    advance(400)
    assert.equal(a.x, 33)
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('联动 在末帧事件里重新赋值，旧任务不再报告完成', () => {
    const { fx, advance, frames } = setup()
    const a = node(), x = fx.value(0), calls = []
    fx.scene(s => {
        s.bind(a, { x })
        s.on(x.gte(1), 'enter', () => x.set(.25))
    })
    const job = x.to(1, { ...linear, onCancel: () => calls.push('cancel'), onComplete: () => calls.push('bad') })
    advance(400)
    assert.equal(job.state, 'cancelled')
    assert.deepEqual(calls, ['cancel'])
    assert.equal(a.x, .25)
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('MotionValue 启动时钟失败后清理在途任务，可再次播放', () => {
    const { clock, frames, advance } = frameClock()
    let failed = false
    const fx = createMotionEngine({}, undefined, { ...clock, subscribe(tick) {
        if (!failed) { failed = true; throw new Error('时钟不可用') }
        return clock.subscribe(tick)
    } })
    const a = node(), x = fx.value(0), errors = []
    fx.scene(s => s.bind(a, { x }))
    const job = x.to(1, { ...linear, onError: reason => errors.push(reason) })
    assert.equal(job.state, 'failed')
    assert.match(job.reason, /时钟不可用/)
    assert.deepEqual(errors, [job.reason])
    assert.equal(x.target, null)
    x.to(2, linear)
    advance(400)
    assert.equal(a.x, 2)
    assert.equal(frames.size, 0)
    fx.dispose()
})

test('联动 放在 Vue 响应式容器内仍识别同一输入和表达式，业务无逐帧通知', async () => {
    const { fx, advance, frames } = setup()
    const x = fx.value(0), panel = node(), events = []
    const state = reactive({ x, distance: x.abs(), armed: x.lte(-50) })
    const observed = []
    const stop = watchEffect(() => observed.push(state.x.value), { flush: 'sync' })
    const scene = fx.scene(s => {
        s.bind(panel, { x: state.x, y: state.distance })
        s.on(state.armed, 'enter', () => events.push(panel.x))
    })
    const job = state.x.to(-100, linear)
    for (let i = 0; i < 4; i++) advance(100)
    assert.equal(job.state, 'finished')
    assert.deepEqual([panel.x, panel.y], [-100, 100])
    assert.equal((await scene.snapshot()).get(x).value, -100)
    assert.deepEqual(events, [-50])
    assert.deepEqual(observed, [0])
    assert.equal(frames.size, 0)
    stop()
    fx.dispose()
})

test('联动 两帧间挂载后回到上一帧的数值，节点仍要复位', () => {
    let now = 0
    const fx = createMotionEngine({}, undefined, { now: () => now, subscribe: () => () => {} })
    const x = fx.value(0), panel = node()
    const job = x.to(100, linear)
    now = 100
    fx.scene(s => s.bind(panel, { x }))
    assert.equal(panel.x, 25)
    x.set(0)
    assert.equal(panel.x, 0)
    assert.equal(job.state, 'cancelled')
    fx.dispose()
})

test('联动 场景的首次写入失败会释放占用，同节点可立即重试', () => {
    const { fx } = setup()
    const a = node(), b = node(), x = fx.value(0), log = []
    const set = b.style.setProperty
    b.style.setProperty = () => { throw new Error('写入失败') }
    assert.throws(() => fx.scene(s => { s.bind(a, { x }); s.bind(b, { y: x }) }), /写入失败/)
    b.style.setProperty = set
    const next = fx.scene(s => {
        s.bind(a, { x })
        s.bind(b, { x })
    }, { onError: reason => log.push(reason) })
    x.set(3)
    assert.deepEqual([a.x, b.x], [3, 3])
    a.style.setProperty = () => { throw new Error('写入中断') }
    x.set(6)
    assert.equal(next.active, false)
    assert.match(next.reason, /写入中断/)
    assert.deepEqual(log, [next.reason])
    assert.equal(b.x, 3)
    fx.dispose()
})

test('联动 每个共享表达式每次采样只计算一次，静止段不重复写样式', t => {
    const { fx, advance } = setup()
    const x = fx.value(-3), y = fx.value(4), a = node(), b = node()
    const distance = x.hypot(y)
    const reads = t.mock.method(Math, 'hypot')
    fx.scene(s => {
        s.bind(a, { x: distance, scale: distance.div(10), height: x, borderRadius: x })
        s.bind(b, { width: distance, opacity: s.when(distance.gt(4), 1, 0) })
    })
    assert.equal(reads.mock.callCount(), 1)
    assert.equal(a.styles.height, '0px')
    assert.equal(a.styles['border-radius'], '0px')
    assert.equal(b.styles.width, '5px')
    const writes = a.writes.length + b.writes.length
    x.to(3, { ...linear, delay: 100 })
    advance(50)
    advance(50)
    assert.equal(a.writes.length + b.writes.length, writes)
    assert.equal(reads.mock.callCount(), 1)
    advance(200)
    assert.deepEqual([a.x, b.opacity, reads.mock.callCount()], [4, 0, 2])
    advance(200)
    assert.deepEqual([a.styles.height, a.styles['border-radius'], reads.mock.callCount()], ['3px', '3px', 3])
    fx.dispose()
})

test('联动 变换写入失败后，下一条时间线沿用最后一次成功提交的位置', () => {
    const { fx } = setup()
    const a = node(), x = fx.value(10)
    const scene = fx.scene(s => s.bind(a, { x }))
    const write = a.style.setProperty
    a.style.setProperty = () => { throw new Error('拒绝变换') }
    x.set(20)
    assert.equal(scene.active, false)
    a.style.setProperty = write
    fx.to(a, { x: 50, ...linear })
    assert.equal(a.x, 10)
    fx.dispose()
})

test('MotionValue 实例销毁时取消回调无法再启动旧任务，之后可以复用', () => {
    const { fx, frames, advance } = setup()
    const a = node(), x = fx.value(0)
    let late
    const scene = fx.scene(s => s.bind(a, { x }))
    x.to(100, { ...linear, onCancel() { late = x.to(20, linear) } })
    advance(100)
    fx.dispose()
    assert.equal(scene.active, false)
    assert.equal(late.state, 'cancelled')
    assert.equal(frames.size, 0)
    advance(1000)
    assert.equal(x.value, 25)
    const next = fx.scene(s => s.bind(a, { x }))
    x.to(80, linear)
    advance(400)
    assert.equal(a.x, 80)
    assert.equal(next.active, true)
    fx.dispose()
    assert.equal(frames.size, 0)
})

test('MotionValue 弹簧可显式接续同向或反向初速，轨迹速度使用实际单位', async () => {
    for (const target of [.9, 0]) {
        const { fx, advance, frames } = setup()
        const x = fx.value(0)
        x.to(1, linear)
        advance(200)
        const before = await x.snapshot()
        const spring = x.spring(target, {
            duration: 420, stiffness: 260, damping: 22,
            velocity: before.velocity / (target - before.value)
        })
        const after = await x.snapshot()
        close(after.velocity, before.velocity)
        assert.equal(after.value, before.value)
        advance(1)
        assert.ok(x.value > before.value)
        advance(19)
        assert.equal(Math.sign(x.velocity), target === 0 ? -1 : 1)
        advance(400)
        assert.deepEqual([x.value, x.velocity, spring.state, frames.size], [target, 0, 'finished', 0])
    }
})

// 用原时间线的数值效果作对照。固定输入序列，失败时用轮次和步数重放。
test('MotionValue 与原数值轨道在 48,000 步混合播放指令下保持一致', () => {
    const curves = ['linear', 'ease', 'ease-in', 'outCubic', [.2, .8, .9, .4], { stiffness: 200, damping: 21, velocity: 1 }]
    const controls = ['pause', 'reverse', 'resume', 'cancel', 'finish']
    let seed = 124678
    function pick(limit) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return Math.floor(seed / 2 ** 32 * limit)
    }
    for (let round = 0; round < 600; round++) {
        const { fx, advance, frames } = setup({ driver: 'script' })
        const panel = node(), x = fx.value(-25), effect = fx.effect(-25, () => {})
        fx.scene(s => s.bind(panel, { x }))
        let job, reference
        for (let step = 0; step < 80; step++) {
            const op = pick(15)
            if (step === 0 || op < 2) {
                const timing = { duration: pick(250), delay: pick(80), ease: curves[pick(curves.length)] }
                const target = pick(160) - 80
                job = x.to(target, timing)
                reference = fx.to(effect, { value: target, ...timing })
            } else if (op === 2) {
                const time = pick(350)
                job.seek(time)
                reference.seek(time)
            } else if (op < 3 + controls.length) {
                const action = controls[op - 3]
                job[action]()
                reference[action]()
            } else {
                advance(pick(55))
            }
            const where = 'round ' + round + ', step ' + step
            assert.equal(job.state, reference.state, where)
            assert.equal(job.time, reference.time, where)
            assert.equal(x.value, effect.value, where)
            assert.equal(panel.x, effect.value, where)
        }
        fx.dispose()
        assert.equal(frames.size, 0)
    }
})
