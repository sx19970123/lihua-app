import assert from 'node:assert/strict'
import test from 'node:test'
import { frameClock } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { retarget, continuousMotion } = await import(mioSource('shared/mio/motion/scene/continuity.ts'))
const { sample, velocity } = await import(mioSource('shared/mio/motion/core/timeline.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { transitionStrategies: { rotate, mirror } } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const near = (actual, expected, tolerance = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} 应接近 ${expected}`)
const end = track => track.spans.at(-1).end

test('连续轨道 同向追加继承同一时刻的角速度，反向先制动，停稳时归零', () => {
    const first = retarget(undefined, 0, 0, 90, rotate)
    const time = 150
    near(sample(first, time), 45)
    near(velocity(first, time), 150 * Math.PI, .001)
    assert.equal(end(first) - time, 150)
    for (const target of [180, 0, -90, 45]) {
        const next = retarget(first, time, 0, target, rotate)
        near(sample(next, time), sample(first, time))
        near(velocity(next, time), velocity(first, time))
        assert.equal(end(next) - time, 300)
        if (target < 180) {
            const brake = next.spans[0].end
            assert.ok(brake - time > 0 && brake - time <= 80)
            assert.ok(velocity(next, brake - 1) > 0)
            near(velocity(next, brake), 0)
            assert.ok(velocity(next, brake + 1) < 0)
            assert.ok(sample(next, brake) < 90)
        }
        assert.equal(sample(next, end(next)), target)
        assert.equal(velocity(next, end(next)), 0)
    }
})

test('连续轨道 低速缩短制动，高速限制前冲，翻转全程在两端之间', () => {
    const first = retarget(undefined, 0, 1, -1, mirror)
    let peakBrake = 0
    for (let time = 1; time < mirror.duration; time++) {
        const next = retarget(first, time, 1, 1, mirror)
        const brake = next.spans[0].end - time
        if (time === 130) peakBrake = brake
        if (time < 30 || time > 230) assert.ok(brake < 20)
        assert.ok(brake <= 80)
        near(velocity(next, time), velocity(first, time), 1e-5)
        near(end(next) - time, mirror.duration)
        for (let t = time; t <= end(next); t += 2) {
            assert.ok(Math.abs(sample(next, t)) <= 1 + 1e-8)
            assert.ok(Math.abs(velocity(next, t)) <= mirror.limit.speed + 1e-6)
        }
    }
    assert.ok(peakBrake >= 40 && peakBrake <= 80)
})

test('连续轨道 在制动和减速途中改变目标，限速、目标与交接速度不随采样频率改变', () => {
    let track, time = 0, seed = 109
    for (let i = 0; i < 1000; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        const target = (seed % 13 - 6) * 90
        const next = retarget(track, time, 0, target, rotate)
        if (track) {
            near(sample(next, time), sample(track, time))
            near(velocity(next, time), velocity(track, time), .001)
            if (target === track.spans.at(-1).to) assert.equal(next, track)
        }
        assert.ok(next.spans.length <= 2)
        assert.equal(sample(next, end(next)), target)
        for (let ms = time; ms < end(next); ms += 5) {
            const speed = velocity(next, ms)
            assert.ok(Math.abs(speed) <= rotate.limit.speed + 1e-6, '速度越界 ' + speed)
        }
        time += 1 + (seed >>> 16) % 135
        track = next
    }
})

test('连续轨道 多轴只绘制一个画面，旧帧和取消不能结束新一轮，回到零也要绘制', () => {
    const { clock, frames, advance } = frameClock()
    const fx = createMotionEngine({ driver: 'script' }, undefined, clock)
    const draws = [], events = []
    const motion = continuousMotion(fx, { angle: 0, mirror: 1 }, frame => draws.push(frame))
    const play = (angle, flip) => motion.to({ angle, mirror: flip }, rotate, { mirror }, () => events.push(angle))
    play(90, 1)
    const stale = [...frames][0]
    advance(150)
    near(draws.at(-1).angle, 45)
    play(90, -1)
    const count = draws.length
    stale(10000)
    assert.equal(draws.length, count)
    assert.equal(frames.size, 1)
    advance(130)
    assert.equal(draws.length, count + 1)
    near(draws.at(-1).angle, 90 * rotate.ease(280 / 300))
    near(draws.at(-1).mirror, 0)
    play(0, 1)
    advance(300)
    assert.deepEqual(draws.at(-1), { angle: 0, mirror: 1 })
    assert.deepEqual(events, [0])
    assert.equal(frames.size, 0)
    play(180, 1)
    motion.stop()
    motion.stop()
    advance(500)
    assert.deepEqual(events, [0])
    assert.equal(frames.size, 0)
    fx.dispose()
})
