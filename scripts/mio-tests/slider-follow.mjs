import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, queuePostFlushCb, watch } from 'vue'
import { frameClock } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'

const web = new Set(['WEB'])
const { attachFollow: pointer } = await import(mioSource('shared/mio/motion/gesture/follow.ts', web))
const { attachFollow: script } = await import(mioSource('shared/mio/motion/gesture/follow.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const { linkSliderPipe } = await import(mioSource('components/mio-slider/core/pipe.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))

function node() {
    const listeners = {}, writes = []
    const style = {
        getPropertyValue: key => style[key] ?? '', getPropertyPriority: () => '',
        setProperty(key, value) { style[key] = value; writes.push(value) }
    }
    return {
        style, listeners, writes,
        get px() { return parseFloat(style.transform.split('(')[1]) },
        addEventListener(key, fn) { listeners[key] = fn },
        removeEventListener(key, fn) { assert.equal(listeners[key], fn); delete listeners[key] }
    }
}

// 直接挂载共用跟手视图，让真实的 props 更新和 Vue 调度决定何时同步。
async function followView(t, platform, thumbOnly = true) {
    let mounted
    const order = []
    const follow = { axis: 'x', thumbOnly, revision: 1, length: 300, position: 180 }
    const driver = { path: platform, sync(plan) { order.push(plan.position); return true }, dispose() {} }
    const view = await mount(t, 'shared/mio/follow-view.uvue', { follow, areaStyle: {}, trackStyle: {}, thumbStyle: {} },
        { onMounted(fn) { mounted = fn }, nativeMotion: { attachFollow: () => driver } }, {},
        new Set(['APP', 'APP-' + platform.toUpperCase()]))
    function refs() {
        for (const name of ['area', 'thumb', 'fill']) view.state[name].value = node()
    }
    return { ...view, mounted, refs, order }
}

test('Android 滑块逐帧在渲染前同步，开关和其他端保留原来的时序', async t => {
    for (const [platform, thumbOnly] of [['android', true], ['android', false], ['ios', true], ['harmony', true]]) {
        const view = await followView(t, platform, thumbOnly)
        view.refs()
        await view.mounted()
        const early = platform === 'android' && thumbOnly
        for (const position of [140, 110, 90, 80]) {
            view.props.follow = { ...view.props.follow, position }
            queuePostFlushCb(() => view.order.push('post'))
            await nextTick()
            assert.deepEqual(view.order.splice(0), early ? [position, 'post'] : ['post', position])
        }
    }
})

test('iOS 滑块冷启动等候迟到的节点，卸载后不重连，仍缺节点才回退', async t => {
    for (const outcome of ['ready', 'gone', 'missing']) {
        const view = await followView(t, 'ios')
        const pending = view.mounted()
        assert.deepEqual(view.events, [])
        if (outcome === 'gone') view.unmount()
        if (outcome !== 'missing') view.refs()
        await pending
        if (outcome === 'ready') assert.deepEqual(view.events.map(e => e[0]), ['path', 'driver'])
        if (outcome === 'gone') assert.deepEqual(view.events, [['driver', null]])
        if (outcome === 'missing') assert.deepEqual(view.events, [['sample', { phase: 'unavailable', revision: 1 }]])
    }
})

async function fixture(t, mode, props = {}, kind = 'slider', targets) {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const vertical = !!props.vertical
    let hide
    const area = node(), win = node(), thumb = node(), fill = node(), messages = []
    const box = { left: 0, top: 0, width: kind === 'switch' ? 63 : vertical ? 44 : 344, height: vertical ? 344 : 44 }
    let reads = 0
    const document = Object.assign(node(), { defaultView: win })
    area.ownerDocument = document
    win.PointerEvent = class {}
    area.setPointerCapture = id => { area.capture = id }
    area.releasePointerCapture = () => { area.capture = null }
    area.hasPointerCapture = id => area.capture === id
    area.getBoundingClientRect = () => { reads++; return box }
    area.getBoundingClientRectAsync = async () => area.getBoundingClientRect()
    // 挂载真实控件，事件替身只代替平台输入，不改数轴、读数、形变和提交。
    const control = await mount(t, kind, { modelValue: kind === 'slider' ? 60 : undefined, haptic: false, ...props }, {
        onPageHide(fn) { hide = fn }, onPageShow() {}
    }, {}, targets)
    const { state, events } = control
    if (kind === 'slider') state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 22, top: 22,
        width: vertical ? 4 : box.width - 44, height: vertical ? box.height - 44 : 4 }) }
    await flush()
    assert.equal(state.viewActive.value, true)
    const attach = mode === 'web' ? pointer : targets
        ? (await import(mioSource('shared/mio/motion/gesture/follow.ts', targets))).attachFollow : script
    const driver = attach(area, thumb, fill, state.viewPlan.value, message => {
        messages.push(message)
        state.onViewSample(message)
    })
    assert.equal(driver.path, mode)
    const off = watch(state.viewPlan, plan => assert.equal(driver.sync(plan), true), { flush: 'post' })
    t.after(() => { off(); driver.dispose() })
    async function send(kind, main, cross = 0, id = 1) {
        const p = { identifier: id, clientX: 22 + (vertical ? cross : main), clientY: 22 + (vertical ? main : cross) }
        if (mode === 'web') {
            const phase = { start: 'down', end: 'up' }[kind] ?? kind
            area.listeners['pointer' + phase]({ ...p, pointerId: id, button: 0, isPrimary: true,
                cancelable: true, preventDefault() {} })
        } else {
            area.listeners['touch' + kind]({ touches: ['end', 'cancel'].includes(kind) ? [] : [p],
                changedTouches: [p], preventDefault() {} })
        }
        await nextTick()
    }
    async function frames(n) {
        for (let i = 0; i < n; i++) { t.mock.timers.tick(16); await nextTick() }
    }
    return { ...control, area, thumb, fill, box, win, hide, send, frames, messages, driver, off, reads: () => reads,
        emitted: name => events.filter(e => e[0] === name).map(e => e[1]) }
}

test('Android 滑块缺少原生插件时，末次坐标小幅回偏仍沿原方向滑行', async t => {
    const f = await fixture(t, 'script', { modelValue: undefined }, 'slider', new Set(['APP', 'APP-ANDROID']))
    await f.send('start', 0)
    await f.frames(1)
    await f.send('move', 24)
    t.mock.timers.tick(6)
    await f.send('end', 21)
    const last = f.messages.at(-1)
    assert.equal(last.phase, 'release')
    assert.equal(last.position, 21)
    assert.ok(last.speed > 0)
    assert.equal(last.age, 6)
    await f.frames(50)
    assert.ok(f.state.values.value[0] > 7)
    assert.deepEqual(f.emitted('change'), [f.state.values.value[0]])
})

test('Android 快甩保留轨内数字，持续按住等读数联动就绪再交接', async t => {
    const f = await fixture(t, 'script', { valueFormatter: x => x + '%' }, 'slider', new Set(['APP', 'APP-ANDROID']))
    const { state } = f
    state.setDriver(f.driver)
    await f.send('start', 180)
    await f.frames(6)
    await f.send('move', 195)
    assert.equal(state.readouts.value[0].text, '65%')
    assert.equal(state.pipeView.value, null)
    await f.send('end', 195)
    for (let i = 0; i < 30; i++) {
        await f.frames(1)
        assert.equal(state.pipeView.value, null)
    }
    await f.send('start', f.thumb.px)
    await f.frames(12)
    assert.ok(state.pipe.value)
    assert.equal(state.readouts.value[0].text, state.pipe.value.label.text)
    state.pipeLinked.value = true
    assert.deepEqual(state.readouts.value, [])
    const key = state.pipeKey.value
    await f.send('end', f.thumb.px)
    await f.frames(30)
    assert.equal(state.pipe.value, null)
    assert.equal(state.pipeKey.value, key)
    assert.equal(state.motionPipe.value, true)
    f.props.showValue = false
    await nextTick()
    assert.equal(state.pipeView.value, null)
})

test('鸿蒙 Vapor 先排字再展开，收起后下一帧卸载，重复按住仍走相同时序', async t => {
    const f = await fixture(t, 'script', { valueFormatter: x => x + '%' }, 'slider', new Set(['APP', 'APP-HARMONY']))
    const { state } = f
    const rest = state.viewTrack.value.height
    state.setDriver(f.driver)
    for (let n = 0; n < 3; n++) {
        await f.send('start', 180)
        assert.equal(state.viewTrack.value.height, rest)
        assert.equal(state.pipe.value.label.text, '60%')
        assert.equal(state.readoutOpacity.value, 0)
        const key = state.pipeKey.value
        await f.frames(12)
        assert.equal(state.viewTrack.value.height, '28px')
        assert.equal(state.readoutOpacity.value, 1)
        await f.send('end', 180)
        let hidden = 0
        for (let i = 0; i < 24; i++) {
            await f.frames(1)
            assert.equal(state.pipeKey.value, key)
            if (state.viewTrack.value.height === rest) break
            if (state.press.value <= 0.45) {
                hidden++
                assert.equal(state.readoutOpacity.value, 0)
            }
        }
        assert.ok(hidden > 0)
        assert.equal(state.viewTrack.value.height, rest)
        assert.equal(state.readoutOpacity.value, 0)
        await f.frames(1)
        assert.equal(state.pipeView.value, null)
    }
})

for (const mode of ['web', 'script']) {
    test(mode + ' 正式音量在同档内连续推字，回拉、停手吸附和快速折返共用原手势', async t => {
        const f = await fixture(t, mode, { valueFormatter: x => x + '%' })
        const { state } = f
        state.setDriver(f.driver)
        await f.send('start', 180)
        await f.frames(12)
        assert.equal(state.pipe.value.label.text, '60%')
        assert.deepEqual(state.readouts.value, [])
        const ports = Array.from({ length: 4 }, node), cells = Array.from({ length: 16 }, node)
        const { clock, advance, frames } = frameClock()
        const fx = createMotionEngine({ driver: 'script' }, undefined, clock)
        const link = linkSliderPipe(fx, { ports, cells }, state.pipe.value, assert.fail)
        const close = (value, expected) => assert.ok(Math.abs(value - expected) < .001, value + ' != ' + expected)
        const x = () => parseFloat(ports[0].style.transform.split('(')[1])
        const move = async pos => {
            await f.send('move', pos)
            f.props.modelValue = state.values.value[0]
            await nextTick()
        }
        // 场景求值会检查节点是否连接，借此区分跳过整次求值与仅跳过样式写入。
        let checks = 0
        Object.defineProperty(ports[0], 'isConnected', { get() { checks++; return true } })
        for (let i = 1; i <= 120; i++) {
            const px = 172 - i / 2
            await move(px)
            close(f.thumb.px, px)
        }
        assert.equal(checks, 0)
        await move(54)
        const updates = f.messages.length
        const readings = new Set(), positions = new Set()
        let previousBlur = 0
        for (let px = 52; px >= 27; px -= .5) {
            await move(px)
            close(x(), 8 - (53 - px) * 1.25)
            close(f.thumb.px, px)
            const blur = Number(cells[4].style.opacity)
            close(blur + Number(cells[0].style.opacity), 1)
            assert.ok(blur >= previousBlur)
            if (x() >= 0) assert.equal(Number(cells[6].style.opacity), 0)
            previousBlur = blur
            readings.add(state.pipe.value.label.text)
            positions.add(x())
        }
        assert.deepEqual([positions.size, readings.size, f.messages.length - updates, frames.size], [51, 9, 9, 0])
        assert.ok(checks > 0)
        await move(40)
        close(x(), 8 - 13 * 1.25)
        await move(53)
        close(x(), 8)
        assert.equal(Number(cells[4].style.opacity), 0)
        await move(26.7)
        const previous = f.messages.length
        await move(26.5)
        assert.equal(f.messages.length, previous)
        close(x(), 8 - 55 * .6)
        advance(40)
        close(x(), 8 - 55 * .9)
        await move(45)
        advance(40)
        close(x(), 8 - 55)
        assert.equal(frames.size, 0)
        await move(260)
        close(x(), 8 - 55 + 13 * 1.25)
        await move(280)
        advance(12)
        await move(40)
        close(x(), 8 - 13 * 1.25)
        assert.equal(frames.size, 0)
        await move(21)
        advance(15)
        const last = x()
        link.dispose()
        await move(30)
        advance(100)
        close(x(), last)
        assert.equal(frames.size, 0)
        fx.dispose()
        await f.send('end', 30)
        await f.frames(40)
        assert.equal(state.pipe.value, null)
        assert.equal(f.emitted('change').length, 1)
    })

    test(mode + ' 普通开关整轨可点，按压变宽时滑钮与填充同步，取消后复位', async t => {
        const f = await fixture(t, mode, {}, 'switch')
        const opacity = () => Number(f.fill.style.opacity)
        assert.equal(opacity(), 0)
        await f.send('start', 33)
        await f.send('end', 33)
        await f.frames(40)
        assert.deepEqual([f.thumb.px, opacity(), f.emitted('change')], [22, 1, [true]])
        await f.send('start', 22)
        await f.frames(4)
        await f.send('move', 11)
        assert.equal(opacity(), 0.5)
        assert.ok(f.state.viewPlan.value.travel < 22)
        assert.ok(Math.abs(f.thumb.px - f.state.viewPlan.value.travel / 2) < 1e-6)
        await f.send('cancel', 11)
        await f.frames(40)
        assert.deepEqual([f.thumb.px, opacity(), f.emitted('change')], [22, 1, [true]])
        await f.send('start', 22)
        await f.send('move', -8)
        await f.send('end', -8)
        await f.frames(40)
        assert.deepEqual([f.thumb.px, opacity(), f.emitted('change')], [0, 0, [true, false]])
    })

    test(mode + ' 开关轻点后再按住，未越过拖动阈值时继续滑行，页面隐藏废弃旧触点', async t => {
        const f = await fixture(t, mode, {}, 'switch')
        await f.send('start', 0)
        await f.send('end', 0)
        await f.frames(2)
        const start = Number(f.fill.style.opacity)
        assert.ok(start > 0 && start < 1)
        await f.send('start', 8)
        await f.frames(4)
        assert.ok(Number(f.fill.style.opacity) > start)
        await f.send('move', -5)
        assert.ok(Number(f.fill.style.opacity) < 0.5)
        f.hide()
        await nextTick()
        await f.send('end', -6)
        await f.frames(40)
        assert.deepEqual([f.thumb.px, Number(f.fill.style.opacity), f.emitted('change')], [22, 1, [true]])
    })

    test(mode + ' 正式音量 120 次半像素运动只有 20 次跨档，连续位置和填充保持同步', async t => {
        const f = await fixture(t, mode)
        await f.send('start', 180)
        await f.frames(12)
        assert.equal(f.state.readouts.value[0].text, '60')
        await f.send('move', 174)
        f.props.modelValue = 58
        await nextTick()
        const count = f.messages.length
        const plan = f.state.viewPlan.value
        for (let i = 1; i <= 120; i++) {
            const x = 174 - Math.min(i, 120 - i) / 2
            await f.send('move', x)
            f.props.modelValue = f.state.values.value[0]
            await nextTick()
            assert.equal(f.thumb.px, x)
            assert.equal(f.fill.px, x - 300)
            assert.equal(f.state.viewPlan.value, plan)
        }
        assert.equal(f.reads(), 1)
        assert.equal(f.messages.length - count, 20)
        assert.equal(f.emitted('update:modelValue').length, 21)
        assert.equal(f.state.readouts.value[0].text, '58')
        await f.send('end', 174)
        await f.frames(40)
        assert.deepEqual([f.emitted('drag-start'), f.emitted('drag-end'), f.emitted('change')], [[60], [58], [58]])
        assert.equal(f.state.press.value, 0)
        f.off()
        f.driver.dispose()
        assert.deepEqual([f.area.listeners, f.win.listeners], [{}, {}])
    })

    test(mode + ' 空轨点选、途中抓取、垂直让位和外部写回均由同一组件确认', async t => {
        const f = await fixture(t, mode)
        await f.send('start', 180)
        await f.send('move', 184, 18)
        await f.send('end', 192, 18)
        await f.frames(20)
        assert.deepEqual(f.events, [])
        await f.send('start', 60)
        const tap = f.send('end', 60)
        f.props.modelValue = 20
        await tap
        await f.frames(3)
        const point = f.thumb.px
        assert.ok(point > 60 && point < 180)
        await f.send('start', point + 8)
        await f.send('move', point + 20)
        assert.ok(Math.abs(f.thumb.px - point - 12) < 1e-6)
        f.props.modelValue = 75
        await f.frames(1)
        await f.send('move', 250)
        await f.send('end', 250)
        await f.frames(24)
        assert.equal(f.thumb.px, 225)
        assert.deepEqual(f.emitted('change'), [20])
        assert.equal(f.state.dragging.value, false)
    })

    test(mode + ' 越界折返后系统取消和页面隐藏恢复初值，不补发选择', async t => {
        const f = await fixture(t, mode)
        for (const action of ['cancel', 'hide']) {
            await f.send('start', 180)
            await f.send('move', 350)
            assert.equal(f.thumb.px, 300)
            assert.equal(f.fill.px, 0)
            assert.ok(f.state.stretch.value > 0)
            await f.send('move', 261)
            assert.equal(f.state.stretch.value, 0)
            if (action === 'cancel') await f.send('cancel', 261)
            else f.hide()
            await f.frames(30)
            assert.equal(f.thumb.px, 180)
            assert.equal(f.fill.px, -120)
            assert.equal(f.state.press.value, 0)
        }
        assert.deepEqual(f.emitted('change'), [])
        assert.deepEqual(f.emitted('drag-end'), [60, 60])
        await f.send('start', 180, 0, 2)
        await f.send('move', 168, 0, 2)
        await f.send('end', 195, 0, 1)
        assert.equal(f.state.dragging.value, true)
        assert.equal(f.thumb.px, 168)
        await f.send('cancel', 168, 0, 2)
        await f.frames(20)
        assert.equal(f.thumb.px, 180)
        assert.deepEqual(f.emitted('change'), [])
    })

    test(mode + ' 纵向、反向、粗档和同档松手，回位完成前重抓不中断连续位置', async t => {
        const f = await fixture(t, mode, { step: 10, vertical: true })
        assert.equal(f.thumb.px, 120)
        await f.send('start', 120)
        await f.frames(10)
        await f.send('move', 131)
        assert.equal(f.thumb.px, 131)
        assert.equal(f.fill.px, 131)
        assert.deepEqual(f.emitted('update:modelValue'), [])
        await f.send('end', 131)
        await f.frames(2)
        const x = f.thumb.px
        assert.ok(x > 120 && x < 131)
        await f.send('start', x)
        await f.send('move', x + 9)
        assert.ok(Math.abs(f.thumb.px - x - 9) < 1e-8)
        await f.send('cancel', x + 9)
        await f.frames(30)
        assert.equal(f.thumb.px, 120)
        assert.deepEqual(f.emitted('change'), [])
    })

    test(mode + ' 拖动中收窄并移动控件，抓取偏移随新原点修正', async t => {
        const f = await fixture(t, mode, { modelValue: 0 })
        await f.send('start', 10)
        await f.send('move', 50)
        assert.equal(f.thumb.px, 40)
        Object.assign(f.box, { width: 144, left: 20 })
        f.props.rootStyle = { width: '50%' }
        await flush()
        await f.send('move', 90)
        assert.equal(f.thumb.px, 60)
        assert.equal(f.fill.px, -40)
        f.props.modelValue = 60
        await f.send('end', 90)
        await f.frames(25)
        assert.deepEqual(f.emitted('change'), [60])
    })
}

test('长文案 Motion 慢拖只改边缘字的样式，两端折返复用字位', async t => {
    const f = await fixture(t, 'script', { valueFormatter: x => '耳机媒体音量 ' + x + '%' })
    f.state.setDriver(f.driver)
    await f.send('start', 180)
    await f.frames(12)
    const options = f.state.pipe.value
    const { capacity, span, cells: glyphs } = options.label
    // 空格只保留排版宽度。六个汉字、三个数字位和百分号共十个字位。
    assert.equal(capacity, 10)
    assert.equal(glyphs.map(g => g.char).join(''), '耳机媒体音量60%')
    assert.ok(glyphs[6].offset - glyphs[5].offset > glyphs[1].offset - glyphs[0].offset)
    const cells = Array.from({ length: capacity * 4 }, node)
    const ports = Array.from({ length: 4 }, node)
    const { clock, frames, advance } = frameClock()
    const fx = createMotionEngine({ driver: 'script' }, undefined, clock)
    const pipe = linkSliderPipe(fx, { ports, cells }, options, assert.fail)
    const reach = span + 16 - options.inset
    const far = [cells[8], cells[capacity + 8]]
    const writes = () => far.map(cell => cell.writes.length)
    const before = writes()
    const measured = () => cells.map(c => c.writes.length)
    const initial = measured()
    for (let i = 0; i < 51; i++) await f.send('move', reach - i * .5)
    const delta = measured().map((n, i) => n - initial[i])
    // 第一个字越过管口后第四个字才参与缩放，虚化区和进位预留字位不用跟随扩展。
    assert.ok(delta[3] > 0)
    assert.equal(delta[capacity + 3], 0)
    for (const i of [4, 5, 6, 7, 8, 9]) {
        for (let layer = 0; layer < 4; layer++) assert.equal(delta[layer * capacity + i], 0)
    }
    assert.deepEqual(writes(), before)
    assert.equal(+cells[capacity].style.opacity, 1)
    assert.equal(+far[1].style.opacity, 0)
    assert.equal(frames.size, 0)
    await f.send('move', 180)
    assert.equal(+cells[capacity].style.opacity, 0)
    await f.send('move', 0)
    advance(100)
    // 从右侧推动更窄的百分比，% 到达边缘时第四个可见字“量”仍是原尺寸。
    const edge = 300 - reach + ((span + 16) / 2 - glyphs[8].offset) / 1.25
    await f.send('move', edge)
    assert.equal(+cells[3 * capacity + 8].style.opacity, 1)
    assert.match(cells[2 * capacity + 5].style.transform, /scale\(1, 1\)/)
    assert.doesNotMatch(cells[2 * capacity + 6].style.transform, /scale\(1, 1\)/)
    assert.equal(+cells[3 * capacity].style.opacity, 0)
    pipe.dispose()
    fx.dispose()
    assert.equal(frames.size, 0)
})

test('竖向读数沿实际 Y 坐标连续移动，方向反转不影响挤压', async t => {
    const f = await fixture(t, 'script', { vertical: true, valueFormatter: x => x + '%' })
    f.state.setDriver(f.driver)
    await f.send('start', 120)
    await f.frames(12)
    const options = f.state.pipe.value
    assert.equal(options.label.rotate, true)
    const ports = Array.from({ length: 4 }, node), cells = Array.from({ length: 16 }, node)
    const fx = createMotionEngine({ driver: 'script' }, undefined, frameClock().clock)
    const link = linkSliderPipe(fx, { ports, cells }, options, assert.fail)
    const y = () => parseFloat(ports[0].style.transform.split(',')[1])
    await f.send('move', 40)
    const updates = f.messages.length
    assert.equal(ports[0].px, 0)
    const before = y()
    assert.ok(Math.abs(before - (8 - (options.label.span + 16 - options.inset - 40) * 1.25)) < .001)
    await f.send('move', 39.5)
    assert.ok(Math.abs(y() - before + .625) < .001)
    assert.equal(f.messages.length, updates)
    link.dispose()
    fx.dispose()
    await f.send('cancel', 39.5)
    await f.frames(30)
    assert.equal(f.state.pipe.value, null)
})

test('吸附中从两位数变为三位数，只调整字距，不重挂管道', async t => {
    const f = await fixture(t, 'script')
    f.state.setDriver(f.driver)
    await f.send('start', 180)
    await f.frames(12)
    const { clock, advance } = frameClock()
    const fx = createMotionEngine({ driver: 'script' }, undefined, clock)
    const ports = Array.from({ length: 4 }, node), cells = Array.from({ length: 16 }, node)
    const link = linkSliderPipe(fx, { ports, cells }, f.state.pipe.value, assert.fail)
    const key = f.state.pipeKey.value
    await f.send('move', 15)
    advance(80)
    await f.send('move', 297)
    advance(20)
    assert.equal(f.state.pipe.value.label.text, '99')
    const before = ports[0].px
    assert.ok(before > 8 - 42 * .4 && before < 8)
    await f.send('move', 300)
    assert.equal(f.state.pipe.value.label.text, '100')
    assert.equal(f.state.pipeKey.value, key)
    link.resize(f.state.pipe.value.label.cells)
    assert.equal(ports[0].px, before)
    advance(60)
    assert.equal(ports[0].px, 8)
    link.dispose()
    fx.dispose()
    await f.send('end', 300)
})

for (const path of ['ios', 'android', 'harmony']) test(path + ' 原生联动按最新触点启动，失去来源后释放并恢复组件读数', async t => {
    const f = await fixture(t, 'script', { valueFormatter: x => x + '%' })
    const { state } = f
    state.setDriver({ path, id: 'live' })
    await f.send('start', 180)
    await f.frames(12)
    await f.send('move', 26.7)
    let detached = 0, commands = 0, broken = false, snap
    const fx = createMotionEngine({}, { path, attachScene(_, plan) {
        assert.equal(plan.follow.id, 'live')
        assert.ok(Math.abs(plan.inputs[plan.follow.index] - 26.7) < 1e-6)
        return {
            path, read: () => ({ revision: commands, followPosition: 26.5, positions: plan.inputs.map(() => 0),
                events: [true, false, true, false] }),
            update(revision, tracks) {
                commands = revision
                snap = tracks.find(track => track.direction)
                return !broken
            },
            dispose() { detached++ }
        }
    } }, frameClock().clock)
    const nodes = { ports: Array.from({ length: 4 }, node), cells: Array.from({ length: 16 }, node) }
    const pipe = linkSliderPipe(fx, nodes, state.pipe.value, () => { state.pipeFailed.value = true })
    state.pipeLinked.value = true
    assert.equal(commands, 1)
    assert.deepEqual([snap.value, snap.spans[0].from, snap.spans[0].to, snap.duration], [.6, .6, 1, 80])
    assert.equal(state.motionPipe.value, true)
    broken = true
    pipe.resize([{ offset: -10 }, { offset: 0 }, { offset: 10 }])
    assert.equal(detached, 1)
    assert.equal(state.motionPipe.value, false)
    assert.equal(state.readouts.value[0].text, '9%')
    pipe.dispose()
    fx.dispose()
    assert.equal(detached, 1)
})

test('iOS 跟手桥接清除暂存节点，过滤旧轮次及卸载后的迟到消息', () => {
    const area = node(), thumb = node(), fill = node(), plan = { revision: 3 }
    const samples = [], prepared = [], stopped = []
    let accepted = false, callback, id
    const bridge = createBridge({
        listenMotionScenes(fn) { callback = fn },
        prepareMotionNode(key, item) { prepared.push(item); return true },
        attachMotionFollow(key, host, data) {
            assert.equal(host, area)
            assert.deepEqual(JSON.parse(data), plan)
            id = key
            return accepted
        },
        syncMotionFollow(key, data) { return key === id && JSON.parse(data).revision === 4 },
        stopMotion(key) { stopped.push(key) }
    })
    const attach = () => bridge.attachFollow(area, thumb, fill, plan, sample => samples.push(sample))
    assert.equal(attach(), null)
    assert.deepEqual(prepared, [thumb, fill])
    assert.deepEqual(stopped, [id])
    const previous = id
    accepted = true
    const driver = attach()
    const sample = { revision: 3, phase: 'move', position: 25, raw: 25, length: 100, speed: .5, age: 0 }
    callback(previous, '{}')
    callback(id, JSON.stringify(sample))
    assert.equal(driver.sync({ revision: 4 }), true)
    callback(id, JSON.stringify({ ...sample, phase: 'release' }))
    callback(id, JSON.stringify({ ...sample, revision: 4, length: 0 }))
    driver.dispose()
    callback(id, JSON.stringify({ ...sample, revision: 4, phase: 'release' }))
    assert.deepEqual(samples, [sample, { revision: 4, phase: 'unavailable' }])
    assert.deepEqual(stopped, [previous, id])
    assert.equal(createBridge({}).attachFollow(area, thumb, fill, plan, () => {}), null)
})

test('读数节点复用时按需连接，隐藏即停止，下一次从新位置与新字数开始', async t => {
    const calls = []
    const pipe = { driver: { id: 'live' }, position: 60, label: { capacity: 4, cells: [{}], height: 12, span: 15 } }
    const { state, props, unmount } = await mount(t, 'components/mio-slider/parts/value-pipe.uvue',
        { pipe, active: true, startColor: '#fff', endColor: '#fff', opacity: 1, breadth: 32 }, {
            createMotion: () => ({ dispose() { calls.push('destroy') } }),
            linkSliderPipe(_, nodes, current) {
                calls.push([current.position, current.label.cells.length])
                return { dispose() { calls.push('off') }, resize(n) { calls.push(n) } }
            }
        })
    state.cells.value = Array.from({ length: 16 }, node)
    await flush()
    props.active = false
    await nextTick()
    assert.equal(state.ready.value, false)
    props.pipe = { ...pipe, position: 97, label: { ...pipe.label, cells: [{}, {}, {}] } }
    await nextTick()
    assert.deepEqual(calls, [[60, 1], 'off'])
    props.active = true
    await nextTick()
    assert.equal(state.ready.value, true)
    unmount()
    assert.deepEqual(calls, [[60, 1], 'off', [97, 3], 'off', 'destroy'])
})

test('Android Vapor 卸载读数时先清空 pipe，旧联动不再收到空字位数', async t => {
    const changes = []
    let disposed = 0
    const pipe = { driver: { id: 'android' }, label: { capacity: 4, cells: [{}], height: 12, span: 15 } }
    const { state, props, unmount } = await mount(t, 'components/mio-slider/parts/value-pipe.uvue',
        { pipe, active: true, startColor: '#fff', endColor: '#fff', opacity: 1, breadth: 32 },
        { createMotion: () => ({ dispose() {} }), linkSliderPipe: () => ({
            resize(n) { changes.push(n.length) }, dispose() { disposed++ }
        }) }, {}, new Set(['APP', 'APP-ANDROID']))
    state.cells.value = Array.from({ length: 16 }, node)
    await flush()
    assert.equal(state.ready.value, true)
    props.pipe.label.cells = [{}, {}]
    await nextTick()
    // 模拟 Vapor 卸载插槽时的中间值，Vue 开发模式会提示必填属性为空。
    const warn = t.mock.method(console, 'warn', message => assert.match(message, /Invalid prop.*"pipe"/))
    props.pipe = null
    await nextTick()
    warn.mock.restore()
    unmount()
    assert.deepEqual(changes, [2])
    assert.equal(disposed, 1)
})
