import { strict as assert } from 'node:assert'
import { mioSource } from './runtime.mjs'
import { harmonyRuntime } from './harmony-runtime.mjs'
import test from 'node:test'
import { tracks, scenes, scrollFixture } from './motion-fixtures.mjs'

const native = await harmonyRuntime()
const { Track, Plan, runtime } = native
const keys = ['x', 'y', 'rotate', 'scaleX', 'scaleY', 'opacity', 'value', 'blur', 'scrollLeft', 'scrollTop', 'color', 'backgroundColor']

function close(got, expected) {
    assert.ok(Math.abs(got - expected) <= 1e-7 * Math.max(1, Math.abs(expected)), got + ' != ' + expected)
}

test('鸿蒙 ArkTS 轨道、变换、颜色、透明度、滚动和事件与 TypeScript 的全部采样一致', () => {
    let count = 0
    for (const { track, samples } of tracks) {
        const source = new Track(track)
        for (const { time, value } of samples) {
            close(source.sample(time), value)
            count++
        }
    }
    for (const { plan, samples } of scenes) {
        const group = new Plan(structuredClone(plan))
        for (const { inputs, frames, events } of samples) {
            group.data.inputs = inputs
            group.evaluate()
            for (const [i, frame] of frames.entries()) {
                for (const [key, expected] of Object.entries(frame)) {
                    const actual = group.poses[i].values[keys.indexOf(key)]
                    if (key === 'color' || key === 'backgroundColor') assert.equal(actual, expected)
                    else close(actual, expected)
                }
            }
            assert.deepEqual(group.events, events)
            count++
        }
    }
    assert.ok(count > 6000)
    console.log(tracks.length, '条轨道、', scenes.length, '个场景、', count, '个采样点')
})

test('鸿蒙颜色计划只接受两个无符号 RGBA 端点，普通通道不能携带颜色', () => {
    function decode(binding) {
        return new Plan({
            version: 1, inputs: [.5], code: [{ op: 'input', args: [0] }], events: [],
            layers: [{ base: [0, 0, 0, 1, 1], bindings: [binding] }]
        })
    }
    for (const colors of [undefined, null, [], [1], [1, 2, 3], [-1, 0], [0, 0x100000000], [0, .5], ['0', 1]]) {
        assert.throws(() => decode({ key: 'color', id: 0, colors }))
    }
    assert.throws(() => decode({ key: 'opacity', id: 0, colors: [0, 1] }))
})

test('鸿蒙先计算整组再写入，拒绝前向引用与重复通道，事件区分条件和档位', () => {
    const plan = {
        version: 1, inputs: [3, 2], layers: [{ base: [0, 0, 0, 1, 1],
            bindings: [{ key: 'x', id: 0 }, { key: 'y', id: 2 }] }],
        code: [{ op: 'input', args: [0] }, { op: 'input', args: [1] }, { op: 'div', args: [0, 1] },
            { op: 'step', args: [2] }, { op: 'gt', args: [0, 1] }], events: [3, 4]
    }
    const group = new Plan(plan)
    assert.deepEqual(group.events, [2, true])
    plan.inputs = [6, 0]
    assert.throws(() => group.evaluate())
    assert.deepEqual(group.poses[0].values.slice(0, 2), [3, 1.5])
    plan.inputs = [-3, 2]
    assert.equal(group.evaluate(), true)
    assert.deepEqual(group.events, [-1, false])
    assert.equal(group.evaluate(), false)
    plan.layers[0].bindings.push({ key: 'x', id: 3 })
    assert.throws(() => new Plan(plan))
    plan.layers[0].bindings.pop()
    plan.code[2].args = [0, 2]
    assert.throws(() => new Plan(plan))
})

function view() {
    const listeners = new Map(), values = {}
    return {
        listeners, values, isConnected: true, tagName: 'VIEW',
        style: {
            getPropertyValue(k) { return values[k] ?? '' },
            setProperty(k, v) { values[k] = v },
            removeProperty(k) { delete values[k] }
        },
        getBoundingClientRect() { return { width: 344, height: 44, left: 0, top: 0 } },
        addEventListener(name, fn) { listeners.set(name, fn); return fn },
        removeEventListener(name, fn) { assert.equal(listeners.get(name), fn); listeners.delete(name) }
    }
}
function source() {
    assert.equal(runtime.displays.size, 1)
    return [...runtime.displays][0]
}
function frame(ms) {
    runtime.now += ms
    source().frame({ timestamp: runtime.now * 1e6 })
}
function released() {
    assert.equal(runtime.displays.size, 0)
    assert.equal(runtime.visibility, null)
}

test('鸿蒙滚动与指示条同组输出，其他轨道刷新或释放场景不会覆盖手动位置', t => {
    const id = 'scroll', row = view(), column = view(), marker = view()
    const { plan, commands } = scrollFixture
    t.after(() => native.stop(id))
    for (const node of [row, column, marker]) native.prepare(id, node)
    assert.equal(native.scene(id, JSON.stringify(plan)), false)
    assert.deepEqual(marker.values, {})
    let left = 0, top = 0, writes = 0
    row.tagName = column.tagName = 'SCROLL-VIEW'
    Object.defineProperty(row, 'scrollLeft', { get: () => left, set(v) { left = v; writes++ } })
    Object.defineProperty(column, 'scrollTop', { get: () => top, set(v) { top = v; writes++ } })
    for (const node of [row, column, marker]) native.prepare(id, node)
    assert.ok(native.scene(id, JSON.stringify(plan)))
    assert.deepEqual([left, top, writes], [12, 36, 2])
    assert.match(marker.values.transform, /translate\(-12px,/)
    left = 60
    top = 90
    const update = i => assert.ok(native.update(id, JSON.stringify(commands[i])))
    update(0)
    assert.deepEqual([left, top, writes, row.values.opacity], [60, 90, 2, '0.5'])
    update(1)
    assert.deepEqual([left, top, writes], [80, 90, 3])
    assert.match(marker.values.transform, /translate\(-80px,/)
    update(2)
    assert.deepEqual([left, top, writes], [80, 0, 4])
    left = 101
    native.stop(id)
    assert.deepEqual([left, writes], [101, 4])
    released()
})

test('鸿蒙同一跟手输入控制位移、颜色和反向滚动，连续移动无需逐帧回传或重写同色', t => {
    const area = view(), layer = view(), row = view(), events = []
    const write = layer.style.setProperty
    let colors = 0
    layer.style.setProperty = (name, value) => {
        if (name === 'color' || name === 'background-color') colors++
        write(name, value)
    }
    row.tagName = 'SCROLL-VIEW'
    row.scrollLeft = 0
    t.after(() => { native.stop('axisScene'); native.stop('axis') })
    native.listenScenes((id, data) => events.push(id === 'axis' ? JSON.parse(data).phase : 'scene'))
    native.prepare('axis', area)
    assert.ok(native.follow('axis', area, JSON.stringify({ revision: 0, axis: 'x-delta',
        length: 1, position: 0, step: 1, slop: 5, inset: 0 })))
    native.prepare('axisScene', layer)
    native.prepare('axisScene', row)
    assert.ok(native.scene('axisScene', JSON.stringify(scrollFixture.follow)))
    function touch(type, x) {
        const p = { identifier: 1, clientX: x, clientY: 30 }
        runtime.now += 8
        area.listeners.get(type)({ type, touches: type === 'touchend' ? [] : [p], changedTouches: [p],
            timeStamp: runtime.now, preventDefault() {} })
    }
    touch('touchstart', 200)
    for (let i = 6; i <= 150; i++) {
        touch('touchmove', 200 - i)
        assert.equal(row.scrollLeft, i)
        assert.equal(layer.values.color, 'rgba(' + Math.min(i, 128) + ',0,0,1)')
        assert.equal(layer.values['background-color'], 'rgba(' + (255 - Math.min(i, 128)) + ',255,255,1)')
        assert.equal(colors, 2 * (1 + Math.min(i, 128) - 5))
        assert.equal(layer.values.transform, 'translate(-' + i + 'px, 0px) rotate(0deg) scale(1, 1)')
    }
    assert.deepEqual(events, ['hold', 'start'])
    touch('touchend', 50)
    assert.deepEqual(events, ['hold', 'start', 'release'])
    released()
})

test('鸿蒙两条轨道共享 DisplaySync，换挡丢弃旧回调，后台及全部停止时释放订阅', t => {
    const a = [], b = []
    const one = new native.Clock(undefined, time => a.push(time))
    const two = new native.Clock(false, time => b.push(time))
    t.after(() => { one.stop(); two.stop(); native.setHigh(false) })
    one.start()
    two.start()
    const old = source().frame
    frame(16)
    assert.deepEqual(a, b)
    native.setHigh(true)
    assert.equal(source().high, 120)
    old({ timestamp: 0 })
    assert.equal(a.length, 1)
    frame(11)
    assert.deepEqual(a, b)
    assert.equal(a[1] - a[0], 11)
    runtime.visibility(1)
    assert.equal(runtime.displays.size, 0)
    runtime.visibility(3)
    assert.equal(source().high, 120)
    one.stop()
    assert.equal(source().high, undefined)
    frame(16)
    assert.deepEqual([a.length, b.length], [2, 3])
    two.stop()
    released()
    runtime.fail = true
    try { assert.throws(() => one.start()) } finally { runtime.fail = false }
    released()
})

test('鸿蒙共享显示时钟隔离出错订阅，同帧和后续帧继续推进其他任务', t => {
    const calls = []
    const bad = new native.Clock(true, () => { calls.push('bad'); throw Error('draw') })
    const good = new native.Clock(false, () => calls.push('good'))
    t.after(() => { bad.stop(); good.stop() })
    bad.start()
    good.start()
    assert.equal(source().high, 120)
    assert.throws(() => frame(11), /draw/)
    assert.equal(source().high, undefined)
    frame(16)
    frame(16)
    assert.deepEqual(calls, ['bad', 'good', 'good', 'good'])
    good.stop()
    released()
})

const linear = { position: 0, duration: 100, direction: 1, value: 0,
    spans: [{ start: 0, end: 100, from: 0, to: 1, curve: [0] }] }
const playback = { position: 0, duration: 100, repeat: 1, yoyo: true, backwards: false,
    layers: [{ tracks: [{ ...linear, key: 'opacity' }] }] }

const delayed = { ...linear, duration: 1100, spans: [{ ...linear.spans[0], start: 1000, end: 1100 }] }

test('鸿蒙单层淡入淡出只写变化的透明度，打断后从当前值反向，销毁后停止提交', t => {
    const id = 'fade', target = view(), writes = [], events = []
    t.after(() => native.stop(id))
    target.getBoundingClientRect = () => assert.fail('淡入淡出不量布局')
    target.style.setProperty = (key, value) => {
        assert.equal(key, 'opacity')
        writes.push(Number(value))
    }
    const start = (position, backwards) => {
        assert.ok(native.prepare(id, target))
        const data = { ...playback, position, repeat: 0, backwards }
        assert.ok(native.play(id, JSON.stringify(data), reason => events.push(reason)))
    }
    start(0, false)
    frame(25)
    frame(0)
    frame(25)
    assert.deepEqual(writes, [0, .25, .5])
    native.stop(id)
    assert.equal(events.length, 1)
    assert.ok(events[0])
    released()
    start(50, true)
    frame(20)
    assert.deepEqual(writes.slice(-2), [.5, .3])
    target.isConnected = false
    frame(30)
    assert.equal(writes.at(-1), .3)
    assert.equal(events.length, 2)
    assert.ok(events[1])
    released()
})

test('鸿蒙延迟期间释放高刷，后台到期不唤醒，恢复后按原时钟完成', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const id = 'waiting', target = view(), events = []
    t.after(() => native.stop(id))
    const data = { ...playback, duration: 1100, repeat: 0, preferHighFrameRate: true,
        layers: [{ tracks: [{ ...delayed, key: 'opacity' }] }] }
    native.prepare(id, target)
    assert.ok(native.play(id, JSON.stringify(data), reason => events.push(reason)))
    assert.equal(runtime.displays.size, 0)
    runtime.visibility(1)
    runtime.now += 1000
    t.mock.timers.tick(1000)
    assert.equal(runtime.displays.size, 0)
    runtime.visibility(3)
    assert.equal(source().high, 120)
    frame(50)
    close(+target.values.opacity, .5)
    frame(50)
    assert.deepEqual(events, [''])
    released()
    native.prepare(id, target)
    assert.ok(native.play(id, JSON.stringify(data), reason => events.push(reason)))
    runtime.fail = true
    try { t.mock.timers.tick(1000) } finally { runtime.fail = false }
    assert.equal(events.length, 2)
    assert.ok(events[1])
    released()
})

test('鸿蒙恒定循环无帧订阅，交错的 100 层每帧只采样变化节点', t => {
    const id = 'stagger', targets = Array.from({ length: 100 }, view)
    t.after(() => native.stop(id))
    native.prepare(id, targets[0])
    const idle = { ...linear, key: 'opacity', spans: [{ ...linear.spans[0], to: 0 }] }
    assert.ok(native.play(id, JSON.stringify({ ...playback, repeat: -1, layers: [{ tracks: [idle] }] }), () => {}))
    released()
    native.stop(id)
    const layers = targets.map((node, i) => {
        native.prepare(id, node)
        return { tracks: [{ ...linear, key: 'opacity', duration: 10000,
            spans: [{ ...linear.spans[0], start: i * 100, end: (i + 1) * 100 }] }] }
    })
    assert.ok(native.play(id, JSON.stringify({ ...playback, duration: 10000, layers }), () => {}))
    const sample = t.mock.method(Track.prototype, 'sample')
    for (let i = 0; i < 120; i++) frame(16)
    assert.ok(sample.mock.callCount() < 150)
    close(+targets[19].values.opacity, .2)
    frame(8000)
    close(+targets[99].values.opacity, .2)
    frame(100)
    close(+targets[99].values.opacity, .8)
    frame(10000)
    released()
})

test('鸿蒙联动等待时读回绝对进度，新命令和卸载都能取消唤醒', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const id = 'waiting-scene', target = view(), events = []
    t.after(() => native.stop(id))
    native.listenScenes((key, data) => events.push(JSON.parse(data)))
    native.prepare(id, target)
    assert.ok(native.scene(id, JSON.stringify({
        version: 1, inputs: [0], events: [], code: [{ op: 'input', args: [0] }],
        layers: [{ base: [0, 0, 0, 1, 1], bindings: [{ key: 'opacity', id: 0 }] }]
    })))
    function update(revision, track) {
        assert.ok(native.update(id, JSON.stringify({ revision, tracks: [track] })))
    }
    update(1, delayed)
    assert.equal(runtime.displays.size, 0)
    runtime.now += 500
    t.mock.timers.tick(500)
    assert.deepEqual(JSON.parse(native.read(id, false)).positions, [500])
    update(2, linear)
    frame(100)
    assert.deepEqual(events.map(frame => frame.revision), [2])
    released()
    update(3, delayed)
    native.stop(id)
    t.mock.timers.tick(2000)
    released()
})

test('鸿蒙原生时间线从指定相位反向，失效目标在同组写入前中断，结束仅通知一次', t => {
    const target = view(), other = view(), events = []
    const id = 'play'
    const done = reason => events.push(reason)
    t.after(() => native.stop(id))
    assert.ok(native.prepare(id, target))
    assert.ok(native.play(id, JSON.stringify({ ...playback, position: 150, backwards: true }), done))
    close(+target.values.opacity, .5)
    frame(50)
    close(+target.values.opacity, 1)
    frame(100)
    close(+target.values.opacity, 0)
    native.stop(id)
    assert.deepEqual(events, [''])
    released()
    for (const node of [target, other]) native.prepare(id, node)
    assert.ok(native.play(id, JSON.stringify({ ...playback, layers: playback.layers.concat(playback.layers) }), done))
    frame(25)
    other.isConnected = false
    frame(25)
    close(+target.values.opacity, .25)
    assert.equal(events.length, 2)
    assert.ok(events[1])
    assert.equal(native.find(id), undefined)
    released()
})

test('鸿蒙联动从宿主读回镜像和透明度，显式读取与过阈值、到站通知独立', t => {
    const id = 'linked', target = view(), events = []
    t.after(() => native.stop(id))
    native.listenScenes((key, detail) => { assert.equal(key, id); events.push(JSON.parse(detail)) })
    native.prepare(id, target)
    assert.ok(native.scene(id, JSON.stringify({
        version: 1, inputs: [0], events: [2], measureFrameIntervals: true,
        code: [{ op: 'input', args: [0] }, { op: 'constant', args: [.5] }, { op: 'gte', args: [0, 1] }],
        layers: [{ base: [15, 20, 0, -1, 1], bindings: [{ key: 'x', id: 0 }, { key: 'opacity', id: 0 }] }]
    })))
    assert.ok(native.update(id, JSON.stringify({ revision: 1, tracks: [linear] })))
    frame(25)
    const data = JSON.parse(native.read(id, true))
    assert.deepEqual(data.presentation[0], { transform: [-1, 0, 0, 1, .25, 20], opacity: .25 })
    assert.equal(events.length, 0)
    frame(25)
    frame(25)
    frame(25)
    assert.deepEqual(events.map(e => e.positions), [[50], [100]])
    assert.equal(events[1].frameStats.intervals, 3)
    assert.equal(events[1].frameStats.longestMs, 25)
    assert.equal(native.update(id, JSON.stringify({ revision: 1, tracks: [linear] })), false)
    released()
})

function slider(t) {
    const id = 'volume', area = view(), thumb = view(), fill = view(), messages = []
    t.after(() => native.stop(id))
    native.listenScenes((key, data) => {
        assert.equal(key, id)
        messages.push(JSON.parse(data))
    })
    native.prepare(id, thumb)
    native.prepare(id, fill)
    assert.ok(native.follow(id, area, JSON.stringify({ revision: 1, axis: 'x', length: 300,
        position: 180, step: 3, slop: 4, inset: 44, thumbOnly: true })))
    let intercepted = 0
    function touch(type, x, y, identifier = 1) {
        const p = { identifier, clientX: x, clientY: y }
        const end = type === 'touchend' || type === 'touchcancel'
        area.listeners.get(type)({ type, touches: end ? [] : [p], changedTouches: [p],
            timeStamp: runtime.now, preventDefault() { intercepted++ } })
    }
    return { id, area, thumb, fill, messages, touch, get intercepted() { return intercepted } }
}

test('鸿蒙开关更新局部刷新率，各次拖动独立读取并释放偏好', t => {
    const id = 'switch-rate', area = view()
    t.after(() => native.stop(id))
    native.listenScenes(() => {})
    native.prepare(id, view())
    native.prepare(id, view())
    const plan = { axis: 'x-opacity', length: 300, position: 0, step: 100, slop: 4, inset: 44 }
    assert.ok(native.follow(id, area, JSON.stringify({ ...plan, revision: 1 })))
    let revision = 1
    for (const preferHighFrameRate of [true, false, undefined]) {
        assert.ok(native.sync(id, JSON.stringify({ ...plan, revision: ++revision, preferHighFrameRate })))
        for (const type of ['touchstart', 'touchmove', 'touchend']) {
            const p = { identifier: 1, clientX: type === 'touchstart' ? 22 : 134, clientY: 22 }
            area.listeners.get(type)({ type, touches: type === 'touchend' ? [] : [p], changedTouches: [p],
                timeStamp: runtime.now, preventDefault() {} })
            if (type === 'touchmove') {
                if (preferHighFrameRate) assert.equal(source().high, 120)
                else released()
            }
        }
        released()
    }
})

test('鸿蒙按住滑块再纵拖让给页面，横拖只接管主触点，释放后移除所有回调', t => {
    const input = slider(t)
    const { id, area, thumb, fill, messages, touch } = input
    touch('touchstart', 202, 22)
    touch('touchmove', 203, 41)
    touch('touchend', 203, 41)
    assert.equal(input.intercepted, 0)
    assert.deepEqual(messages.map(m => m.phase), ['hold', 'yield'])
    touch('touchstart', 202, 22)
    touch('touchmove', 185, 22)
    frame(11)
    touch('touchend', 190, 22, 2)
    touch('touchmove', 155, 23)
    frame(11)
    touch('touchmove', 85, 22)
    frame(11)
    touch('touchend', 85, 22)
    assert.equal(input.intercepted, 3)
    assert.equal(thumb.values.transform, 'translateX(63px)')
    assert.equal(fill.values.transform, 'translateX(-237px)')
    assert.equal(messages.at(-1).phase, 'release')
    assert.equal(messages.at(-1).cadence.maximum, 90)
    released()
    native.stop(id)
    assert.equal(area.listeners.size, 0)
})

test('鸿蒙松手后计划尚未回写，立即重抓以当前可见位置为准，改宽后按原比例接管', t => {
    const { area, touch, messages, thumb, fill } = slider(t)
    touch('touchstart', 202, 22)
    touch('touchmove', 85, 22)
    touch('touchend', 85, 22)
    for (const width of [344, 644]) {
        area.getBoundingClientRect = () => ({ width, height: 44, left: 0, top: 0 })
        const position = width === 344 ? 63 : 126
        touch('touchstart', position + 22, 22)
        assert.equal(messages.at(-1).phase, 'hold')
        assert.equal(messages.at(-1).position, position)
        assert.equal(thumb.values.transform, `translateX(${position}px)`)
        assert.equal(fill.values.transform, `translateX(${position - (width - 44)}px)`)
        touch('touchend', position + 22, 22)
        assert.equal(messages.at(-1).phase, 'release')
    }
    released()
})

test('鸿蒙滑块的触点编号为 -1 时仍能拖动和取消，再次按下可正常释放', t => {
    const { touch, messages } = slider(t)
    touch('touchstart', 202, 22, -1)
    touch('touchmove', 212, 22, -1)
    touch('touchcancel', 212, 22, -1)
    touch('touchstart', 212, 22, -1)
    touch('touchend', 212, 22, -1)
    assert.deepEqual(messages.map(m => m.phase), ['hold', 'move', 'cancel', 'hold', 'release'])
    released()
})

test('鸿蒙数字场与 TS 在直接、分段、模糊换字的透明度和换目标快照上逐像素一致', async () => {
    const ts = await import(mioSource('shared/mio/motion/effects/morph-field.ts'))
    const { morphPlan } = await import(mioSource('shared/mio/motion/effects/morph-plan.ts'))
    const config = { from: '123', to: '456', width: 96, height: 47, fontSize: 24, pixelRatio: 1.5 }
    for (const option of [{ via: [] }, { via: 'liquid' }, { effect: 'crossfade' }, { via: [
        { at: .15, shape: 'dots' }, { at: .63, shape: 'capsule' }, { at: .78, shape: {
            ellipses: [{ x: .5, y: .4, radiusX: .3, radiusY: .22 }] } }
    ] }]) {
        const plan = morphPlan({ ...config, ...option })
        const n = plan.width * plan.height
        const fields = mod => {
            const endpoint = k => {
                const alpha = Uint8ClampedArray.from({ length: n }, (_, i) => i % k < 3 ? 255 : i % 11 ? 0 : 108)
                return { alpha, distance: plan.fade ? undefined : mod.signedDistance(alpha, plan.width, plan.height) }
            }
            return [endpoint(27), ...plan.via.map(c => mod.shapeField(plan, c)), endpoint(43)]
        }
        const a = fields(ts), b = fields(native)
        assert.deepEqual(a, b)
        const frame = (mod, shapes, t) => {
            const alpha = new Uint8ClampedArray(n), capture = new Float32Array(n)
            mod.blendFields(plan, shapes, t, alpha, capture)
            return { alpha, capture }
        }
        for (const t of [0, .15, .2, .49, .5, .63, .78, .88, 1]) {
            assert.deepEqual(frame(native, b, t), frame(ts, a, t))
        }
    }
})

test('鸿蒙渐变对齐 TS 的色标、颜色和光带位置，清理普通背景时显式撤销渐变', async () => {
    const { gradientPlan, gradientPose } = await import(mioSource('shared/mio/motion/effects/gradient.ts'))
    const plan = gradientPlan('background', { colors: ['#125a', '#b309f7ff', '#edef1200'], width: .5, position: -.25 },
        { colors: ['#ef32', '#842abc11', '#ffffff'], position: 1.25, stops: [.01, .4, .9], angle: 167 })
    const ramp = new native.Ramp(plan)
    for (const t of [0, .15, .45, .7, 1]) {
        ramp.set(t)
        const p = gradientPose(plan, t)
        const [a, b, colors, , stops] = ramp.shader(124, 71)
        assert.deepEqual(colors, p.colors.map(c => (c & 255) * 0x1000000 + (c >>> 8)))
        assert.deepEqual(stops, p.stops)
        const dx = Math.sin(p.angle * Math.PI / 180), dy = -Math.cos(p.angle * Math.PI / 180)
        const span = Math.abs(dx) * 124 + Math.abs(dy) * 71
        close(b.x - a.x, dx * span * p.width)
        close(b.y - a.y, dy * span * p.width)
        close((a.x + b.x) / 2, 62 + dx * span * (p.position - .5))
    }
    const v = view(), id = 'ink'
    assert.equal(native.gradient(id, v, JSON.stringify(plan)), false)
    assert.equal(v.values['background-image'], undefined)
    plan.to.angle = 90
    assert.ok(native.gradient(id, v, JSON.stringify(plan)))
    assert.match(v.values['background-image'], /^linear-gradient\(to right,/)
    native.stop(id)
    assert.equal(v.values['background-image'], 'none')
})

function drawingHost() {
    const host = {
        ...view(), tagName: 'NATIVE-VIEW', offsetWidth: 120, offsetHeight: 3,
        getHarmonyFrameNode() { return this.node },
        bindHarmonyFrameNode(node) { this.node = node }
    }
    function draw() {
        const draws = [], layer = host.node.layer
        let depth = 0, active = null
        const canvas = {
            saveLayer() { depth++ }, restore() { depth-- },
            attachBrush(brush) { assert.equal(active, null); active = brush },
            detachBrush() { active = null },
            drawRect(rect) { draws.push({ rect, brush: active, shader: active.shader, depth }) }
        }
        layer.draw({ canvas, size: layer.frame })
        assert.equal(depth, 0)
        assert.equal(active, null)
        return draws
    }
    return { host, draw }
}

test('鸿蒙绘制节点随宿主缩小再放大，遮罩和底色同尺寸，卸载遮罩后保留底色', async t => {
    const { gradientPlan } = await import(mioSource('shared/mio/motion/effects/gradient.ts'))
    const { host, draw } = drawingHost()
    const plan = clip => JSON.stringify(gradientPlan(clip, { colors: ['#125', '#fff'] }))
    t.after(() => { native.stop('base'); native.stop('mask') })
    assert.ok(native.gradient('base', host, plan('background')))
    const node = host.node
    assert.ok(native.gradient('mask', host, plan('mask')))
    assert.equal(host.node, node)
    assert.deepEqual([node.width, node.height], ['100%', '100%'])
    for (const [width, height] of [[56, 4], [184, 15], [120, 3]]) {
        node.resize({}, { width, height })
        const [base, mask] = draw()
        assert.deepEqual(base.rect, { left: 0, top: 0, right: width * 3, bottom: height * 3 })
        assert.deepEqual(mask.rect, base.rect)
        for (const item of [base, mask]) {
            assert.equal(item.depth, 1)
            close(item.shader[1].x - item.shader[0].x, width * 3)
        }
    }
    native.stop('mask')
    assert.deepEqual(draw().map(d => d.depth), [0])
    native.stop('base')
    assert.deepEqual(draw(), [])
})

test('鸿蒙扫光时只更新移动的遮罩，两个图层独立复用画刷，尺寸变化后重算底色', async t => {
    const { gradientPlan } = await import(mioSource('shared/mio/motion/effects/gradient.ts'))
    const { host, draw } = drawingHost()
    const base = gradientPlan('background', { colors: ['#125', '#fff'] })
    const mask = gradientPlan('mask', { colors: ['#0000', '#000f', '#0000'], width: .5, position: -.25 }, { position: 1.25 })
    t.after(() => { native.stop('fill'); native.stop('light') })
    assert.ok(native.gradient('fill', host, JSON.stringify(base)))
    assert.ok(native.gradient('light', host, JSON.stringify(mask)))
    const [bg, start] = draw()
    assert.notEqual(bg.brush, start.brush)
    assert.equal(start.brush.blend, native.drawing.BlendMode.DST_IN)
    assert.equal(bg.brush.blend, undefined)
    for (let i = 1; i <= 120; i++) {
        assert.ok(native.setGradient('light', i / 120))
        const [fill, light] = draw()
        assert.equal(fill.brush, bg.brush)
        assert.equal(light.brush, start.brush)
        assert.equal(fill.shader, bg.shader)
        close(light.shader[0].x, (-.5 + 1.5 * i / 120) * 360)
    }
    host.node.resize({}, { width: 120, height: 9 })
    const [resized, end] = draw()
    assert.notEqual(resized.shader, bg.shader)
    close(resized.shader[0].y, 13.5)
    assert.equal(draw()[1].shader, end.shader)
})
