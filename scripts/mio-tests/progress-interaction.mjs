import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { mount } from './runtime.mjs'
import { guardProgressRipple } from './progress-platform.mjs'

// 分别观察默认滚动与事件冒泡。
function touch(x, y = 10, identifier = -1, ended = false) {
    const point = { clientX: x, clientY: y, identifier }
    return { touches: ended ? [] : [point], changedTouches: [point],
        prevented: false,
        preventDefault() { this.prevented = true },
        stopPropagation() { assert.fail('进度条不应阻止冒泡') } }
}

// 用真实入口挂载，固定起始触区左缘，触点和轨道共用视口坐标。
async function fixture(t, input = {}, targets) {
    if (targets?.has('APP-ANDROID')) guardProgressRipple(t)
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const lifecycle = {
        onPageHide(fn) { lifecycle.hide = fn },
        onPageShow(fn) { lifecycle.show = fn }
    }
    if (targets?.has('WEB') && !globalThis.window) lifecycle.useMioTheme = () => ({ isDark: false })
    const app = await mount(t, 'progress', { value: 42, ...input }, lifecycle, {}, targets)
    const { state } = app
    const box = { width: 200, height: 44, left: 30, top: 0 }
    state.rail.value = { getBoundingClientRectAsync: async () => box }
    await flush()
    return { ...app, lifecycle, box,
        tick(ms) { t.mock.timers.tick(ms) },
        start(x = 80) { state.touchStart(touch(x)) },
        move(x, y) {
            const event = touch(x, y)
            state.touchMove(event)
            return event.prevented
        },
        end(x, y = 10) { state.touchEnd(touch(x, y, -1, true)) }
    }
}

test('细轨按住 270ms 展开，松手沿原弧线对称收回，触区与数值不变', async t => {
    const { state, start, tick, end } = await fixture(t, { pulse: true })
    const sample = () => {
        const style = state.outerStyle.value
        const y = parseFloat(style.top) + parseFloat(style.height) / 2 - state.breadth.value / 2
        return [state.breadth.value, parseFloat(style.left), y]
    }
    const frames = [sample()]
    assert.deepEqual(frames[0], [4, 12, 18])
    start()
    for (let i = 1; i <= 15; i++) {
        tick(18)
        const point = sample()
        frames.push(point)
        assert.ok(point[0] > frames[i - 1][0])
        assert.ok(point[2] < frames[i - 1][2] && point[2] >= 0)
        assert.equal(state.railStyle.value.height, '44px')
        assert.equal(state.fill.value, 42)
        assert.equal(state.showPulse.value, true)
    }
    assert.deepEqual(frames.at(-1), [28, 12, 0])
    const x = frames.map(point => point[1])
    assert.ok(Math.max(...x) <= 22 && Math.max(...x) > 21.8)
    assert.ok(x.slice(1, -1).every(left => left > 12))
    end(80)
    for (let i = frames.length - 2; i >= 0; i--) {
        tick(18)
        sample().forEach((v, k) => assert.ok(Math.abs(v - frames[i][k]) < .00001))
    }
})

test('两帧间的短按也会采样，回程再按从当前位置继续，不等待旧动画结束', async t => {
    const { state, start, tick, end } = await fixture(t)
    start()
    tick(9)
    end(80)
    assert.ok(state.press.value > 0 && state.press.value < .04)
    tick(16)
    assert.equal(state.press.value, 0)
    start()
    tick(135)
    assert.equal(state.press.value, .5)
    end(80)
    tick(54)
    assert.equal(state.press.value, .3)
    start()
    tick(189)
    assert.equal(state.press.value, 1)
    end(80)
    tick(270)
    assert.equal(state.press.value, 0)
})

test('常驻粗轨和禁按细轨不响应触摸，中途改形态立即释放，下次重新起按', async t => {
    const { state, props, tick, start, end } = await fixture(t, { thick: true })
    start()
    tick(500)
    assert.equal(state.press.value, 0)
    assert.equal(state.breadth.value, 28)
    assert.equal(state.outerStyle.value.left, '12px')
    Object.assign(props, { thick: false, pressable: false })
    await flush()
    start()
    tick(400)
    assert.equal(state.breadth.value, 4)
    assert.equal(state.reading.value, true)
    props.pressable = true
    await flush()
    start()
    tick(80)
    assert.ok(state.press.value > 0)
    props.pressable = false
    await flush()
    assert.equal(state.press.value, 0)
    props.pressable = true
    await flush()
    end(80)
    tick(340)
    assert.equal(state.press.value, 0)
    start()
    tick(336)
    assert.equal(state.breadth.value, 28)
})

for (const target of ['WEB', 'APP-ANDROID', 'APP-IOS', 'APP-HARMONY', 'MP-WEIXIN']) {
    test(target + ' 按住滑出四边仍保持展开，在触区外抬手才收回，滑动交给页面', async t => {
        const flags = new Set(target.startsWith('APP') ? ['APP', target] : [target])
        const { state, events, tick, start, move, end } = await fixture(t, {}, flags)
        for (const [x, y] of [[280, 10], [5, 10], [80, 120], [80, -50]]) {
            start()
            tick(270)
            assert.equal(state.breadth.value, 28)
            assert.equal(move(x, y), false)
            tick(400)
            assert.equal(state.held.value, true)
            assert.equal(state.breadth.value, 28)
            assert.equal(state.outerStyle.value.left, '12px')
            assert.equal(state.layers.value[1].style.width, '42%')
            end(x, y)
            assert.equal(state.held.value, false)
            tick(135)
            assert.equal(state.press.value, .5)
            tick(135)
            assert.equal(state.breadth.value, 4)
        }
        assert.deepEqual(events, [])
    })
}

test('基础档起按后立即滑出再折返，展开不中断，松手后正常收回', async t => {
    const { state, start, tick, move, end } = await fixture(t, { motion: 'essential' })
    start()
    assert.equal(move(260, 80), false)
    tick(60)
    assert.equal(state.press.value, .5)
    assert.equal(move(80, 10), false)
    tick(60)
    assert.equal(state.press.value, 1)
    end(80)
    tick(120)
    assert.equal(state.press.value, 0)
})

test('只接受首指触摸，第二指松开不打断，系统取消后读数复位', async t => {
    const { state, start, move, tick } = await fixture(t)
    const first = touch(260)
    const second = touch(90, 18, 2)
    const both = { touches: [...first.touches, ...second.touches], changedTouches: second.changedTouches }
    state.touchStart(both)
    assert.equal(state.held.value, false)
    start()
    tick(120)
    move(260, 10)
    state.touchStart(both)
    state.touchEnd({ ...first, changedTouches: second.changedTouches })
    assert.equal(state.held.value, true)
    tick(240)
    assert.equal(state.press.value, 1)
    state.touchCancel({ touches: [], changedTouches: [] })
    tick(270)
    assert.equal(state.press.value, 0)
})

test('基础档 120ms 直入，运行中切换系统偏好立即停播，撤销后恢复', async t => {
    const saved = globalThis.matchMedia
    let change, removed = false
    const media = { matches: false, addEventListener(_, fn) { change = fn },
        removeEventListener(_, fn) { removed = change === fn } }
    globalThis.matchMedia = () => media
    t.after(() => {
        if (saved === undefined) delete globalThis.matchMedia
        else globalThis.matchMedia = saved
    })
    const { state, props, start, tick, end, unmount } = await fixture(t, { pulse: true, motion: 'essential' })
    start()
    tick(60)
    assert.equal(state.press.value, .5)
    assert.equal(state.outerStyle.value.left, '12px')
    tick(64)
    assert.equal(state.press.value, 1)
    end(80)
    tick(48)
    media.matches = true
    change()
    props.value = 72
    await flush()
    assert.equal(state.press.value, 0)
    assert.equal(state.fill.value, 72)
    assert.equal(state.effect.value, '')
    assert.equal(state.tracking.value, false)
    start()
    assert.equal(state.press.value, 1)
    end(80)
    assert.equal(state.press.value, 0)
    media.matches = false
    change()
    await flush()
    assert.equal(state.effect.value, 'pulse')
    unmount()
    assert.equal(removed, true)
})

test('进度条按压中按最新触区定位，忽略重复样式、过期读数和无效矩形', async t => {
    const { state, props, start, move, box } = await fixture(t, { rootStyle: { width: '100%' } })
    const late = Promise.withResolvers()
    let reads = 0
    const element = state.rail.value
    element.getBoundingClientRectAsync = () => ++reads === 1 ? late.promise : Promise.resolve(box)
    start()
    move(125)
    props.rootStyle = { width: '100%' }
    await flush()
    assert.equal(reads, 1)
    box.width = 400
    box.left = 10
    props.rootStyle.width = '90%'
    await flush()
    late.resolve({ width: 50, left: 0, height: 44, top: 0 })
    await flush()
    assert.equal(state.length.value, 400)
    for (const read of [() => null, () => { throw Error('未布局') }, () => Promise.reject(Error('不可见')),
        () => ({ ...box, width: Infinity }), () => ({ ...box, width: 0 })]) {
        element.getBoundingClientRectAsync = read
        props.rootClass = 'test-' + (++reads)
        await flush()
        assert.equal(state.length.value, 400)
    }
    element.getBoundingClientRectAsync = async () => ({ ...box, width: 80 })
    props.rootClass = ''
    await flush()
    assert.equal(state.length.value, 80)
})

test('进度条隐藏和卸载后断开观察、丢弃迟到量测，重显按当前宽度恢复', async t => {
    const original = globalThis.UniResizeObserver
    let observing = 0
    globalThis.UniResizeObserver = class {
        observe() { observing++ }
        disconnect() { observing-- }
    }
    t.after(() => {
        if (original == null) delete globalThis.UniResizeObserver
        else globalThis.UniResizeObserver = original
    })
    const { state, lifecycle, unmount, start, tick, box } = await fixture(t)
    const late = Promise.withResolvers()
    const element = state.rail.value
    element.getBoundingClientRectAsync = () => late.promise
    assert.equal(observing, 1)
    start()
    tick(80)
    lifecycle.hide()
    await flush()
    assert.equal(observing, 0)
    start()
    tick(200)
    assert.equal(state.press.value, 0)
    element.getBoundingClientRectAsync = async () => ({ ...box, width: 220 })
    lifecycle.show()
    await flush()
    late.resolve({ ...box, width: 100 })
    await flush()
    assert.equal(observing, 1)
    assert.equal(state.length.value, 220)
    start()
    tick(80)
    unmount()
    const stopped = state.press.value
    tick(200)
    assert.equal(observing, 0)
    assert.equal(state.press.value, stopped)
})

test('Web 键鼠按住预览，忽略合成鼠标和副键，松手、失焦、卸载后清理监听', async t => {
    const original = globalThis.window
    const host = new EventTarget()
    host.matchMedia = () => ({ matches: false, addEventListener() {} })
    const listeners = new Set()
    host.addEventListener = (key, fn) => {
        listeners.add(key)
        EventTarget.prototype.addEventListener.call(host, key, fn)
    }
    host.removeEventListener = (key, fn) => {
        listeners.delete(key)
        EventTarget.prototype.removeEventListener.call(host, key, fn)
    }
    globalThis.window = host
    t.after(() => {
        if (original == null) delete globalThis.window
        else globalThis.window = original
    })
    const { state, unmount, start, end, tick } = await fixture(t, {}, new Set(['WEB']))
    start()
    end(80)
    state.mouseDown({ button: 0 })
    tick(720)
    assert.equal(state.press.value, 0)
    state.mouseDown({ button: 2 })
    assert.equal(listeners.size, 0)
    let prevented = 0
    const key = { key: ' ', preventDefault() { prevented++ } }
    state.keyDown({ ...key, key: 'Tab' })
    assert.equal(prevented, 0)
    state.keyDown(key)
    tick(135)
    state.keyDown({ ...key, repeat: true })
    state.keyUp({ key: 'Enter' })
    tick(135)
    assert.equal(prevented, 2)
    assert.equal(state.press.value, 1)
    state.keyUp(key)
    tick(270)
    assert.equal(state.press.value, 0)
    state.keyDown({ ...key, key: 'Enter' })
    tick(120)
    state.keyUp()
    tick(160)
    assert.equal(state.press.value, 0)
    assert.equal(listeners.size, 0)
    for (const finish of ['mouseup', 'blur', 'unmount']) {
        state.mouseDown({ button: 0 })
        tick(135)
        assert.equal(state.press.value, .5)
        assert.deepEqual([...listeners], ['mouseup', 'blur'])
        if (finish === 'unmount') unmount()
        else host.dispatchEvent(new Event(finish))
        const stopped = state.press.value
        tick(400)
        assert.equal(state.press.value, finish === 'unmount' ? stopped : 0)
        assert.equal(listeners.size, 0)
    }
})

test('iOS 展开和回程只缩放渐变原图，底色覆盖圆头，文字分色层与外层对齐', async t => {
    const { state, start, end, tick } = await fixture(t, { value: 76, color: 'linear-gradient(to right, blue, purple)' })
    const initial = state.gradientStyle.value
    function check() {
        const width = state.length.value
        const height = state.breadth.value
        const paint = state.gradientStyle.value
        const [, x, y] = /scale\(([^,]+), ([^)]+)\)/.exec(paint.transform)
        const fill = state.layers.value[1].style
        assert.equal(fill.width, '76%')
        assert.equal(fill.borderTopLeftRadius, '0px')
        assert.equal(fill.borderBottomRightRadius, height / 2 + 'px')
        assert.equal(fill.top, '-0.5px')
        assert.equal(fill.bottom, '-0.5px')
        assert.equal(paint.left, '-0.5px')
        assert.equal(paint.top, '-0.5px')
        assert.equal(paint.width, initial.width)
        assert.equal(paint.height, initial.height)
        assert.ok(Math.abs(parseFloat(paint.width) * Number(x) - width * .76 - 1) < 1e-6)
        assert.ok(Math.abs(parseFloat(paint.height) * Number(y) - height - 2) < 1e-6)
        assert.equal(state.background.value.backgroundColor, 'transparent')
        assert.equal(state.trackTails.value.length, 1)
        const [tail] = state.trackTails.value
        assert.equal(tail.style.right, '0px')
        assert.equal(tail.style.backgroundColor, state.colors.value.track)
        assert.ok(Math.abs(parseFloat(tail.style.width) - (width * .24 + height / 2 + .5)) < 1e-6)
        const outer = state.outerStyle.value
        const inner = state.innerStyle.value
        assert.equal(outer.left, inner.left)
        assert.equal(outer.width, inner.width)
        assert.ok(Math.abs(parseFloat(outer.top) - parseFloat(inner.top) - parseFloat(fill.top)) < .00001)
    }
    check()
    start()
    for (let frame = 0; frame < 40; frame++) {
        if (frame === 20) end(80)
        tick(16)
        check()
    }
    assert.deepEqual(state.gradientStyle.value, initial)
})
