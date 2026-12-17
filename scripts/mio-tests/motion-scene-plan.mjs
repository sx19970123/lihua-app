// 只需 Swift 工具链。直接从 TypeScript 生成计划和预期值，防止两个实现各自通过却彼此偏离。
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mioSource } from './runtime.mjs'

const source = name => import(mioSource('shared/mio/motion/' + name + '.ts'))
const { retarget } = await source('continuity')
const { curveFor } = await source('easing')
const { createMotionEngine } = await source('engine')
const { expressions, when } = await source('expression')
const { clamp } = await source('properties')
const { describeTrack } = await source('scene-plan')
const { sample, velocity } = await source('timeline')
const { transitionStrategies: { rotate, mirror, move } } =
    await import(mioSource('components/mio-motion-transition/presets.ts'))

const tracks = [], scenes = []
function track(model) {
    const duration = model.spans.at(-1).end
    const times = new Set([0, duration, duration + 10])
    for (const { start, end } of model.spans) {
        times.add(start)
        times.add(end)
        for (let i = 1; i < 30; i++) times.add(start + (end - start) * i / 30)
    }
    const samples = Array.from(times, time => ({ time, value: sample(model, time), velocity: velocity(model, time) }))
    tracks.push({ track: describeTrack(model, samples[0].value, 0, duration, 1), samples })
}

for (const ease of ['linear', 'ease-in', 'ease-out', 'ease', 'ease-in-out', 'outCubic',
    [0, -.4, .2, 1.2], [1, 0, 0, 1], ...[0, 12, 20, 41].map(damping => ({ stiffness: 100, damping, velocity: -2 }))]) {
    for (const duration of [0, 100, 513]) {
        track({ key: 'value', spans: [{ from: -1.25, to: 8, start: 17, end: 17 + duration, curve: curveFor(ease, duration) }] })
    }
}
for (const [profile, from, to] of [[rotate, 0, 90], [mirror, 1, -1], [move, 24, 0]]) {
    const first = retarget(undefined, 0, from, to, profile)
    track(first)
    for (const t of [1, 20, profile.duration * .5, profile.duration - 1]) {
        for (const goal of [from, to * 2 - from, sample(first, t)]) {
            const next = retarget(first, t, from, goal, profile)
            track(next)
            track(retarget(next, t + 3, from, to, profile))
        }
    }
}

function scene(declare, inputs) {
    const p = expressions(), fx = createMotionEngine()
    const values = inputs[0].map(value => fx.value(value))
    for (const input of values) p.number(input)
    const { bindings, conditions } = declare(...values)
    const layers = bindings.map(layer => ({
        base: [0, 0, 0, 1, 1],
        bindings: Object.entries(layer).map(([key, value]) => ({ key, id: p.number(value) }))
    }))
    const events = conditions.map(p.condition)
    const plan = { version: 1, inputs: inputs[0], code: p.code, layers, events }
    const samples = inputs.map(inputs => {
        p.begin()
        inputs.forEach((value, i) => { p.values[i] = value })
        const frames = layers.map(layer => {
            const frame = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 }
            for (const { key, id } of layer.bindings) frame[key] = clamp(key, p.read(id))
            return frame
        })
        return { inputs, frames, events: events.map(id => !!p.read(id)) }
    })
    scenes.push({ plan, samples })
}
scene(p => {
    const scale = p.map([0, 1], [.9, 1])
    return { bindings: [{ y: p.map([0, 1], [24, 0]), scaleX: scale, scaleY: scale, opacity: 1 },
        { opacity: p.mul(.5) }], conditions: [p.gte(.5)] }
}, Array.from({ length: 401 }, (_, t) => [t / 400]))
scene((x, y) => {
    const distance = x.hypot(y)
    const hit = distance.gte(80).and(x.gt(0))
    return { bindings: [{ x, y, rotate: x.mul(.16).clamp(-16, 16), opacity: distance.map([0, 40, 80], [0, .2, 1]) },
        { opacity: when(hit, 1, 0), x: when(y.eq(0), 0, x.div(y)), y: x.sub(y).abs().add(1) }],
        conditions: [hit, x.lt(y).or(x.lte(0)), y.eq(0)] }
}, Array.from({ length: 901 }, (_, i) => [(i % 301) - 150, (i % 121) - 60]))
scene((angle, flip, scale) => ({
    bindings: [{ scaleX: scale.mul(flip).mul(-1), scaleY: scale, opacity: 1 },
        { rotate: angle.sub(90).mul(-1), opacity: 1 }], conditions: [flip.lt(0)]
}), Array.from({ length: 361 }, (_, i) => [i * 2, 1 - 2 * mirror.ease(i / 360), .5 + i / 180]))

const folder = mkdtempSync(join(tmpdir(), 'mio-plan-'))
const root = fileURLToPath(new URL('../../', import.meta.url))
try {
    const write = (name, data) => {
        const path = join(folder, name + '.json')
        writeFileSync(path, JSON.stringify(data))
        return path
    }
    const binary = join(folder, 'scene')
    execFileSync('swiftc', ['-swift-version', '5', 'uni_modules/mio-native-motion/utssdk/app-ios/MotionScenePlan.swift',
        'scripts/mio-tests/motion-scene-plan.swift', '-o', binary], { stdio: 'inherit', cwd: root })
    execFileSync(binary, [write('tracks', tracks), write('scenes', scenes)], { stdio: 'inherit' })
    console.log([...tracks, ...scenes].reduce((n, x) => n + x.samples.length, 0) + ' 个采样点全部一致')
} finally {
    rmSync(folder, { recursive: true, force: true })
}
