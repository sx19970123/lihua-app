import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const linear = { duration: 100, ease: 'linear' }

// 帧请求与单次唤醒分开计数。advance 也能模拟后台恢复时一次跨过多轮的迟到通知。
function rig(backend) {
    let stamp = 0
    const frames = new Set(), timers = new Map()
    const clock = {
        now: () => stamp,
        subscribe(tick) { frames.add(tick); return () => frames.delete(tick) },
        wake(ms, tick) { timers.set(tick, stamp + ms); return () => timers.delete(tick) }
    }
    const fx = createMotionEngine(backend ? {} : { driver: 'script' }, backend, clock)
    return {
        fx, timers, clock,
        elapse(ms) { stamp += ms },
        advance(ms) {
            stamp += ms
            const batch = Array.from(frames)
            for (const [tick, due] of Array.from(timers)) if (due <= stamp && timers.delete(tick)) tick(stamp)
            for (const tick of batch) if (frames.has(tick)) tick(stamp)
        },
        pending(count, ...delays) {
            assert.deepEqual([frames.size, ...Array.from(timers.values(), at => at - stamp)], [count, ...delays])
        }
    }
}

function node() {
    return {
        reads: 0,
        get isConnected() { this.reads++; return true },
        style: { setProperty(key, value) { this[key] = value } },
        get x() { return parseFloat(this.style.transform.split('(')[1]) }
    }
}

test('Motion 长延迟与重复停留只按需唤醒，暂停、跳转和撤销拦截旧通知', () => {
    const { fx, advance, pending, timers } = rig()
    const host = node()
    const job = fx.fromTo(host, { x: 0 }, { ...linear, x: 100, delay: 3000, repeat: 2, yoyo: true })
    pending(0, 3000)
    const stale = [...timers.keys()][0]
    for (let i = 0; i < 120; i++) advance(16)
    assert.equal(host.reads, 1)
    job.pause()
    stale(5000)
    pending(0)
    job.resume()
    pending(0, 1080)
    advance(1130)
    assert.equal(host.x, 50)
    pending(1)
    advance(100)
    assert.equal(host.x, 50)
    advance(50)
    pending(0, 3000)
    job.seek(7100)
    pending(0, 2100)
    job.reverse()
    pending(0, 900)
    advance(1000)
    pending(0, 2900)
    advance(2950)
    pending(1)
    assert.equal(host.x, 50)
    fx.dispose()
    pending(0)
})

test('Motion 平台回退和样式提交消耗的时间不会叠加到下一次等待', () => {
    const { fx, advance, pending, elapse } = rig({ path: 'web', submit() { elapse(70); return '模拟回退' } })
    const view = node(), other = node()
    const job = fx.timeline().fromTo(view, { x: 0 }, { x: 100, ...linear }, 300)
        .to(other, { x: 50, ...linear }, 600).play()
    pending(0, 230)
    advance(300)
    assert.equal(view.x, 70)
    pending(1)
    const write = view.style.setProperty
    view.style.setProperty = function (...args) { elapse(30); write.apply(this, args) }
    advance(30)
    pending(0, 170)
    view.style.setProperty = write
    job.seek(600)
    job.reverse()
    pending(0, 200)
    advance(250)
    assert.equal(view.x, 50)
    fx.dispose()
    pending(0)
})

test('Motion 下一次唤醒注册失败后释放通道，只上报一次失败', () => {
    const { fx, advance, pending, clock } = rig()
    const host = node(), failures = []
    const job = fx.timeline({ onError: message => failures.push(message) })
        .to(host, { ...linear, x: 100 }).to(host, { ...linear, x: 0 }, 300).play()
    clock.wake = () => { throw new Error('timer') }
    advance(100)
    pending(0)
    assert.deepEqual([job.state, failures], ['failed', ['Error: timer']])
    const next = fx.to(host, { ...linear, x: 60 })
    advance(100)
    assert.deepEqual([next.state, host.x, failures.length], ['finished', 60, 1])
    pending(0)
})

test('Motion 恒定任务保留时长、写入权与完成事件，无限恒定任务不持有计时器', () => {
    const { fx, advance, pending } = rig()
    const view = node()
    let done = 0
    const idle = fx.fromTo(view, { x: 5 }, { ...linear, x: 5, repeat: -1 })
    pending(0)
    advance(575)
    assert.deepEqual([idle.time, idle.state], [75, 'running'])
    const finite = fx.to(view, { ...linear, x: 5, repeat: 3, yoyo: true, onComplete: () => done++ })
    assert.equal(idle.state, 'cancelled')
    pending(0, 400)
    advance(400)
    assert.deepEqual([finite.state, done], ['finished', 1])
    pending(0)
})

test('Motion 分段停留与延迟 set 按边界唤醒，反向越过瞬时切换恢复原值', () => {
    const { fx, advance, pending } = rig()
    const a = node(), b = node()
    const job = fx.timeline().to(a, { x: 100, ...linear }).set(b, { x: 30 }, 300)
        .fromTo(a, { x: 40 }, { x: 40, ...linear }, 500).play()
    advance(100)
    pending(0, 200)
    advance(200)
    assert.deepEqual([a.x, b.x], [100, 30])
    pending(0, 200)
    advance(200)
    assert.equal(a.x, 40)
    job.reverse()
    advance(20)
    assert.equal(a.x, 100)
    pending(0, 180)
    advance(180)
    assert.equal(b.x, 30)
    advance(16)
    assert.equal(b.x, 0)
    pending(0, 184)
    fx.dispose()
    pending(0)
})

test('Motion 交错播放只访问变化中的节点，跨帧跳过的各段仍落到正确位置', () => {
    const { fx, advance, pending } = rig()
    const targets = Array.from({ length: 100 }, node)
    const job = fx.fromTo(targets, { x: 0 }, { ...linear, x: 100, stagger: 100, repeat: -1 })
    for (let i = 0; i < 120; i++) advance(16)
    assert.ok(targets.reduce((total, v) => total + v.reads - 1, 0) < 150)
    assert.deepEqual([targets[18].x, targets[19].x, targets[20].x], [100, 20, 0])
    advance(8150)
    assert.deepEqual([targets[0].x, targets[19].x, targets[99].x], [70, 0, 0])
    job.reverse()
    advance(120)
    assert.deepEqual([targets[0].x, targets[19].x, targets[99].x], [100, 100, 50])
    fx.dispose()
    pending(0)
})

test('MotionValue 共享唤醒注册失败不会遗留运行任务，错误回调新建的任务可继续', () => {
    const { fx, clock, advance, pending } = rig()
    const x = fx.value(0), y = fx.value(1), z = fx.value(2), errors = []
    let retry
    const a = x.to(50, linear)
    const b = y.to(60, { ...linear, delay: 500, onError(message) {
        errors.push(message)
        retry = x.to(70, linear)
    } })
    const c = z.to(80, { ...linear, delay: 700, onError: message => errors.push(message) })
    clock.wake = () => { throw Error('timer') }
    advance(100)
    assert.deepEqual([a.state, b.state, c.state, errors], ['finished', 'failed', 'failed', ['Error: timer', 'Error: timer']])
    assert.deepEqual([y.target, z.target], [null, null])
    pending(1)
    advance(100)
    assert.deepEqual([retry.state, x.value], ['finished', 70])
    pending(0)
    fx.dispose()
})

test('MotionValue 等待结束时帧请求失败只报一次，时间和写入权都能释放', () => {
    const { fx, clock, advance, pending } = rig()
    const x = fx.value(0), errors = []
    const job = x.to(100, { ...linear, delay: 500, onError: e => errors.push(e) })
    clock.subscribe = () => { throw Error('frame') }
    advance(525)
    assert.deepEqual([job.state, x.value, errors], ['failed', 25, ['Error: frame']])
    x.set(80)
    advance(500)
    assert.deepEqual([x.value, errors.length], [80, 1])
    pending(0)
    fx.dispose()
})

test('MotionValue 延迟或同值轨道合用一次唤醒，反向进入停留段就释放帧订阅', () => {
    const { fx, advance, pending } = rig()
    const x = fx.value(0), y = fx.value(1), done = []
    const a = x.to(100, { ...linear, delay: 800, onComplete: () => done.push('x') })
    y.to(1, { duration: 1200, onComplete: () => done.push('y') })
    pending(0, 800)
    advance(850)
    pending(1)
    assert.equal(x.value, 50)
    a.reverse()
    advance(50)
    pending(0, 300)
    advance(300)
    pending(0, 500)
    advance(500)
    assert.deepEqual(done, ['y', 'x'])
    pending(0)
    x.to(1, { delay: 500 })
    fx.dispose()
    pending(0)
})
