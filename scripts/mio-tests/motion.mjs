import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const source = name => mioSource('shared/mio/motion/' + name + '.ts', new Set(['APP']))
const { createMotionEngine } = await import(source('core/engine'))
const { createMotion, motion, setMotionFrameRate } = await import(source('index'))
const { createFrameRateSetter } = await import(source('core/frame-rate'))
const { createBridge } = await import(source('platform/native/bridge'))
const { curveFor } = await import(source('core/easing'))
const { clock: sharedClock } = await import(source('core/clock'))

test('Motion 时钟取消后迟到的定时器不能采样新订阅或额外申请下一帧', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const schedule = t.mock.method(globalThis, 'setTimeout')
    const tick = t.mock.fn()
    const cancel = sharedClock.subscribe(tick)
    const stale = schedule.mock.calls[0].arguments[0]
    cancel()
    const stop = sharedClock.subscribe(tick)
    t.after(stop)
    stale()
    assert.equal(tick.mock.callCount(), 0)
    assert.equal(schedule.mock.callCount(), 2)
    t.mock.timers.tick(16)
    assert.equal(tick.mock.callCount(), 1)
    assert.equal(schedule.mock.callCount(), 3)
    stop()
    t.mock.timers.tick(100)
    assert.equal(tick.mock.callCount(), 1)
})

test('Motion 时钟清除故障订阅，同一函数重新订阅时旧取消函数失效', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let faulty = 0, ticks = 0, stop
    const broken = sharedClock.subscribe(() => { faulty++; throw new Error('单帧错误') })
    function healthy() {
        if (++ticks === 1) {
            first()
            stop = sharedClock.subscribe(healthy)
        } else stop()
    }
    const first = sharedClock.subscribe(healthy)
    t.after(() => { broken(); first(); stop?.() })
    assert.throws(() => t.mock.timers.tick(16), /单帧错误/)
    assert.deepEqual([faulty, ticks], [1, 1])
    first()
    t.mock.timers.tick(16)
    t.mock.timers.tick(32)
    assert.deepEqual([faulty, ticks], [1, 2])
})

test('MotionValue 同帧完成事件抛错时其余事件照常结算，未结束的输入继续推进', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let now = 0
    t.mock.method(sharedClock, 'now', () => now)
    const fx = createMotion({ driver: 'script' })
    t.after(() => fx.dispose())
    const logs = []
    fx.value(0).to(1, { duration: 16, onComplete() { throw Error('回调失效') } })
    fx.value(0).to(1, { duration: 16, onComplete() { logs.push('b') } })
    const c = fx.value(0).to(1, { duration: 32, onComplete() { logs.push('c') } })
    now = 16
    assert.throws(() => t.mock.timers.tick(16), /回调失效/)
    assert.deepEqual(logs, ['b'])
    now = 32
    t.mock.timers.tick(16)
    assert.deepEqual(logs, ['b', 'c'])
    assert.equal(c.state, 'finished')
})

test('Motion 拖动松手后节点写入失效只报错一次，同帧其他实例照常推进', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let stamp = 0, faults = 0, completed = 0
    t.mock.method(sharedClock, 'now', () => stamp)
    const fx = createMotion({ driver: 'script' }), other = createMotion({ driver: 'script' })
    t.after(() => { fx.dispose(); other.dispose() })
    const area = target(), thumb = target(), sibling = target()
    const drag = fx.bindDrag(area, {
        axis: 'x', range: [0, 100], step: 20, bindings: [{ target: thumb, property: 'x', output: [0, 100] }],
        onComplete() { completed++ }
    })
    area.touch('start')
    stamp = 16
    area.touch('move', 34)
    area.touch('end', 34)
    thumb.style.setProperty = () => { faults++; throw Error('目标失效') }
    const job = other.fromTo(sibling, { opacity: 0 }, { opacity: 1, duration: 100, ease: 'linear' })
    stamp += 16
    assert.throws(() => t.mock.timers.tick(16), /目标失效/)
    assert.deepEqual([drag.active, area.listeners.size, sibling.opacity], [false, 0, .16])
    assert.match(drag.reason, /目标失效/)
    stamp += 2000
    t.mock.timers.tick(2000)
    assert.deepEqual([faults, completed, job.state, sibling.opacity], [1, 0, 'finished', 1])
})

function target() {
    const listeners = new Map(), styles = {}, writes = []
    return {
        writes, styles, listeners, isConnected: true,
        style: {
            getPropertyValue: key => styles[key] ?? '',
            setProperty(key, value) {
                styles[key] = value
                writes.push([key, value])
            }
        },
        addEventListener(name, input) {
            const token = { input }
            listeners.set(name, token)
            return token
        },
        removeEventListener(name, token) {
            assert.equal(listeners.get(name), token)
            listeners.delete(name)
        },
        touch(name, x = 0, y = 0, identifier = 1) {
            const point = { clientX: x, clientY: y, identifier }
            const touches = name === 'end' || name === 'cancel' ? [] : [point]
            let consumed = false
            listeners.get('touch' + name)?.input({ touches, changedTouches: [point], preventDefault() { consumed = true } })
            return consumed
        },
        get x() { return parseFloat(styles.transform.split('(')[1]) },
        get y() { return parseFloat(styles.transform.split(',')[1]) },
        get opacity() { return Number(styles.opacity) }
    }
}

function fakeTime(backend, options = {}) {
    let now = 0
    const pending = new Set()
    const clock = {
        now: () => now,
        subscribe(tick) { pending.add(tick); return () => pending.delete(tick) }
    }
    return {
        api: createMotionEngine(options, backend, clock), pending,
        advance(ms) {
            now += ms
            for (const tick of [...pending]) if (pending.has(tick)) tick(now)
        }
    }
}

function bridge(overrides = {}) {
    const plans = [], stopped = [], hosts = [], changes = []
    let send
    const backend = createBridge({
        prepareMotionNode(id, target) { hosts.push([id, target]); return true },
        playMotion(id, json, end) { plans.push({ id, ...JSON.parse(json), end }); return true },
        stopMotion(id) { stopped.push(id) },
        listenMotionDrags(callback) { send = callback },
        bindMotionDrag(id, area, json) { plans.push({ id, area, ...JSON.parse(json) }); return true },
        setMotionDrag(id, value) { changes.push([id, value]) },
        ...overrides
    })
    return { plans, stopped, hosts, changes, backend, send: (...args) => send(...args) }
}

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5, actual + ' ≠ ' + expected)
const linear = { duration: 100, ease: 'linear' }

test('全局刷新率默认跟随系统，切换时只通知一次，未接入平台无需模拟帧', () => {
    const changes = []
    const setRate = createFrameRateSetter(high => changes.push(high))
    assert.equal(setRate('system'), 'system')
    assert.equal(setRate('maximum'), 'system')
    assert.equal(setRate('maximum'), 'maximum')
    assert.throws(() => setRate('low'), /刷新率/)
    assert.equal(setRate('system'), 'maximum')
    assert.deepEqual(changes, [true, false])
    assert.equal(setMotionFrameRate('maximum'), 'system')
    assert.equal(setMotionFrameRate('system'), 'maximum')
})

test('时间线、手势与单次播放各自传递刷新率，省略时留给全局策略', () => {
    const { backend, plans } = bridge()
    const { api, pending } = fakeTime(backend)
    const a = target()
    const play = api.to(a, { x: 100, frameRate: 'maximum', ...linear })
    api.fromTo(target(), { x: 0 }, { x: 90, ...linear, frameRate: 'system' })
    api.keyframes(target(), [{ x: 1 }, { x: 5 }], { ...linear, frameRate: 'maximum' })
    api.timeline({ frameRate: 'system' }).to(target(), { y: 2, ...linear }).play()
    api.bindDrag(target(), dragConfig(target(), target(), [], { frameRate: 'maximum' }))
    api.to(target(), { x: 1, ...linear })
    assert.deepEqual(plans.map(p => p.preferHighFrameRate), [true, false, true, false, true, undefined])
    assert.equal(pending.size, 0)
    assert.throws(() => api.to(a, { x: 50, frameRate: 'low' }), /刷新率/)
    assert.equal(play.state, 'running')
    api.dispose()
})

test('Motion 独立入口无需插件即可即时写入，实例按作用域清理', () => {
    const api = createMotion()
    const a = target(), b = target()
    const h = motion.set(a, { x: 2, rotate: 90, scale: 2, scaleY: 1, opacity: 5, width: -2 })
    assert.equal(h.state, 'finished')
    assert.equal(h.path, 'instant')
    assert.equal(a.styles.transform, 'translate(2px, 0px) rotate(90deg) scale(2, 1)')
    assert.equal(a.styles.width, '0px')
    assert.equal(a.opacity, 1)
    const one = api.to(a, { x: 4 })
    const two = motion.to(b, { y: 9 })
    assert.equal(one.path, 'script')
    assert.match(one.reason, /没有原生/)
    api.dispose()
    assert.equal(one.state, 'cancelled')
    assert.equal(two.state, 'running')
    two.finish()
    assert.equal(b.y, 9)
})

test('Motion 时间线可重复播放，串行默认沿用终点，重叠的不同轴合并一次 transform', () => {
    const { api, advance } = fakeTime()
    const a = target(), b = target()
    const line = api.timeline()
        .fromTo([a, b], { x: 5 }, { x: 45, ...linear, stagger: 20 })
        .to(a, { y: 30, ...linear }, 0)
        .to(a, { x: 65, ...linear, delay: 10 })
    assert.equal(line.duration, 230)
    assert.equal(a.writes.length, 0)
    const h = line.play()
    advance(50)
    assert.deepEqual([a.x, b.x, a.y], [25, 17, 15])
    assert.equal(a.writes.length, 2)
    advance(75)
    assert.equal(a.x, 45)
    advance(55)
    assert.equal(a.x, 55)
    advance(50)
    assert.equal(h.state, 'finished')
    assert.equal(a.x, 65)
    line.play()
    assert.equal(a.x, 5)
    api.dispose()
})

test('Motion 延迟 set 只在时点切换，暂停跳转与反向保持绝对位置', () => {
    const { api, advance, pending } = fakeTime()
    const a = target()
    const h = api.timeline().to(a, { ...linear, x: 100 }).set(a, { opacity: 0 }, 80).play()
    advance(30)
    h.pause()
    assert.equal(pending.size, 0)
    advance(200)
    assert.equal(h.time, 30)
    h.seek(86)
    assert.deepEqual([a.x, a.opacity], [86, 0])
    h.reverse()
    assert.equal(h.state, 'paused')
    h.resume()
    advance(20)
    assert.deepEqual([a.x, a.opacity], [66, 1])
    advance(66)
    assert.equal(h.time, 0)
    assert.equal(h.state, 'finished')
    assert.equal(pending.size, 0)
})

test('Motion 交错关键帧保留停留段，终态只完成一次', () => {
    const { api, advance } = fakeTime()
    const a = target()
    let completed = 0
    const h = api.keyframes(a, [{ x: 4 }, { x: 29, offset: .25 }, { x: 29, offset: .8 }, { x: 49 }],
        { ...linear, delay: 20, onComplete: () => completed++ })
    advance(20)
    assert.equal(a.x, 4)
    advance(25)
    const count = a.writes.length
    advance(35)
    assert.equal(a.writes.length, count)
    h.finish()
    h.finish()
    h.cancel()
    h.reverse()
    assert.equal(a.x, 49)
    assert.equal(completed, 1)
})

test('Motion 同节点的透明度可单独运行，覆盖任一变换撤销整组并保留当前值', () => {
    const { api, advance, pending } = fakeTime()
    const a = target(), b = target()
    const events = []
    const h = api.to([a, b], { ...linear, x: 100, onComplete: () => events.push('bad'), onCancel: () => events.push('cancel') })
    const opacity = api.to(a, { ...linear, opacity: 0 })
    advance(40)
    const next = api.to(a, { ...linear, x: 0 })
    assert.equal(h.state, 'cancelled')
    assert.equal(pending.size, 2)
    advance(50)
    assert.deepEqual([a.x, b.x], [20, 40])
    close(a.opacity, .1)
    opacity.finish()
    next.cancel()
    assert.equal(a.opacity, 0)
    assert.equal(a.x, 20)
    assert.deepEqual(events, ['cancel'])
})

test('Motion 完整校验只影响新任务，错误目标、曲线、参数及冲突不能打断旧动画', () => {
    const { api } = fakeTime()
    const a = target()
    const old = api.to(a, { x: 5 })
    assert.throws(() => api.to([a, null], { x: 2 }), /节点/)
    assert.throws(() => api.to(a, { x: NaN }), /有限/)
    assert.throws(() => api.to(a, { skew: 9 }), /不支持/)
    assert.throws(() => api.to(a, { value: 4 }), /数值/)
    assert.throws(() => api.to(a, { width: 4 }), /起点/)
    assert.throws(() => api.to(a, { x: 4, duration: -3 }), /毫秒/)
    assert.throws(() => api.to(a, { x: 4, duration: 0, repeat: -1 }), /repeat/)
    assert.throws(() => api.to(a, { x: 4, ease: [1.3, .5, .9, 1] }), /贝塞尔/)
    assert.throws(() => api.keyframes(a, [{ x: 2 }, { x: 5, offset: .9 }]), /offset/)
    assert.throws(() => api.timeline().to(a, { x: 9 }).to(a, { x: 1 }, 5).play(), /重叠/)
    assert.throws(() => api.timeline().play(), /目标/)
    assert.equal(old.state, 'running')
    api.dispose()
})

test('Motion 数值、颜色、圆角、高度与位置共用进度，连续追值不重置', () => {
    const { api, advance } = fakeTime(bridge().backend)
    const a = target()
    const values = []
    const n = api.effect(8, value => values.push(value))
    const h = api.timeline().to(n, { value: 100, ...linear })
        .fromTo(a, { height: 20, backgroundColor: '#fff0', borderRadius: 0, x: 0 },
            { height: 60, backgroundColor: '#000000ff', borderRadius: 10, x: 10, ...linear }, 0).play()
    assert.equal(h.path, 'script')
    advance(50)
    assert.equal(n.value, 54)
    assert.equal(a.styles.height, '40px')
    assert.equal(a.styles['border-radius'], '5px')
    assert.equal(a.styles['background-color'], 'rgba(128,128,128,' + (128 / 255) + ')')
    assert.equal(a.x, 5)
    api.to(n, { value: 8, ...linear })
    advance(50)
    assert.equal(n.value, 31)
    advance(50)
    assert.equal(values.at(-1), 8)
    assert.equal(h.state, 'cancelled')
})

test('Motion 往返逐轮改变方向，无限循环可反播和立即收尾', () => {
    const { api, advance, pending } = fakeTime()
    const a = target()
    const yoyo = api.to(a, { ...linear, x: 100, repeat: 1, yoyo: true })
    advance(100)
    assert.equal(a.x, 100)
    advance(15)
    assert.equal(a.x, 85)
    advance(85)
    assert.equal(yoyo.state, 'finished')
    assert.equal(a.x, 0)
    const loop = api.to(a, { ...linear, x: 100, repeat: -1 })
    advance(250)
    assert.equal(loop.time, 50)
    loop.reverse()
    advance(290)
    assert.equal(loop.time, 60)
    loop.reverse()
    loop.finish()
    assert.equal(a.x, 100)
    assert.equal(loop.time, 100)
    assert.equal(pending.size, 0)
})

test('Motion 原生正常播放只提交通道端点，暂停和反向重新提交，拒收旧回调', () => {
    const { backend, plans, stopped } = bridge()
    const { api, advance, pending } = fakeTime(backend)
    const a = target()
    const calls = []
    const h = api.to(a, { ...linear, x: 100, opacity: 0, onComplete: () => calls.push('done') })
    const [first] = plans
    assert.equal(h.path, 'ios')
    assert.equal(h.reason, null)
    assert.deepEqual(first.layers[0].transform.values, [[0, 0, 0, 1, 1], [100, 0, 0, 1, 1]])
    assert.equal(pending.size, 0)
    advance(40)
    assert.equal(a.writes.length, 2)
    h.pause()
    assert.equal(a.x, 40)
    assert.equal(a.opacity, .6)
    h.resume()
    assert.equal(plans[1].offset, 40)
    advance(10)
    h.reverse()
    assert.equal(plans[2].offset, 50)
    assert.equal(plans[2].layers[0].transform.values[0][0], 100)
    first.end()
    plans[1].end('晚到的失败')
    assert.equal(h.state, 'running')
    assert.equal(h.path, 'ios')
    assert.deepEqual(stopped, [first.id, plans[1].id])
    plans[2].end()
    plans[2].end()
    assert.equal(a.x, 0)
    assert.deepEqual(calls, ['done'])
})

test('Motion 原生播放被另一条时间线接管时，从同一时钟采样起点', () => {
    const { backend, plans } = bridge()
    const { api, advance } = fakeTime(backend)
    const a = target()
    const first = api.to(a, { x: 100, ...linear })
    advance(33)
    const next = api.to(a, { x: 0, ...linear })
    assert.equal(first.state, 'cancelled')
    assert.equal(plans[1].layers[0].transform.values[0][0], 33)
    plans[0].end()
    assert.equal(next.state, 'running')
    advance(40)
    next.cancel()
    close(a.x, 19.8)
})

test('Motion 原生往返反播和无限往返跳转编码共用周期', () => {
    const { backend, plans } = bridge()
    const { api, advance } = fakeTime(backend)
    const a = target()
    const h = api.to(a, { opacity: 0, repeat: 1, yoyo: true, ...linear })
    advance(130)
    h.reverse()
    assert.equal(plans.at(-1).offset, 70)
    assert.deepEqual(plans.at(-1).layers[0].opacity.values, [[1], [0]])
    h.finish()
    const loop = api.to(a, { x: 30, repeat: -1, yoyo: true, ...linear })
    loop.seek(340)
    assert.equal(plans.at(-1).offset, 140)
    assert.equal(plans.at(-1).rounds, 0)
    loop.reverse()
    assert.equal(plans.at(-1).offset, 60)
    api.dispose()
})

test('iOS 长时匀速旋转只沿角度分段，反向、分段平移和非线性旋转保留原轨迹', () => {
    const { backend, plans } = bridge()
    const { api, advance } = fakeTime(backend)
    const a = target()
    const spin = api.fromTo(a, { rotate: 0 }, { rotate: 360, duration: 5000, ease: 'linear', repeat: -1 })
    assert.equal(spin.path, 'ios')
    const angles = () => plans.at(-1).layers[0].transform.values.map(v => v[2])
    assert.deepEqual(angles(), [0, 90, 180, 270, 360])
    advance(500)
    spin.reverse()
    assert.deepEqual(angles(), [360, 270, 180, 90, 0])
    spin.cancel()
    api.timeline().fromTo(a, { rotate: 0 }, { rotate: -360, duration: 12000, ease: 'linear' })
        .to(a, { x: 10, duration: 6000, ease: 'linear' }, 0).play()
    assert.deepEqual(angles(), [0, -90, -180, -270, -360])
    assert.deepEqual(plans.at(-1).layers[0].transform.values.map(v => v[0]), [0, 5, 10, 10, 10])
    api.fromTo(a, { rotate: 0 }, { rotate: 360, duration: 1000, ease: 'ease-in' })
    assert.ok(angles().length > 5 && angles()[60] < 180)
    api.dispose()
})

test('Motion 物理曲线、长角度和异步轴在提交前合成，独立的透明度保留贝塞尔', () => {
    const { backend, plans } = bridge()
    const { api } = fakeTime(backend)
    const a = target()
    const curve = [.2, .1, .4, 1]
    api.timeline().to(a, { rotate: 360, duration: 600, ease: 'linear' }, 0)
        .to(a, { x: 90, duration: 500, ease: { damping: 12, stiffness: 280 } }, 0)
        .to(a, { opacity: .5, duration: 300, ease: curve }, 0)
        .play()
    const { transform, opacity } = plans[0].layers[0]
    assert.ok(transform.times.length > 60)
    assert.ok(transform.values.some(v => v[0] > 90))
    assert.deepEqual(transform.values.at(-1), [90, 0, 360, 1, 1])
    assert.deepEqual(opacity.times, [0, .5, 1])
    assert.deepEqual(opacity.curves[0], curve)
    for (const damping of [4, 20, 180]) {
        const s = curveFor({ stiffness: 100, damping, velocity: 1 }, 400)
        assert.equal(s.at(0), 0)
        assert.equal(s.at(1), 1)
        assert.ok(Number.isFinite(s.at(.35)))
    }
    close(curveFor([0, 0, 1, 1], 100).at(.5), .5)
    close(curveFor('outCubic', 100).at(.5), .875)
    api.dispose()
})

test('Motion 入口拒绝、节点解析失败或抛错时先释放暂存，整组使用通用时钟', () => {
    for (const reject of ['node', 'play', 'throw']) {
        const a = target(), b = target()
        const { backend, stopped } = bridge({
            prepareMotionNode: (_, node) => reject !== 'node' || node === a,
            playMotion() {
                if (reject === 'throw') throw new Error('旧基座')
                return false
            }
        })
        const { api, advance } = fakeTime(backend)
        const h = api.to([a, b], { ...linear, y: 60 })
        assert.equal(h.path, 'script')
        assert.ok(h.reason)
        assert.equal(stopped.length, 1)
        advance(50)
        assert.equal(a.y, 30)
        assert.equal(b.y, 30)
        api.dispose()
    }
})

test('Motion 原生中途失效按经过时间接着播，与同步拒绝一样只完成一次', () => {
    for (const instant of [false, true]) {
        const { backend, plans } = bridge(instant ? { playMotion(id, data, end) { end('拒绝'); return true } } : {})
        const { api, advance, pending } = fakeTime(backend)
        const a = target()
        let done = 0
        const h = api.to(a, { x: 50, ...linear, onComplete: () => done++ })
        advance(40)
        if (!instant) plans[0].end('图层被移除')
        assert.equal(h.path, 'script')
        assert.equal(a.x, 20)
        assert.equal(pending.size, 1)
        advance(60)
        assert.equal(a.x, 50)
        assert.equal(done, 1)
    }
})

function dragConfig(a, b, log, overrides = {}) {
    return {
        axis: 'x', range: [0, 100], step: 10, initial: 40, inertia: true,
        bindings: [{ target: a, property: 'x', output: [0, 100] }, { target: b, property: 'x', output: [-100, 0] }],
        onStart: v => log.push(['start', v]), onChange: v => log.push(['change', v]),
        onRelease: (v, speed) => log.push(['release', v, speed]), onComplete: v => log.push(['complete', v]),
        onCancel: v => log.push(['cancel', v]), ...overrides
    }
}

test('Motion 同档跟手不经过帧调度，按原始抓取偏移联动，侧向滚动不提交', () => {
    const { api, advance, pending } = fakeTime()
    const area = target(), a = target(), b = target(), log = []
    const drag = api.bindDrag(area, dragConfig(a, b, log))
    assert.equal(drag.path, 'script')
    area.touch('start', 80)
    assert.equal(area.touch('move', 81, 14), false)
    area.touch('end')
    assert.deepEqual(log, [])
    area.touch('start', 72)
    advance(10)
    assert.equal(area.touch('move', 76), true)
    assert.equal(a.x, 44)
    assert.equal(b.x, -56)
    assert.equal(drag.value, 40)
    assert.deepEqual(log, [['start', 40]])
    assert.equal(pending.size, 0)
    area.touch('move', 80)
    assert.equal(drag.value, 50)
    drag.set(50)
    assert.equal(a.x, 48)
    area.touch('cancel')
    assert.equal(a.x, 40)
    assert.deepEqual(log.slice(-2), [['change', 50], ['cancel', 40]])
    api.dispose()
    assert.equal(drag.active, false)
    assert.equal(area.listeners.size, 0)
})

test('Motion 手势拒绝后回落，松手时保留速度，重抓中断旧滑行', () => {
    const { backend, stopped } = bridge({ bindMotionDrag: () => false })
    const { api, pending, advance } = fakeTime(backend)
    const area = target(), a = target(), b = target(), log = []
    const drag = api.bindDrag(area, dragConfig(a, b, log))
    assert.equal(stopped.length, 1)
    assert.equal(drag.path, 'script')
    assert.match(drag.reason, /iOS 手势/)
    area.touch('start', 40)
    advance(50)
    area.touch('move', 70)
    area.touch('end', 70)
    assert.deepEqual(log.at(-1), ['release', 70, 600])
    advance(50)
    assert.equal(a.x, 92.5)
    area.touch('start', 120)
    assert.equal(pending.size, 0)
    advance(20)
    area.touch('move', 110)
    close(a.x, 82.5)
    advance(100)
    area.touch('end', 110)
    advance(200)
    assert.deepEqual(log.filter(([name]) => name === 'complete'), [['complete', 80]])
    assert.equal(b.x, -20)
    assert.equal(pending.size, 0)
    drag.dispose()
})

test('Motion 纵向超出边界时有阻力，回弹中重新抓取无跳跃，受控改值终止旧回弹', () => {
    const { api, advance, pending } = fakeTime()
    const area = target(), knob = target(), log = []
    const drag = api.bindDrag(area, dragConfig(null, null, log, {
        axis: 'y', overshoot: 12, bindings: [{ target: knob, property: 'y', output: [0, 100] }]
    }))
    area.touch('start')
    area.touch('move', 0, 95)
    assert.ok(knob.y > 100 && knob.y < 112)
    area.touch('end')
    advance(16)
    const current = knob.y
    area.touch('start', 0, 80)
    area.touch('move', 0, 80)
    close(knob.y, current)
    area.touch('end')
    drag.set(30)
    advance(400)
    assert.equal(knob.y, 30)
    assert.equal(pending.size, 0)
    assert.ok(log.every(([name]) => name !== 'complete'))
    api.dispose()
})

test('Motion 原生手势无逐帧样式回写，同节点多属性合并，拖动监听释放后拒绝迟到消息', () => {
    const { backend, plans, changes, stopped, send } = bridge()
    const { api, pending } = fakeTime(backend)
    const area = target(), a = target(), b = target(), log = []
    api.set(a, { scale: 1.2, rotate: 40 })
    const options = dragConfig(a, b, log)
    options.bindings.push({ target: a, property: 'opacity', output: [.3, .8] })
    const drag = api.bindDrag(area, options)
    assert.equal(drag.path, 'ios')
    assert.equal(plans[0].layers.length, 2)
    const { id, layers } = plans[0]
    assert.deepEqual(layers[0].base, [40, 0, 40, 1.2, 1.2])
    assert.equal(layers[0].mappings.length, 2)
    const writes = a.writes.length
    send(id, 'start', 40, 0)
    send(id, 'change', 50, 0)
    drag.set(50)
    assert.equal(changes.length, 0)
    send(id, 'release', 50, 800)
    send(id, 'complete', 90, 0)
    assert.equal(a.writes.length, writes)
    assert.equal(area.listeners.size, 0)
    assert.equal(pending.size, 0)
    drag.set(37)
    assert.deepEqual(changes, [[id, 40]])
    api.to(a, { x: 0 })
    assert.equal(drag.active, false)
    assert.deepEqual(stopped, [id])
    send(id, 'change', 20, 0)
    assert.equal(log.length, 4)
    api.dispose()
})

test('Motion 失效目标和写入异常释放时钟，效果回调重入不能让旧任务继续写', () => {
    const { api, pending, advance } = fakeTime()
    const a = target(), b = target()
    const h = api.to(a, { x: 30 })
    a.isConnected = false
    advance(20)
    assert.equal(h.state, 'cancelled')
    b.style.setProperty = () => { throw new Error('不可写') }
    const bad = api.to(b, { opacity: 0 })
    assert.equal(bad.state, 'failed')
    assert.match(bad.reason, /不可写/)
    const item = target()
    const effect = api.effect(0, n => { if (n > 0) api.set(item, { x: 40 }) })
    const active = api.timeline().to(effect, { value: 1, ...linear }, 0).to(item, { x: 100, ...linear }, 0).play()
    advance(20)
    assert.equal(item.x, 40)
    assert.equal(active.state, 'cancelled')
    assert.equal(pending.size, 0)
})

test('Motion 初始 set 并入后续原生补间，离散跳变保留在通用路径', () => {
    const { backend, plans } = bridge()
    const { api, advance } = fakeTime(backend)
    const a = target()
    const h = api.timeline().set(a, { x: 20, opacity: .8 }).to(a, { x: 90, ...linear, delay: 10 }).play()
    assert.equal(h.path, 'ios')
    const layer = plans[0].layers[0]
    assert.deepEqual(layer.transform.values.map(v => v[0]), [20, 20, 90])
    assert.deepEqual(layer.opacity.values, [[.8], [.8]])
    h.finish()
    const cut = api.timeline().set(a, { x: 6 }).set(a, { x: 25 }, 20).to(a, { x: 125, ...linear }).play()
    assert.equal(cut.path, 'script')
    advance(19)
    assert.equal(a.x, 6)
    advance(1)
    assert.equal(a.x, 25)
    advance(10)
    assert.equal(a.x, 35)
    api.dispose()
})

test('Motion 运行时回退及时通知，不需要等待无限循环完成，强制通用不误报', () => {
    const { backend, plans } = bridge()
    const { api, advance } = fakeTime(backend)
    const node = target(), events = []
    const args = { x: 100, ...linear, repeat: -1, onFallback: msg => events.push(msg), onError: msg => events.push(msg) }
    const h = api.to(node, args)
    advance(133)
    plans[0].end('图层已移除')
    assert.equal(h.path, 'script')
    assert.deepEqual(events, ['图层已移除'])
    assert.equal(node.x, 33)
    node.style.setProperty = () => { throw new Error('已不可写') }
    advance(10)
    assert.equal(h.state, 'failed')
    assert.match(events[1], /已不可写/)
    const forced = fakeTime(backend, { driver: 'script' })
    forced.api.to(target(), args)
    assert.equal(events.length, 2)
    assert.equal(plans.length, 1)
    forced.api.dispose()
})

test('Motion 原生提交耗时不计入播放，取消脚本保留上一次已画出的位置', () => {
    let delay = () => {}
    const env = fakeTime({ submit() { delay(); return () => {} } })
    delay = () => env.advance(20)
    const h = env.api.to(target(), { x: 12, ...linear })
    assert.equal(h.time, 0)
    env.advance(6)
    assert.equal(h.time, 6)
    h.cancel()
    const a = target()
    let now = 0, draw
    const api = createMotionEngine({}, undefined, { now: () => now, subscribe(f) { draw = f; return () => {} } })
    const s = api.to(a, { x: 100, ...linear })
    draw(now = 30)
    now = 35
    s.cancel()
    assert.equal(a.x, 30)
    assert.equal(s.time, 30)
})

test('Motion 原生拖动被补间接手时使用连续位置，不退回已通知的整数档位', () => {
    const { backend, plans, send } = bridge({ stopMotion() { return 62.45 } })
    const { api } = fakeTime(backend)
    const a = target(), b = target()
    const drag = api.bindDrag(target(), dragConfig(a, b, []))
    send(plans[0].id, 'start', 40, 0)
    send(plans[0].id, 'change', 60, 0)
    api.to([a, b], { ...linear, x: 0 })
    assert.equal(drag.active, false)
    assert.equal(drag.value, 60)
    close(plans[1].layers[0].transform.values[0][0], 62.45)
    close(plans[1].layers[1].transform.values[0][0], -37.55)
    api.dispose()
})

test('Motion 已经回退的任务恢复与反向不再反复请求同一个失效插件', () => {
    let calls = 0, fallbacks = 0
    const { api, advance } = fakeTime({ submit() { calls++; throw new Error('基座不包含插件') } })
    const h = api.to(target(), { x: 10, ...linear, onFallback() { fallbacks++ } })
    advance(42)
    h.pause()
    h.reverse()
    h.resume()
    h.seek(52)
    h.finish()
    assert.equal(calls, 1)
    assert.equal(fallbacks, 1)
})

test('Motion 短时弹簧末段连续停稳，快速旋转保持方向，镜像不交给矩阵插值', () => {
    for (const damping of [0, 20, 200]) {
        const s = curveFor({ damping, stiffness: 100 }, 130)
        close(s.at(.99999), 1)
        const h = .000001
        const left = (s.at(.8) - s.at(.8 - h)) / h
        const right = (s.at(.8 + h) - s.at(.8)) / h
        assert.ok(Math.abs(left - right) < .001)
    }
    const { backend, plans } = bridge()
    const { api } = fakeTime(backend)
    const a = target()
    const spin = api.to(a, { rotate: 720, duration: 15, ease: 'linear' })
    assert.equal(spin.path, 'ios')
    const angles = plans[0].layers[0].transform.values.map(v => v[2])
    assert.deepEqual(angles, [0, 90, 180, 270, 360, 450, 540, 630, 720])
    assert.equal(api.to(a, { scaleX: -1 }).path, 'script')
    assert.equal(api.to(a, { rotate: 90000, ...linear }).path, 'script')
    api.dispose()
})

test('Motion 兼容手势没有订阅档位变化时，解除绑定依然取得最新落点供新尺寸复用', () => {
    const { api } = fakeTime()
    const area = target(), thumb = target()
    const gesture = api.bindDrag(area, {
        axis: 'x', range: [0, 200], step: 20, initial: 100,
        bindings: [{ target: thumb, property: 'x', output: [0, 200] }]
    })
    area.touch('start', 150)
    area.touch('move', 211)
    assert.equal(gesture.value, 100)
    gesture.dispose()
    assert.equal(gesture.value, 160)
    assert.equal(thumb.x, 161)
    api.to(thumb, { x: 200 })
    assert.equal(thumb.x, 161)
    api.dispose()
})

test('Motion 旧取消回调抛错不遗留半接管的任务，其他冲突通道仍全部释放', () => {
    const { api, pending } = fakeTime()
    const a = target(), b = target()
    api.to(a, { x: 3, onCancel() { throw new Error('业务取消异常') } })
    const other = api.to(b, { x: 20 })
    let ghost = 0
    assert.throws(() => api.to([a, b], { x: 10, onCancel() { ghost++ } }), /业务取消异常/)
    assert.equal(other.state, 'cancelled')
    assert.equal(pending.size, 0)
    const job = api.to([a, b], { x: 4 })
    job.finish()
    api.dispose()
    assert.deepEqual([a.x, b.x, ghost], [4, 4, 0])
})

test('Motion 启动时的回退回调抛错后不遗留循环或播放权', () => {
    const { api, pending, advance } = fakeTime()
    const a = target()
    let ghost = 0
    const fail = () => { throw new Error('回退通知失败') }
    assert.throws(() => api.to(a, { x: 1, repeat: -1, onFallback: fail, onCancel() { ghost++ } }), /通知失败/)
    assert.equal(pending.size, 0)
    const input = api.value(0)
    assert.throws(() => input.to(10, { onFallback: fail, onCancel() { ghost++ } }), /通知失败/)
    assert.deepEqual([input.target, pending.size], [null, 0])
    input.to(100, { ...linear, onCancel: fail })
    advance(30)
    assert.throws(() => input.to(20, { onCancel() { ghost++ } }), /通知失败/)
    assert.deepEqual([input.value, input.target, pending.size], [30, null, 0])
    api.to(a, { x: 30 }).finish()
    api.dispose()
    assert.deepEqual([a.x, ghost], [30, 0])
})

test('Motion 取消回调在抛错前再次改目标时，新任务仍是唯一写入者', () => {
    const { api, pending, advance } = fakeTime()
    const input = api.value(0)
    let latest
    input.to(10, { ...linear, onCancel() {
        latest = input.to(99, linear)
        throw new Error('旧回调')
    } })
    assert.throws(() => input.to(20, linear), /旧回调/)
    assert.equal(input.target, 99)
    assert.equal(pending.size, 1)
    advance(100)
    assert.deepEqual([input.value, latest.state, pending.size], [99, 'finished', 0])
})
