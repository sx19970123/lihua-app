import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { mount } from './runtime.mjs'

// 手势监听只能读取坐标，不能拦截父级的滚动或点击。
function touch(x, y = 10, identifier = -1, ended = false) {
    const point = { clientX: x, clientY: y, identifier }
    return { touches: ended ? [] : [point], changedTouches: [point],
        preventDefault() { assert.fail('进度条不应阻止默认行为') },
        stopPropagation() { assert.fail('进度条不应阻止冒泡') } }
}

// 用真实入口挂载，固定起始触区左缘，触点和轨道共用视口坐标。
async function fixture(t, input = {}, targets) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const lifecycle = {
        onPageHide(fn) { lifecycle.hide = fn },
        onPageShow(fn) { lifecycle.show = fn }
    }
    const app = await mount(t, 'progress', { value: 42, ...input }, lifecycle, {}, targets)
    const { state } = app
    const box = { width: 200, height: 44, left: 30, top: 0 }
    state.rail.value = { getBoundingClientRectAsync: async () => box }
    await flush()
    return { ...app, lifecycle, box,
        tick(ms) { t.mock.timers.tick(ms) },
        start(x = 80) { state.touchStart(touch(x)) },
        move(x, y) { state.touchMove(touch(x, y)) },
        end(x) { state.touchEnd(touch(x, 10, -1, true)) }
    }
}

test('进度条按住展开，双向拉伸从 5px 后计，松手同步收起且不改值', async t => {
    const { state, tick, start, move, end, events } = await fixture(t)
    start()
    tick(75)
    assert.equal(state.press.value, 0.5)
    tick(75)
    assert.equal(state.press.value, 1)
    move(85)
    assert.equal(state.pull.value, 0)
    move(105)
    assert.equal(state.finger.value, 75)
    assert.equal(state.pull.value, 3.75)
    assert.equal(state.tension.value, 0.375)
    assert.equal(state.trackStyle.value.left, '0.9375px')
    assert.equal(state.trackStyle.value.right, '-3.75px')
    assert.equal(state.breadth.value, 28 * (1 - 0.375 * 0.1))
    assert.equal(state.layers.value[1].style.width, '42%')
    move(55)
    assert.equal(state.pull.value, -3.75)
    assert.equal(state.trackStyle.value.left, '-3.75px')
    assert.equal(state.trackStyle.value.right, '0.9375px')
    assert.equal(state.layers.value[1].style.width, '42%')
    move(-200)
    assert.ok(state.pull.value > -10 && state.pull.value < -8)
    const before = state.pull.value
    assert.equal(state.finger.value, -230)
    end(-200)
    assert.equal(state.finger.value, null)
    tick(64)
    assert.ok(state.pull.value > before && state.pull.value < 0)
    assert.ok(state.press.value > 0 && state.press.value < 1)
    tick(121)
    assert.equal(state.press.value, 0)
    assert.equal(state.pull.value, 0)
    assert.equal(state.breadth.value, 4)
    assert.equal(state.finger.value, null)
    assert.deepEqual(events, [])
})

test('进度条回位中再次按住和反向，旧动画不清空新读数', async t => {
    const { state, tick, start, move, end } = await fixture(t, { thick: true }, new Set(['APP', 'APP-ANDROID']))
    start()
    tick(75)
    move(185)
    end(185)
    tick(32)
    const press = state.press.value
    const pull = state.pull.value
    assert.ok(press > 0 && press < 0.5)
    start(110)
    assert.equal(state.pull.value, pull)
    assert.equal(state.press.value, press)
    move(-100)
    assert.ok(state.pull.value >= -10 && state.pull.value < 0)
    tick(200)
    assert.equal(state.press.value, 1)
    assert.equal(state.finger.value, -130)
    end(-100)
    tick(200)
    assert.equal(state.finger.value, null)
    assert.equal(state.pull.value, 0)
    assert.equal(state.breadth.value, 28)
})

test('进度条只跟踪首指，其他触点结束不打断，转为纵滚时让出', async t => {
    const { state, start, move, tick } = await fixture(t, {}, new Set(['MP-WEIXIN']))
    start()
    tick(160)
    const first = touch(80).touches[0]
    const extra = touch(166, 10, 0)
    extra.touches.unshift(first)
    state.touchStart(extra)
    state.touchMove(extra)
    state.touchEnd({ ...extra, touches: [first] })
    assert.equal(state.finger.value, 50)
    move(100)
    assert.ok(state.pull.value > 0)
    move(101, 48)
    move(155)
    tick(200)
    assert.equal(state.press.value, 0)
    assert.equal(state.finger.value, null)
    assert.equal(state.pull.value, 0)
})

test('进度条关闭按压后清空形变，开启后从下一次触摸恢复', async t => {
    const { state, props, start, move, tick } = await fixture(t, { pressable: false })
    start()
    tick(160)
    assert.equal(state.press.value, 0)
    assert.equal(state.finger.value, null)
    props.pressable = true
    await flush()
    start()
    move(150)
    tick(64)
    assert.ok(state.pull.value > 0)
    props.pressable = false
    await flush()
    move(180)
    tick(200)
    assert.equal(state.press.value, 0)
    assert.equal(state.pull.value, 0)
    assert.equal(state.finger.value, null)
})

test('进度条首帧无布局可松手，再次按下补测，迟到的旧原点不移动读数', async t => {
    const { state, start, move, tick, end, box } = await fixture(t)
    const late = Promise.withResolvers()
    state.rail.value = { getBoundingClientRectAsync: () => late.promise }
    await flush()
    start()
    move(115)
    tick(160)
    assert.equal(state.length.value, 0)
    assert.equal(state.finger.value, null)
    assert.equal(state.tension.value, 0)
    end(115)
    tick(200)
    assert.equal(state.press.value, 0)
    state.rail.value.getBoundingClientRectAsync = async () => box
    start()
    move(105)
    await flush()
    assert.equal(state.finger.value, 75)
    assert.equal(state.pull.value, 3.75)
    late.resolve({ ...box, left: 0 })
    await flush()
    assert.equal(state.finger.value, 75)
    assert.equal(state.pull.value, 3.75)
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
    assert.equal(state.finger.value, 115)
    assert.equal(state.pull.value, 6)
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
    assert.equal(state.pull.value, 3)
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
    tick(200)
    assert.equal(observing, 0)
    assert.equal(state.press.value, 0)
    assert.equal(state.finger.value, null)
})

test('Web 进度条忽略触摸合成的鼠标事件，窗口松手、失焦和卸载后停止跟踪', async t => {
    const original = globalThis.window
    const host = new EventTarget()
    host.matchMedia = () => ({ matches: false, addEventListener() {} })
    globalThis.window = host
    t.after(() => {
        if (original == null) delete globalThis.window
        else globalThis.window = original
    })
    const { state, unmount, start, end, tick } = await fixture(t, {}, new Set(['WEB']))
    // 按下事件来自触区，之后的事件来自窗口。
    function mouse(name, clientX, button = 0) {
        const event = Object.assign(new Event(name), { clientX, clientY: 10, button })
        if (name === 'mousedown') state.mouseDown(event)
        else host.dispatchEvent(event)
    }
    start()
    end(80)
    mouse('mousedown', 80)
    tick(720)
    assert.equal(state.press.value, 0)
    mouse('mousedown', 80, 2)
    assert.equal(state.finger.value, null)
    for (const finish of ['mouseup', 'blur', 'unmount']) {
        mouse('mousedown', 85)
        tick(160)
        mouse('mousemove', 350)
        assert.equal(state.finger.value, 320)
        assert.ok(state.pull.value > 0)
        if (finish === 'unmount') unmount()
        else mouse(finish, 350)
        tick(200)
        mouse('mousemove', 200)
        assert.equal(state.pull.value, 0)
        assert.equal(state.finger.value, null)
    }
})
