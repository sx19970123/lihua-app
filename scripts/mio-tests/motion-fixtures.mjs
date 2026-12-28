// iOS、Android 使用同一批 TypeScript 轨道和场景快照。
import { mioSource } from './runtime.mjs'

const source = name => import(mioSource('shared/mio/motion/' + name + '.ts'))
const { retarget } = await source('scene/continuity')
const { curveFor } = await source('core/easing')
const { createMotionEngine } = await source('core/engine')
const { expressions, mixColor, when } = await source('scene/expression')
const { sceneLayers, planLayers, evaluateLayers } = await source('scene/scene-layers')
const { describeTrack, stationary } = await source('scene/scene-plan')
const { sample, velocity } = await source('core/timeline')
const { transitionStrategies: { rotate, mirror, move } } =
    await import(mioSource('components/mio-motion-transition/presets.ts'))

export const tracks = [], scenes = []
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
    // 使用正式的声明和求值路径，避免测试另写一份各端共用的协议或颜色算法。
    const layers = sceneLayers(p, () => {})
    for (const layer of bindings) layers.bind({ scrollLeft: 0, scrollTop: 0, style: { setProperty() {} } }, layer)
    const { nodes } = layers.seal([])
    const events = conditions.map(p.condition)
    p.values.push(...inputs[0])
    const { plan } = planLayers(p, nodes, [], events)
    const samples = inputs.map(inputs => {
        p.begin()
        inputs.forEach((value, i) => { p.values[i] = value })
        evaluateLayers(p, nodes, [])
        const frames = nodes.map(({ frame }) => ({ x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1, ...frame }))
        return { inputs, frames, events: events.map(id => !!p.read(id)) }
    })
    scenes.push({ plan, samples })
    return plan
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
// 位置可以超过 1，反向和回弹越过起点时只钳制滚动轴。
const scrollPlan = scene((p, y, opacity) => ({
    bindings: [{ scrollLeft: p, opacity }, { scrollTop: y.mul(1.5) }, { x: p.mul(-1) }],
    conditions: [p.gt(0)]
}), [[12, 24, 1], [12.5, 3, .5], [300.75, 400, .3], [0, 0, .5], [-25, -70, 1], [20, 40, 1]])

scene(p => ({
    bindings: [{ color: mixColor('#f008', '#00ff00ff', p), backgroundColor: mixColor('#fff', '#0000', p) },
        { color: mixColor('#11223344', '#fff', p.sub(1).abs()), backgroundColor: '#abcd' }],
    conditions: [p.gte(.5)]
}), Array.from({ length: 513 }, (_, i) => [(i - 128) / 256]))

const follower = scene(delta => {
    const weight = delta.div(-128)
    return { bindings: [
        { x: delta, color: mixColor('#000', '#800000', weight), backgroundColor: mixColor('#fff', '#7fffff', weight) },
        { scrollLeft: delta.mul(-1) }
    ], conditions: [] }
}, [[0], [-6], [-150], [15]])

// 各端共用同一份计划，覆盖跟手输入、只改透明度、单轴接管和负值回弹。
export const scrollFixture = {
    plan: scrollPlan,
    follow: { ...follower, version: 2, follow: { id: 'axis', index: 0 } },
    commands: [[12, 24, .5], [80, 24, .5], [80, -10, 1]].map((values, i) => ({
        revision: i + 1, tracks: values.map(stationary)
    }))
}
