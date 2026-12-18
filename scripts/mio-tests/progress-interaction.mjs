import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { mount } from './runtime.mjs'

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
    t.mock.method(performance, 'now', () => Date.now())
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
        move(x, y) {
            const event = touch(x, y)
            state.touchMove(event)
            return event.prevented
        },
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

test('常驻粗轨左右轻点即松手，读数从当前管口穿到远端，填充保持原值', async t => {
    const { state, start, end, tick, events } = await fixture(t, { thick: true })
    const sides = () => state.readouts.value.map(item => item.side)
    assert.deepEqual(sides(), ['start'])
    for (const [x, destination] of [[40, 'end'], [220, 'start']]) {
        start(x)
        end(x)
        assert.equal(state.finger.value, null)
        tick(64)
        assert.deepEqual(sides(), ['start', 'end'])
        for (const item of state.readouts.value) {
            assert.equal(item.text, '42%')
            assert.ok(item.style.opacity < 1)
            assert.deepEqual(item.glyphs.map(g => g.style.transform), item.fillGlyphs.map(g => g.style.transform))
        }
        tick(128)
        assert.deepEqual(sides(), [destination])
        assert.equal(state.readouts.value[0].style.opacity, 1)
        assert.equal(state.layers.value[1].style.width, '42%')
    }
    assert.deepEqual(events, [])
})

test('常驻粗轨连续轻点同侧不重启穿梭，反向轻点衔接当前画面', async t => {
    const { state, start, end, tick } = await fixture(t, { thick: true })
    const left = () => parseFloat(state.readouts.value[0].style.left)
    const origin = left()
    start(40)
    end(40)
    tick(64)
    const first = left()
    assert.ok(first < origin)
    start(40)
    assert.equal(left(), first)
    end(40)
    tick(32)
    assert.ok(left() < first)
    tick(96)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['end'])
    start(220)
    end(220)
    tick(64)
    const halfway = left()
    assert.ok(halfway < origin)
    start(40)
    assert.ok(Math.abs(left() - halfway) < 1e-6)
    end(40)
    tick(32)
    assert.ok(left() < halfway)
    tick(160)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['end'])
})

test('普通细轨展开时直接显示远端读数，关闭按压的粗轨轻点保持原位', async t => {
    const { state, props, start, end, tick } = await fixture(t)
    const sides = () => state.readouts.value.map(item => item.side)
    start(40)
    tick(96)
    assert.deepEqual(sides(), ['end'])
    end(40)
    tick(200)
    assert.deepEqual(sides(), [])
    props.thick = true
    props.pressable = false
    await flush()
    const resting = state.readouts.value
    const x = resting[0].side === 'start' ? 40 : 220
    start(x)
    tick(64)
    assert.deepEqual(state.readouts.value, resting)
    end(x)
    tick(200)
    assert.deepEqual(state.readouts.value, resting)
})

test('默认进度条横滑后折返穿过起点，纵向漂移不收起读数', async t => {
    const { state, start, move, end, tick, events } = await fixture(t)
    start()
    assert.equal(move(130, 13), true)
    tick(160)
    for (const [x, y] of [[80, 18], [55, 48], [105, 52]]) {
        assert.equal(move(x, y), true)
        tick(200)
        assert.equal(state.finger.value, x - 30)
        assert.equal(state.press.value, 1)
        assert.equal(Math.sign(state.pull.value), Math.sign(x - 80))
        assert.ok(state.readouts.value.length > 0)
        assert.equal(state.layers.value[1].style.width, '42%')
    }
    end(105)
    tick(200)
    assert.equal(state.breadth.value, 4)
    assert.deepEqual(events, [])
})

test('默认进度条横滑松手后重新判方向，起手纵滚或斜向等距时让出', async t => {
    const { state, start, move, end, tick } = await fixture(t)
    start()
    move(100)
    end(100)
    for (const x of [83, 90]) {
        start()
        tick(160)
        assert.equal(move(85, 10), false)
        assert.equal(state.press.value, 1)
        assert.equal(move(x, 20), false)
        assert.equal(state.finger.value, null)
        assert.equal(move(150), false)
        tick(200)
        assert.equal(state.press.value, 0)
        assert.equal(state.pull.value, 0)
        end(150)
    }
})

test('App 只阻止已锁定横拖的首指滚动，第二指单独移动时保留默认行为', async t => {
    const { state, start, move, end } = await fixture(t, {}, new Set(['APP', 'APP-ANDROID']))
    start()
    assert.equal(move(86, 13), true)
    const extra = touch(160, 10, 0)
    extra.touches.unshift(touch(86).touches[0])
    state.touchStart(extra)
    state.touchMove(extra)
    assert.equal(extra.prevented, false)
    assert.equal(state.finger.value, 56)
    const unknown = { ...extra, changedTouches: [] }
    state.touchMove(unknown)
    assert.equal(unknown.prevented, false)
    const first = touch(60, 40)
    first.touches.push(extra.changedTouches[0])
    state.touchMove(first)
    assert.equal(first.prevented, true)
    assert.equal(state.finger.value, 30)
    state.touchEnd({ ...extra, touches: [first.touches[0]] })
    const single = { ...touch(64), changedTouches: [] }
    state.touchMove(single)
    assert.equal(single.prevented, true)
    assert.equal(state.finger.value, 34)
    end(64)
    assert.equal(move(90), false)
})

test('进度条只跟踪首指，其他触点结束不打断，系统取消时复位', async t => {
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
    assert.equal(move(100), false)
    assert.ok(state.pull.value > 0)
    move(101, 48)
    assert.equal(state.finger.value, 71)
    state.touchEnd({ type: 'touchcancel', touches: [], changedTouches: [] })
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
    const { state, unmount, start, move, end, tick } = await fixture(t, {}, new Set(['WEB']))
    // 按下事件来自触区，之后的事件来自窗口。
    function mouse(name, clientX, button = 0) {
        const event = Object.assign(new Event(name), { clientX, clientY: 10, button })
        if (name === 'mousedown') state.mouseDown(event)
        else host.dispatchEvent(event)
    }
    start()
    assert.equal(move(115), false)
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

test('iOS 渐变进度条拉伸和回弹时固定原图，浅底只铺到内圆头后面，文字不随颜色缩放', async t => {
    const color = 'linear-gradient(to right, blue, purple)'
    const { state, box, start, move, end, tick } = await fixture(t, {
        color, value: 76, trackColor: '#D9D4F8', thick: true, valueFormatter: () => '剩余 24 GB'
    })
    box.width = 300.375
    start(100)
    await flush()
    const initial = state.gradientStyle.value
    const check = () => {
        const paint = state.gradientStyle.value
        assert.equal(paint.width, initial.width)
        assert.equal(paint.height, initial.height)
        const [, x, y] = paint.transform.match(/^scale\(([^,]+),\s*([^)]+)\)$/)
        const track = state.trackStyle.value
        const width = box.width - parseFloat(track.left) - parseFloat(track.right)
        const height = parseFloat(track.height)
        const [base, fill] = state.layers.value
        assert.equal(fill.style.width, '76%')
        assert.equal(fill.style.borderTopLeftRadius, '0px')
        assert.equal(fill.style.borderBottomRightRadius, height / 2 + 'px')
        assert.equal(fill.style.top, '-0.5px')
        assert.equal(fill.style.bottom, '-0.5px')
        assert.equal(paint.left, '-0.5px')
        assert.equal(paint.top, '-0.5px')
        assert.ok(Math.abs(parseFloat(paint.width) * Number(x) - width * .76 - 1) < 1e-6)
        assert.ok(Math.abs(parseFloat(paint.height) * Number(y) - height - 2) < 1e-6)
        assert.equal(track.backgroundColor, 'transparent')
        assert.equal(state.trackTails.value.length, 1)
        const [tail] = state.trackTails.value
        assert.equal(tail.style.right, '0px')
        assert.equal(tail.style.backgroundColor, state.colors.value.track)
        assert.ok(Math.abs(parseFloat(tail.style.width) - (width * .24 + height / 2 + .5)) < 1e-6)
        assert.equal(base.plane.width, fill.plane.width)
        assert.equal(parseFloat(fill.plane.top) + parseFloat(fill.style.top), 0)
    }
    check()
    for (const dx of [7, 13, 16, 23, 32, 42, 58, 77, -105, -186]) {
        move(100 + dx)
        tick(16)
        check()
    }
    end(-86)
    for (let frame = 0; frame < 13; frame++) {
        tick(16)
        check()
    }
    assert.deepEqual(state.gradientStyle.value, initial)
})
