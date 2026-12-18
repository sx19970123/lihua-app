import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { bindDeck } from '../../laboratory/motion/swipe-deck.ts'
import { frameClock } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const flags = new Set(['MP-WEIXIN'])
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createMotionEngine: weixin } = await import(mioSource('shared/mio/motion/core/engine.ts', flags))
const { onMotionPan } = await import(mioSource('shared/mio/motion/platform/weixin/weixin-pan.ts', flags))
const { createMotionEngine: web } = await import(mioSource('shared/mio/motion/core/engine.ts', new Set(['WEB'])))
const wxSource = readFileSync(mioSource('shared/mio/motion/platform/weixin/motion-pan.wxs'), 'utf8')

const wcc = process.env.MIO_WCC ?? '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec/wcc'
test('微信原生模板编译器能编译单轴和二维手势 WXS', { skip: existsSync(wcc) ? false : '未安装微信开发者工具，可指定 MIO_WCC' }, () => {
    const dir = fileURLToPath(new URL('../../shared/mio/motion/platform/weixin/', import.meta.url))
    execFileSync(wcc, ['./motion-pan.wxs', './motion-drag.wxs'], { cwd: dir })
})

function node(name) {
    const listeners = {}, raw = {}, writes = []
    const style = {
        setProperty(key, value) { writes.push([key, value]); raw[key] = value },
        getPropertyValue(key) { return raw[key] ?? '' }, getPropertyPriority() { return '' }
    }
    return {
        style, raw, writes, listeners, getAttribute: () => name, isConnected: true,
        addEventListener(key, fn) { listeners[key] = fn },
        removeEventListener(key, fn) { assert.equal(listeners[key], fn); delete listeners[key] },
        setStyle(frame) { Object.assign(raw, frame) },
        get pose() { return raw.transform.match(/-?\d+\.?\d*(?:e[+-]?\d+)?/gi).map(Number) }
    }
}

function rig(mode = 'script', backend) {
    const timer = frameClock()
    const nodes = Object.fromEntries(['area', 'front', 'back', 'left', 'right', 'down'].map(k => [k, node(k)]))
    const { area } = nodes
    const errors = [], events = [], bridge = []
    const wx = mode.startsWith('wx')
    const platform = wx ? weixin : mode === 'web' ? web : createMotionEngine
    const fx = platform({ driver: mode === 'wx-script' ? 'script' : 'auto' }, backend, timer.clock)
    const module = {}
    const state = {}, frames = new Set()
    const instance = {
        getState() { return state },
        requestAnimationFrame(fn) { frames.add(fn) }
    }
    const owner = {
        selectComponent(selector) { return mode === 'wx-reject' && selector === '#back' ? null : nodes[selector.slice(1)] },
        callMethod(method, message) {
            assert.equal(method, 'onMotionPan')
            bridge.push(message)
            onMotionPan(message)
        }
    }
    if (wx) runInNewContext(wxSource, { module, Date: { now: timer.clock.now } })
    const onView = wx ? data => module.exports.sync(data, '', owner, instance) : undefined
    const win = node('win')
    if (mode === 'web') {
        win.PointerEvent = class {}
        area.ownerDocument = Object.assign(node('doc'), { defaultView: win })
        area.setPointerCapture = id => { area.captured = id }
        area.hasPointerCapture = id => area.captured === id
        area.releasePointerCapture = () => { area.captured = null }
    }
    const fail = reason => errors.push(reason)
    const deck = () => bindDeck(fx, nodes, 52, 380, key => events.push(key), fail, onView)
    const advance = ms => {
        timer.advance(ms)
        for (const frame of [...frames]) { frames.delete(frame); frame() }
    }
    function touch(kind, x, y, id = 1) {
        const p = { clientX: x, clientY: y, identifier: id }
        if (mode === 'web') {
            area.listeners['pointer' + ({ start: 'down', end: 'up' }[kind] ?? kind)]({
                ...p, pointerId: id, isPrimary: true, button: 0, preventDefault() {}, cancelable: true
            })
            return
        }
        const event = {
            instance, timeStamp: timer.clock.now(), preventDefault() {},
            touches: kind === 'end' || kind === 'cancel' ? [] : [p], changedTouches: [p]
        }
        if (wx) return module.exports[kind](event, owner)
        area.listeners['touch' + kind](event)
    }
    return { fx, nodes, events, bridge, errors, deck, touch, frames, timer, advance, win, onView }
}

function close(a, b, tolerance = 1e-6) { assert.ok(Math.abs(a - b) <= tolerance, a + ' != ' + b) }

for (const mode of ['script', 'web', 'wx', 'wx-script', 'wx-reject']) {
    test(mode + ' 同档手势持续移动，跨档才通知，支持负数和折返', () => {
        const { fx, nodes, onView, events, touch, errors } = rig(mode)
        fx.scene(s => {
            const pan = s.pan(nodes.area, { onView })
            s.bind(nodes.front, { x: pan.x })
            s.onStep(pan.x.div(10), value => events.push(value))
        }, { onError: message => errors.push(message) })
        touch('start', 100, 0)
        for (const x of [110, 114, 115, 145, 85, 84]) touch('move', x, 0)
        assert.equal(nodes.front.pose[0], -16)
        assert.deepEqual(events, [1, 2, 5, -1, -2])
        assert.deepEqual(errors, [])
        fx.dispose()
    })

    test(mode + ' 划卡斜拖共用同一帧，右转下只选中一次，未指定轴停在释放处', () => {
        const { deck, nodes: { front, back, right, down, left, area }, advance, touch, events, bridge, errors } = rig(mode)
        const scene = deck()
        touch('start', 10, 10)
        advance(20)
        touch('move', 90, 70)
        assert.equal(scene.path, mode === 'wx' ? 'weixin' : mode === 'web' ? 'web' : 'script')
        assert.deepEqual(front.pose.slice(0, 2), [80, 60])
        close(front.pose[2], 80 * 16 / 120)
        close(back.pose[1], 11 / 6)
        close(back.pose[3], .9925)
        assert.deepEqual([right, down, left].map(n => +n.raw.opacity), [1, 0, 0])
        touch('move', 90, 105)
        assert.deepEqual([right, down, left].map(n => +n.raw.opacity), [0, 1, 0])
        if (mode === 'wx') assert.deepEqual([bridge.length, front.writes.length], [0, 1])
        touch('end', 90, 105)
        assert.deepEqual(events, ['下'])
        assert.equal(+down.raw.opacity, 0)
        advance(80)
        assert.ok(front.pose[1] > 95 && front.pose[1] < 380)
        touch('start', 0, 0)
        touch('move', -80, 4)
        touch('end', -80, 4)
        advance(300)
        assert.deepEqual(front.pose.slice(0, 2), [80, 380])
        assert.deepEqual(back.pose, [0, 0, 0, 1, 1])
        assert.deepEqual(events, ['下'])
        if (mode === 'wx') assert.deepEqual(bridge.map(m => m.phase), ['release', 'settled'])
        assert.deepEqual(errors, [])
        scene.dispose()
        assert.deepEqual(area.listeners, {})
    })

    test(mode + ' 划卡未过线、系统取消均复位，回弹重抓取最后一帧，水平方向同分优先', () => {
        const { deck, touch, advance, nodes: { front, back, left }, events, errors, fx, timer, frames } = rig(mode)
        deck()
        touch('start', 0, 0)
        touch('move', 40, -48)
        touch('end', 40, -48)
        advance(500)
        assert.deepEqual(front.pose, [0, 0, 0, 1, 1])
        touch('start', 0, 0)
        touch('move', -90, 80)
        touch('cancel', -90, 80)
        advance(300)
        assert.deepEqual(back.pose, [0, 11, 0, .955, .955])
        assert.equal(+left.raw.opacity, 0)
        assert.deepEqual(events, [])
        touch('start', 0, 0)
        touch('move', -48, -8)
        touch('end', -48, -8)
        advance(65)
        const [x, y] = front.pose
        assert.ok(x < 0 && x > -48)
        touch('start', 43, 11)
        touch('move', 47, 15)
        close(front.pose[0], x + 4)
        close(front.pose[1], y + 4)
        touch('cancel', 47, 15)
        advance(500)
        touch('start', 0, 0)
        touch('end', -64, 64)
        advance(300)
        assert.deepEqual(events, ['左'])
        assert.deepEqual(front.pose.slice(0, 2), [-380, 64])
        assert.deepEqual(errors, [])
        fx.dispose()
        assert.equal(timer.frames.size + frames.size, 0)
    })
}

for (const mode of ['script', 'web', 'wx', 'wx-script']) {
    test(mode + ' 速度、条件边沿、瞬时落位与首个命中分支一致，后续分支不求值', () => {
        const { fx, nodes: { area, front, back }, touch, onView, advance, events, errors, timer } = rig(mode)
        const samples = []
        fx.scene(s => {
            const p = s.pan(area, { onView })
            const armed = p.dragging.and(p.x.gte(40))
            s.bind(front, { x: p.x, y: p.y, rotate: p.velocityX.div(100) })
            s.bind(back, { opacity: s.when(armed, 1, 0) })
            s.on(armed, 'enter', () => events.push('enter'))
            s.on(armed, 'leave', () => events.push('leave'))
            p.release({
                cases: [
                    { when: p.velocityX.gt(500), key: 'fast', to: { x: 120 }, duration: 0 },
                    { when: p.x.div(p.y).gte(1), key: 'slow', to: { y: 30 }, duration: 0 }
                ],
                fallback: { key: 'rest', to: { x: 0, y: 0 }, duration: 0 }
            })
            p.on('release', result => { events.push(result.key); samples.push(result) })
            p.on('settled', result => { events.push('settled'); samples.push(result) })
        }, { onError: reason => errors.push(reason) })
        touch('start', 5, 5)
        advance(40)
        touch('move', 55, 5)
        assert.equal(front.pose[2], 12.5)
        advance(20)
        touch('move', 57, 5)
        assert.deepEqual(events, ['enter'])
        touch('move', 25, 5)
        advance(40)
        touch('end', 65, 5)
        assert.deepEqual(errors, [])
        assert.deepEqual(events, ['enter', 'leave', 'enter', 'leave', 'fast', 'settled'])
        assert.deepEqual(samples, [
            { key: 'fast', x: 60, y: 0, velocityX: 1000, velocityY: 0 },
            { key: 'fast', x: 120, y: 0, velocityX: 0, velocityY: 0 }
        ])
        assert.equal(timer.frames.size, 0)
        fx.dispose()
    })

    test(mode + ' 边沿动作离开后可再次播放，系统取消和销毁不补发松手或完成', () => {
        const { fx, nodes: { area, front, back }, onView, touch, advance, events, timer, frames } = rig(mode)
        const scene = fx.scene(s => {
            const p = s.pan(area, { onView })
            s.bind(front, { x: p.x })
            s.onEnter(p.dragging.and(p.x.gte(20)), {
                target: back, keyframes: [{ scale: 1 }, { scale: 1.2 }, { scale: 1 }], duration: 160, ease: 'linear'
            })
            p.on('release', () => events.push('release'))
            p.on('settled', () => events.push('settled'))
        })
        touch('start', 0, 0)
        touch('move', 24, 5)
        advance(80)
        close(back.pose[3], 1.2)
        touch('move', 30, 5)
        advance(80)
        close(back.pose[3], 1)
        touch('move', 15, 5)
        touch('move', 20, 5)
        advance(80)
        close(back.pose[3], 1.2)
        touch('cancel', 20, 5)
        scene.dispose()
        const current = [...front.pose]
        advance(500)
        assert.deepEqual(front.pose, current)
        assert.deepEqual(events, [])
        assert.equal(timer.frames.size + frames.size, 0)
    })

    test(mode + ' 动态除零终止全组，保留上一帧，不继续写入其他目标', () => {
        const { fx, nodes: { area, front, back }, touch, onView, errors } = rig(mode)
        const group = fx.scene(s => {
            const p = s.pan(area, { onView })
            s.bind(front, { x: p.x })
            s.bind(back, { y: p.y.div(p.x.sub(30)) })
        }, { onError: message => errors.push(message) })
        touch('start', 0, 0)
        touch('move', 20, 10)
        touch('move', 30, 10)
        assert.equal(group.active, false)
        assert.equal(errors.length, 1)
        assert.deepEqual([front.pose[0], back.pose[1]], [20, -1])
    })
}

test('二维手势声明拒绝冲突和迟到注册，手势派生值不允许跨组或反写', () => {
    const { fx, nodes: { area, front, back }, deck } = rig()
    const initial = deck()
    assert.throws(() => fx.scene(s => {
        const p = s.pan(area)
        s.bind(front, { x: p.x })
        s.onEnter(p.dragging, { target: front, keyframes: [{ scale: 1 }, { scale: 1.5 }] })
    }), /覆盖/)
    assert.throws(() => fx.scene(s => { s.pan(area); s.pan(area) }), /一个手势/)
    assert.throws(() => fx.scene(s => s.pan(area).release({ cases: [], fallback: { key: 'x', to: { x: NaN } } })), /有限/)
    assert.equal(initial.active, true)
    let p
    const scene = fx.scene(s => {
        p = s.pan(area)
        s.bind(back, { opacity: s.when(p.dragging, 1, .5) })
    })
    assert.equal(initial.active, false)
    assert.equal(p.x.set, undefined)
    assert.throws(() => p.on('release', () => {}), /声明已结束/)
    assert.throws(() => fx.scene(s => s.bind(front, { x: p.x })), /同一/)
    const drag = fx.bindDrag(area, { axis: 'x', range: [0, 100], bindings: [{ target: front, property: 'x', output: [0, 100] }] })
    assert.equal(scene.active, false)
    assert.equal(drag.active, true)
    fx.dispose()
    assert.deepEqual(area.listeners, {})
})

test('Web 失焦、切后台和丢失指针均不选择，释放后保留原有 touch-action', () => {
    const { deck, win, touch, nodes: { area, front }, events, advance } = rig('web')
    area.raw['touch-action'] = 'manipulation'
    const scene = deck()
    assert.equal(area.raw['touch-action'], 'none')
    for (const command of ['blur', 'hidden', 'lost']) {
        touch('start', 1, 1)
        touch('move', 120, 1)
        if (command === 'blur') win.listeners.blur()
        if (command === 'hidden') {
            area.ownerDocument.hidden = true
            area.ownerDocument.listeners.visibilitychange()
        }
        if (command === 'lost') area.listeners.lostpointercapture({ pointerId: 1 })
        advance(300)
        assert.equal(front.pose[0], 0)
    }
    assert.deepEqual(events, [])
    scene.dispose()
    assert.equal(area.raw['touch-action'], 'manipulation')
    assert.deepEqual([win.listeners, area.ownerDocument.listeners, area.listeners], [{}, {}, {}])
})

test('通用层同一帧叠加手势和外部运动值，换组不保留手势输入', async () => {
    const { fx, nodes: { area, front }, touch, advance, timer } = rig()
    const k = fx.value(2)
    const scene = fx.scene(s => {
        const p = s.pan(area)
        s.bind(front, { x: p.x.mul(k), y: p.y })
    })
    k.to(4, { duration: 100, ease: 'linear' })
    touch('start', 0, 0)
    touch('move', 16, 8)
    advance(50)
    assert.equal(front.pose[0], 48)
    assert.deepEqual([...(await scene.snapshot()).keys()], [k])
    fx.dispose()
    assert.equal(timer.frames.size, 0)
})

test('iOS 二维手势整组接入，重复松手、重抓前的旧落位和卸载后的通知被隔离', () => {
    const staged = [], stopped = [], signals = []
    let send, plan
    const bridge = createBridge({
        listenMotionScenes(fn) { send = fn },
        prepareMotionNode(id, node) { staged.push(node); return true },
        attachMotionPan(id, host, data) {
            plan = JSON.parse(data)
            const emit = send
            send = (turn, phase, values, index = 0) => emit(id, JSON.stringify({ turn, phase, index, values, events: [] }))
            return true
        },
        readMotionScene() { return JSON.stringify({ values: [17, 14, 0, 0, 0] }) },
        stopMotion(id) { stopped.push(id) }
    })
    const { fx, nodes: { area, front, back }, timer, errors } = rig('ios', bridge)
    const scene = fx.scene(s => {
        const p = s.pan(area)
        s.bind(front, { x: p.x, y: p.y })
        s.bind(back, { opacity: p.distance.div(100) })
        p.on('release', e => signals.push([e.key, e.velocityY]))
        p.on('settled', e => signals.push([e.key, e.x]))
    }, { onError: e => errors.push(e) })
    assert.deepEqual(staged, [front, back])
    assert.deepEqual([scene.path, plan.scene.inputs.length, plan.rules.length, timer.frames.size], ['ios', 5, 1, 0])
    assert.deepEqual(area.listeners, {})
    const a = [40, 30, 100, 200, 1], b = [60, 20, 400, 100, 1], zero = [0, 0, 0, 0, 0]
    send(1, 'release', a)
    send(1, 'release', a)
    send(2, 'release', b)
    send(1, 'settled', zero)
    send(2, 'settled', zero)
    send(2, 'settled', zero)
    assert.deepEqual(signals, [['restore', 200], ['restore', 100], ['restore', 0]])
    scene.dispose()
    scene.dispose()
    send(3, 'release', b)
    assert.deepEqual([signals.length, stopped.length, errors], [3, 1, []])
    assert.deepEqual(front.pose.slice(0, 2), [17, 14])
})

test('iOS 拒绝某个手势节点时整组退回触摸，已暂存的目标和通用监听均释放', () => {
    let count = 0, stopped = 0
    const bridge = createBridge({
        listenMotionScenes() {},
        prepareMotionNode() { return ++count < 3 },
        attachMotionPan() { throw new Error('节点未齐不能提交') },
        stopMotion() { stopped++ }
    })
    const { deck, nodes: { area, front }, events, touch, advance } = rig('ios', bridge)
    const scene = deck()
    assert.deepEqual([scene.path, count, stopped], ['script', 3, 1])
    assert.match(scene.reason, /视图/)
    touch('start', 0, 0)
    touch('move', 70, 35)
    touch('end', 70, 35)
    advance(300)
    assert.deepEqual(front.pose.slice(0, 2), [380, 35])
    assert.deepEqual(events, ['右'])
    scene.dispose()
    assert.deepEqual(area.listeners, {})
})
