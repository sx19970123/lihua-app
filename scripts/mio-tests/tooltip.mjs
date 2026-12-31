import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick } from 'vue'
import { mioSource, mount } from './runtime.mjs'
import { frameClock } from './motion-view.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))

// 运行真实 setup，窗口、锚点、内容尺寸和页面生命周期由用例控制。
async function fixture(t, input = {}, slots = {}, targets) {
    const original = uni.getWindowInfo
    uni.getWindowInfo = () => targets?.has('WEB')
        ? { windowWidth: 360, windowHeight: 750, windowTop: 44, windowBottom: 50, screenHeight: 844 }
        : { windowWidth: 360, windowHeight: 750, screenHeight: 750 }
    t.after(() => { uni.getWindowInfo = original })
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const time = frameClock()
    const style = { setProperty(name, value) { this[name] = value } }
    let hide, show, scroll, resize, count = 0, sizeCount = 0
    const { state, events, props, unmount } = await mount(t, 'tooltip', {
        content: '提示', ...input
    }, {
        createMotion: () => createMotionEngine({}, undefined, time.clock),
        onResize(fn) { resize = fn },
        onPageHide(fn) { hide = fn },
        onPageShow(fn) { show = fn },
        onPageScroll(fn) { scroll = fn }
    }, slots, targets)
    const anchor = { left: 120, top: 500, width: 40, height: 40 }
    const frame = { left: 0, top: 0, width: 60, height: 30 }
    state.anchor.value = { getBoundingClientRectAsync() { count++; return { ...anchor } } }
    state.frame.value = { getBoundingClientRectAsync() { sizeCount++; return { ...frame } } }
    state.bubble.value = { style }
    await flush()
    return { state, events, props, unmount, anchor, frame, hide, show, scroll, resize, style, ...time,
        reads: () => count, sizeReads: () => sizeCount }
}

test('Tooltip 受控请求被拒绝时不展示，放行后原位显示，刷新只报告真实变化', async t => {
    const { state, events, props, anchor } = await fixture(t, { visible: false, animated: false })
    state.click()
    await flush()
    assert.deepEqual(events, [['update:visible', true]])
    props.visible = true
    await flush()
    assert.equal(state.shown.value, true)
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    assert.deepEqual(events.slice(1), [['show'], ['layout', { placement: 'top', rect: { left: 110, top: 456, width: 60, height: 36 } }]])
    state.refresh()
    await flush()
    assert.equal(events.length, 3)
    anchor.top = 400
    state.refresh()
    await flush()
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    assert.equal(events.at(-1)[1].rect.top, 356)
    props.visible = false
    await flush()
    assert.deepEqual(events.at(-1), ['hide'])
})

test('Tooltip 默认随锚点滚动，避让顶部后滚回可用区域恢复首选方向', async t => {
    const { state, anchor, events, scroll } = await fixture(t, { visible: true, trigger: 'manual' })
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    anchor.top = 12
    scroll({ scrollTop: 488 })
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.plan.value.placement, 'bottom')
    assert.equal(state.position.value.transform, 'translate(-10px, 54px)')
    anchor.top = 300
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.plan.value.placement, 'top')
    assert.equal(state.plan.value.rect.top, 256)
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout', 'layout'])
})

test('Tooltip 滚动临界点来回 1px 时不来回翻面，回切有 6px 余量，显式设置立即生效', async t => {
    const { state, props, anchor, events, scroll, sizeReads } = await fixture(t, {
        visible: true, trigger: 'manual', animated: false
    })
    const sizes = sizeReads()
    for (const [y, placement] of [[52, 'top'], [51, 'bottom'], [52, 'bottom'], [51, 'bottom'],
        [57.75, 'bottom'], [58, 'top'], [52, 'top'], [51, 'bottom'], [52, 'bottom']]) {
        anchor.top = y
        scroll({ scrollTop: 500 - y })
        t.mock.timers.tick(120)
        await flush()
        assert.equal(state.plan.value.placement, placement, '锚点距顶部 ' + y)
        assert.equal(state.plan.value.body.top, placement === 'top' ? y - 44 : y + 54)
    }
    assert.equal(sizeReads(), sizes)
    props.offset = 7
    await flush()
    assert.equal(state.plan.value.placement, 'top')
    props.placement = 'bottom'
    await flush()
    props.placement = 'top'
    await flush()
    assert.equal(state.plan.value.placement, 'top')
    assert.deepEqual(events.filter(([name]) => name !== 'layout'), [['show']])
})

test('Tooltip 临界方向只记到当前展示结束，重新打开和重新入屏按首选方向定位', async t => {
    const { state, props, anchor } = await fixture(t, { visible: true, animated: false })
    async function move(y) {
        anchor.top = y
        state.refresh()
        await flush()
        return state.plan.value?.placement
    }
    assert.equal(await move(51), 'bottom')
    assert.equal(await move(52), 'bottom')
    props.visible = false
    await flush()
    props.visible = true
    await flush()
    assert.equal(state.plan.value.placement, 'top')
    assert.equal(await move(51), 'bottom')
    assert.equal(await move(-50), undefined)
    assert.equal(await move(52), 'top')
})

test('Tooltip 父级重建等效根样式时保留临界方向，不重复量测或报告布局', async t => {
    const { state, props, anchor, events, sizeReads } = await fixture(t, {
        trigger: 'manual', animated: false, rootStyle: { borderRadius: '20px' }
    })
    anchor.top = 51
    props.visible = true
    await flush()
    anchor.top++
    state.refresh()
    await flush()
    assert.equal(state.plan.value.placement, 'bottom')
    const count = events.length, sizes = sizeReads()
    for (let i = 0; i < 10; i++) {
        props.rootStyle = { borderRadius: '20px' }
        await flush()
    }
    assert.equal(state.plan.value.placement, 'bottom')
    assert.equal(events.length, count)
    assert.equal(sizeReads(), sizes)
    props.rootStyle = { borderRadius: '22px' }
    await flush()
    assert.equal(sizeReads(), sizes + 1)
})

test('Tooltip 贴边时 layout 只包含可见箭头，隐藏时原位跟随，显式关闭不留空位', async t => {
    const { state, props, anchor, frame, events, reads } = await fixture(t, {
        trigger: 'manual', animated: false, movement: { x: 0, y: 0 }
    })
    Object.assign(anchor, { left: 10, top: 88, width: 24, height: 24 })
    frame.width = 64
    props.visible = true
    await flush()
    const count = reads()
    const original = state.plan.value.body
    for (const x of [-1, 0, -1]) {
        props.movement.x = x
        await nextTick()
        assert.equal(state.tipStyle.value != null, x === 0)
        assert.deepEqual(state.plan.value.body, original)
        assert.equal(events.at(-1)[1].rect.height, x === 0 ? 36 : 30)
    }
    props.arrow = false
    await nextTick()
    assert.equal(state.plan.value.body.top, original.top + 6)
    assert.equal(reads(), count)
    assert.deepEqual(events.filter(([name]) => name !== 'layout'), [['show']])
})

test('Tooltip fixed 按视口定位，页面滚动默认收起且不重复请求', async t => {
    const { state, scroll, events } = await fixture(t, { position: 'fixed', animated: false })
    state.click()
    await flush()
    assert.equal(state.position.value.transform, 'translate(110px, 456px)')
    scroll({ scrollTop: 30 })
    await flush()
    scroll({ scrollTop: 60 })
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events.slice(3), [['update:visible', false], ['hide']])
})

test('Tooltip fixed 可保留跟随，累计位移即时生效且滚动重测不会叠加位移', async t => {
    const { state, props, anchor, scroll, events, reads } = await fixture(t, {
        position: 'fixed', closeOnScroll: false, visible: true, movement: { x: 0, y: 0 }
    })
    const count = reads()
    props.movement.x = 20
    anchor.left += 20
    await nextTick()
    assert.equal(state.position.value.transform, 'translate(130px, 456px)')
    assert.equal(reads(), count)
    anchor.top -= 100
    scroll({ scrollTop: 100 })
    await flush()
    assert.equal(state.position.value.transform, 'translate(130px, 356px)')
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout', 'layout'])
})

test('Tooltip absolute 可选择滚动时关闭，受控状态由父级决定', async t => {
    const { state, props, events, scroll } = await fixture(t, { visible: true, closeOnScroll: true })
    scroll({ scrollTop: 20 })
    await flush()
    assert.deepEqual(events.at(-1), ['update:visible', false])
    assert.equal(state.shown.value, true)
    props.visible = false
    await flush()
    assert.equal(state.shown.value, false)
})

test('Tooltip Web 滚动时只扣一次上下栏高度，切换 fixed 后请求关闭，关闭后不再量测', async t => {
    const { window: previousWindow, Element: previousElement } = globalThis
    globalThis.window = new EventTarget()
    window.matchMedia = () => ({ matches: false, addEventListener() {} })
    globalThis.Element = class {}
    try {
        const { state, anchor, props, events, reads } = await fixture(t, {
            visible: true, trigger: 'manual', animated: false
        }, {}, new Set(['WEB']))
        anchor.top -= 100
        window.dispatchEvent(new Event('scroll'))
        await flush()
        assert.equal(state.plan.value.rect.top, 356)
        assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
        // 锚点底部恰好贴着下栏，依然可以在上方展示。
        anchor.top = 754
        window.dispatchEvent(new Event('scroll'))
        await flush()
        assert.equal(state.plan.value.rect.top, 710)
        assert.equal(state.shown.value, true)
        props.position = 'fixed'
        props.trigger = 'click'
        await flush()
        window.dispatchEvent(new Event('scroll'))
        await flush()
        assert.deepEqual(events.at(-1), ['update:visible', false])
        props.visible = false
        await flush()
        const count = reads()
        window.dispatchEvent(new Event('scroll'))
        await flush()
        assert.equal(reads(), count)
        assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout', 'layout', 'update:visible', 'hide'])
    } finally {
        if (previousWindow === undefined) delete globalThis.window
        else globalThis.window = previousWindow
        if (previousElement === undefined) delete globalThis.Element
        else globalThis.Element = previousElement
    }
})

test('Tooltip Web 重用同一锚点时，断开的观察器不得隐藏或重测新气泡', async t => {
    const sizes = [], visibility = []
    const observer = callbacks => class {
        constructor(notify) { callbacks.push(notify) }
        observe() {}
        disconnect() {}
    }
    const target = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    const mocks = { window: target, Element: class {}, UniResizeObserver: observer(sizes), IntersectionObserver: observer(visibility) }
    const previous = Object.keys(mocks).map(key => [key, globalThis[key]])
    Object.assign(globalThis, mocks)
    const { state, props, reads, sizeReads } = await fixture(t, { visible: false, animated: false }, {}, new Set(['WEB']))
    t.after(() => {
        for (const [key, prior] of previous) {
            if (prior === undefined) delete globalThis[key]
            else globalThis[key] = prior
        }
    })
    state.anchor.value = Object.assign(new Element(), state.anchor.value)
    props.visible = true
    await flush()
    props.visible = false
    await flush()
    props.visible = true
    await flush()
    const counts = [reads(), sizeReads()]
    sizes[0]()
    sizes[1]()
    visibility[0]([{ isIntersecting: false }])
    await flush()
    assert.equal(state.shown.value, true)
    assert.deepEqual([reads(), sizeReads()], counts)
    visibility[1]([{ isIntersecting: false }])
    await flush()
    assert.equal(state.shown.value, false)
})

test('Tooltip iOS 首屏在量测期间补齐导航栏高度，按最终安全区定位且只报告一次', async t => {
    const { state, props, anchor, events, reads, sizeReads } = await fixture(t, { visible: false })
    const pageBody = { top: 44 }
    state.instance.appContext.config.globalProperties.$page = { pageBody }
    uni.getWindowInfo = () => ({ windowWidth: 402, windowHeight: 768, screenHeight: 874, safeAreaInsets: { top: 62 } })
    anchor.top = 63
    const read = state.anchor.value.getBoundingClientRectAsync
    state.anchor.value.getBoundingClientRectAsync = () => {
        pageBody.top = 106
        return read()
    }
    props.visible = true
    await flush()
    assert.equal(state.plan.value.placement, 'top')
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
    assert.deepEqual([reads(), sizeReads()], [1, 1])
})

test('Tooltip 首测期间可用宽度收窄，只展示按新宽度换行后的布局', async t => {
    const { state, props, frame, events, sizeReads } = await fixture(t, { visible: false, maxWidth: 500 })
    let windowWidth = 402
    uni.getWindowInfo = () => ({ windowWidth, windowHeight: 768, screenHeight: 768 })
    const read = state.frame.value.getBoundingClientRectAsync
    state.frame.value.getBoundingClientRectAsync = () => {
        frame.width = parseFloat(state.position.value.maxWidth)
        frame.height = frame.width < 320 ? 52 : 30
        windowWidth = 320
        return read()
    }
    props.visible = true
    await flush()
    assert.equal(sizeReads(), 2)
    assert.equal(state.plan.value.body.width, 304)
    assert.equal(state.plan.value.body.height, 52)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
})

for (const controlled of [false, true]) test(`Tooltip 横竖屏切换只更新位置，保留${controlled ? '受控' : '非受控'}提示`, async t => {
    const { state, events, anchor, resize } = await fixture(t, controlled ? { visible: true } : { duration: 0 })
    if (!controlled) {
        state.click()
        await flush()
    }
    events.length = 0
    uni.getWindowInfo = () => ({ windowWidth: 750, windowHeight: 360, screenHeight: 360 })
    Object.assign(anchor, { left: 260, top: 200 })
    resize()
    await flush()
    assert.equal(state.shown.value, true)
    assert.deepEqual(events, [['layout', { placement: 'top', rect: { left: 250, top: 156, width: 60, height: 36 } }]])
})

test('Tooltip 连续改变窗口时丢弃过期量测，临时空尺寸重试期间保持原布局', async t => {
    const { state, anchor, frame, events } = await fixture(t, { visible: true, maxWidth: 500 })
    const initial = state.plan.value
    let resolveOld
    const read = state.anchor.value.getBoundingClientRectAsync
    state.anchor.value.getBoundingClientRectAsync = () => new Promise(resolve => { resolveOld = resolve })
    state.refresh()
    await flush()
    state.anchor.value.getBoundingClientRectAsync = read
    uni.getWindowInfo = () => ({ windowWidth: 750, windowHeight: 360, screenHeight: 360 })
    Object.assign(anchor, { left: 260, top: 200 })
    frame.width = 0
    state.refresh()
    await flush()
    assert.equal(state.position.value.maxWidth, '500px')
    resolveOld({ left: 10, top: 700, width: 40, height: 40 })
    await flush()
    assert.deepEqual(state.plan.value, initial)
    frame.width = 420
    t.mock.timers.tick(32)
    await flush()
    assert.equal(state.plan.value.body.width, 420)
    assert.equal(state.plan.value.body.top, 156)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout'])
})

test('Tooltip 量测恢复后取消已排队的重试，旧计时不再读取锚点或内容', async t => {
    const { state, anchor, frame, reads, sizeReads, events } = await fixture(t, { visible: true })
    anchor.width = frame.width = 0
    state.refresh()
    await flush()
    anchor.width = 44
    frame.width = 72
    state.refresh()
    await flush()
    assert.equal(state.plan.value.body.width, 72)
    const counts = [reads(), sizeReads()]
    t.mock.timers.tick(32)
    await flush()
    assert.deepEqual([reads(), sizeReads()], counts)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout'])
})

test('Tooltip fixed 离屏时立即隐藏，不在视口原点退场，重新入屏后正常显示', async t => {
    const { state, scroll, anchor, events, frames } = await fixture(t, { visible: true, position: 'fixed', closeOnScroll: false })
    const before = state.position.value.transform
    anchor.top = -100
    scroll()
    await flush()
    assert.equal(state.plan.value, null)
    assert.equal(state.position.value.transform, before)
    assert.equal(frames.size, 0)
    assert.equal(state.shown.value, false)
    anchor.top = 420
    scroll()
    await flush()
    assert.equal(state.position.value.transform, 'translate(110px, 376px)')
    assert.equal(frames.size, 1)
    assert.equal(state.shown.value, true)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide', 'show', 'layout'])
})

test('Tooltip 退场未结束就重新显示，从当前帧接续原来的一次展示', async t => {
    const { state, props, events, advance, style, frames } = await fixture(t, { visible: true })
    advance(240)
    props.visible = false
    await flush()
    advance(48)
    const pose = [style.transform, style.opacity]
    props.visible = true
    await flush()
    assert.deepEqual([style.transform, style.opacity], pose)
    advance(120)
    assert.equal(state.shown.value, true)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
    props.visible = false
    await flush()
    advance(120)
    assert.equal(frames.size, 0)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide'])
})

for (const cancel of [true, false]) test(`Tooltip 退场期间重开量测延迟，${cancel ? '再关闭仍通知隐藏' : '退场完成后才重新显示'}`, async t => {
    const { state, props, events, anchor, advance } = await fixture(t, { visible: true, position: 'fixed' })
    advance(240)
    const before = state.position.value.transform
    const tip = state.tipStyle.value
    props.visible = false
    await flush()
    advance(48)
    let release
    state.anchor.value.getBoundingClientRectAsync = () => new Promise(resolve => { release = resolve })
    props.visible = true
    await flush()
    assert.equal(state.position.value.transform, before)
    assert.equal(state.tipStyle.value, tip)
    if (cancel) {
        props.visible = false
        await flush()
    }
    advance(72)
    await flush()
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide'])
    release({ ...anchor })
    await flush()
    assert.equal(state.shown.value, !cancel)
    assert.deepEqual(events.map(([name]) => name), cancel ? ['show', 'layout', 'hide'] : ['show', 'layout', 'hide', 'show', 'layout'])
})

test('Tooltip 原位提示抬升同级视图，退场完成后恢复原层级', async t => {
    const { state, props, advance } = await fixture(t, { visible: false })
    assert.equal(state.hostStyle.value.zIndex, undefined)
    props.visible = true
    await flush()
    const level = state.layerStyle.value.zIndex
    assert.ok(level > 0)
    assert.equal(state.hostStyle.value.zIndex, level)
    props.visible = false
    await flush()
    assert.equal(state.hostStyle.value.zIndex, level)
    advance(150)
    await flush()
    assert.equal(state.hostStyle.value.zIndex, undefined)
})

test('Tooltip 只在气泡层缩放，切换动画不重播，关闭动画后立即卸载', async t => {
    const { state, props, events, advance, style, frames } = await fixture(t, { visible: true })
    assert.equal(state.layerStyle.value.opacity, undefined)
    assert.equal(style.opacity, '0')
    advance(40)
    assert.ok(Number(style.opacity) > 0 && Number(style.opacity) < 1)
    props.animated = false
    await flush()
    assert.equal(style.opacity, '1')
    assert.equal(frames.size, 0)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
    props.visible = false
    await flush()
    assert.equal(state.rendered.value, false)
    props.animated = true
    props.visible = true
    await flush()
    advance(240)
    props.visible = false
    await flush()
    advance(119)
    assert.equal(state.rendered.value, true)
    advance(1)
    assert.equal(style.opacity, '0')
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide', 'show', 'layout', 'hide'])
})

for (const [key, value] of [['animated', false], ['disabled', true], ['motion', 'essential']]) {
    test(`Tooltip 退场中切换 ${key} 立即释放节点且只通知一次`, async t => {
        const { state, events, props, advance, frames } = await fixture(t, { visible: true })
        advance(240)
        props.visible = false
        await flush()
        advance(40)
        assert.equal(state.rendered.value, true)
        props[key] = value
        await flush()
        assert.equal(state.rendered.value, false)
        assert.equal(state.hostStyle.value.zIndex, undefined)
        assert.equal(frames.size, 0)
        assert.deepEqual(events.at(-1), ['hide'])
        advance(300)
        assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide'])
    })
}

/** 用写到实际节点的变换推算尖端位置，验证整条轨迹而非只比较起终值。 */
function readPose(style, pivotX, pivotY) {
    const [x, y, , sx, sy] = style.transform.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g).map(Number)
    assert.equal(sx, sy)
    assert.ok(Math.abs(x + pivotX * sx - pivotX) < .001)
    assert.ok(Math.abs(y + pivotY * sy - pivotY) < .001)
    return { scale: sx, opacity: Number(style.opacity) }
}

for (const [placement, x, y] of [['top', 0, 21], ['bottom', 0, -21], ['left', 36, 0], ['right', -36, 0]]) {
    test('Tooltip ' + placement + ' 尖端在回弹和收起全程保持不动，量测和布局不逐帧更新', async t => {
        const { props, style, frames, reads, sizeReads, advance, events } = await fixture(t, { visible: true, placement })
        const counts = [reads(), sizeReads()]
        const pose = () => readPose(style, x, y)
        assert.deepEqual(pose(), { scale: .25, opacity: 0 })
        advance(48)
        assert.ok(pose().scale > .25 && pose().scale < 1)
        advance(115.2)
        assert.deepEqual(pose(), { scale: 1.03, opacity: 1 })
        advance(44)
        assert.ok(pose().scale > 1 && pose().scale < 1.03)
        advance(32.8)
        assert.deepEqual(pose(), { scale: 1, opacity: 1 })
        assert.equal(frames.size, 0)
        props.visible = false
        await flush()
        advance(60)
        assert.ok(pose().scale < 1 && pose().scale > .72)
        advance(60)
        assert.deepEqual(pose(), { scale: .72, opacity: 0 })
        assert.equal(frames.size, 0)
        assert.deepEqual([reads(), sizeReads()], counts)
        assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide'])
    })
}

test('Tooltip 贴边缩放采用偏心箭头，原位平移不打断，换边后直接定位', async t => {
    const { state, props, anchor, frame, style, frames, advance, events } = await fixture(t)
    anchor.left = 20
    frame.width = 160
    props.visible = true
    await flush()
    assert.equal(state.plan.value.arrowCenter, 32)
    advance(35)
    const start = readPose(style, -48, 21)
    anchor.top -= 20
    state.refresh()
    await flush()
    assert.deepEqual(readPose(style, -48, 21), start)
    assert.equal(frames.size, 1)
    anchor.top = 10
    state.refresh()
    await flush()
    assert.equal(state.plan.value.placement, 'bottom')
    assert.deepEqual(readPose(style, -48, -21), { scale: 1, opacity: 1 })
    assert.equal(frames.size, 0)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout', 'layout'])
})

test('Tooltip 居中移动时小数像素的计算误差不提前结束回弹', async t => {
    const { state, props, anchor, frame, style, frames, advance } = await fixture(t, { movement: { x: 0, y: 0 } })
    anchor.left = 78
    frame.width = 69.3
    state.click()
    await flush()
    advance(32)
    const start = readPose(style, 0, 21)
    props.movement.x = .7
    await flush()
    assert.equal(frames.size, 1)
    assert.deepEqual(readPose(style, 0, 21), start)
})

test('Tooltip 刚开始展开就关闭不放大，换边重开时保持大小和透明度并对准新尖端', async t => {
    const { props, style, advance, events } = await fixture(t, { visible: true })
    advance(24)
    const first = readPose(style, 0, 21)
    props.visible = false
    await flush()
    advance(55)
    const exit = readPose(style, 0, 21)
    assert.ok(exit.scale < first.scale && exit.opacity < first.opacity)
    props.placement = 'right'
    props.visible = true
    await flush()
    assert.deepEqual(readPose(style, -36, 0), exit)
    advance(63)
    assert.ok(readPose(style, -36, 0).scale > exit.scale)
    advance(180)
    assert.deepEqual(readPose(style, -36, 0), { scale: 1, opacity: 1 })
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout'])
})

for (const variant of [{ arrow: false }, { glass: { enabled: true } }]) {
    test('Tooltip ' + (variant.glass ? '玻璃' : '隐藏箭头') + ' 贴边从锚点投影展开，不预留箭头高度', async t => {
        const { state, anchor, frame, props, style, advance } = await fixture(t, { ...variant, offset: 0 })
        anchor.left = 8
        frame.width = 150
        props.visible = true
        await flush()
        assert.equal(state.tipStyle.value, null)
        assert.equal(state.plan.value.rect.top, 470)
        advance(30)
        assert.ok(readPose(style, -55, 15).scale < 1)
    })
}

test('Tooltip 节点不可写时立即落位并正常关闭，下一轮可重新播放', async t => {
    const { state, props, frames, advance, events } = await fixture(t)
    const node = state.bubble.value
    state.bubble.value = { style: { setProperty() { throw new Error('节点已脱离') } } }
    props.visible = true
    await flush()
    assert.match(state.fallbackStyle.value, /opacity:1/)
    assert.equal(frames.size, 0)
    props.visible = false
    await flush()
    assert.equal(state.rendered.value, false)
    state.bubble.value = node
    props.visible = true
    await flush()
    assert.equal(state.fallbackStyle.value, '')
    assert.equal(frames.size, 1)
    advance(240)
    assert.equal(frames.size, 0)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide', 'show', 'layout'])
})

test('Tooltip 静止常驻时降低量测频率，滚动后及时校正，关闭后停止读取', async t => {
    const { state, props, anchor, scroll, reads, sizeReads } = await fixture(t, {
        visible: true, trigger: 'manual', animated: false
    })
    const start = reads(), sizes = sizeReads()
    for (let i = 0; i < 50; i++) {
        t.mock.timers.tick(120)
        await flush()
    }
    assert.equal(reads() - start, 11)
    assert.equal(sizeReads(), sizes)
    anchor.top = 12
    scroll()
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.plan.value.placement, 'bottom')
    props.visible = false
    await flush()
    const closed = reads()
    t.mock.timers.tick(3000)
    await flush()
    assert.equal(reads(), closed)
})

test('Tooltip 切换四向箭头时尖端朝向锚点，换色跟随外壳且无需重新量测', async t => {
    const { state, props, reads, sizeReads } = await fixture(t, { visible: true })
    const counts = [reads(), sizeReads()]
    const initialColor = state.tipStyle.value.color
    for (const [side, glyph] of [['top', '\ue900'], ['right', '\ue901'], ['bottom', '\ue902'], ['left', '\ue903']]) {
        props.placement = side
        await flush()
        assert.equal(state.tipGlyph.value, glyph)
    }
    props.color = 'primary'
    await flush()
    assert.notEqual(state.tipStyle.value.color, initialColor)
    assert.equal(state.tipStyle.value.color, state.surfaceStyle.value.backgroundColor)
    assert.deepEqual([reads(), sizeReads()], counts)
    props.arrow = false
    await flush()
    assert.equal(state.tipStyle.value, null)
})

test('Tooltip 大圆角胶囊在短边用弧形根部，长边和恢复默认圆角时用平直根部', async t => {
    const { state, props, frame } = await fixture(t, { visible: true, placement: 'left', rootStyle: { borderRadius: '20px' } })
    assert.equal(state.tipGlyph.value, '\ue907')
    props.placement = 'top'
    await flush()
    assert.equal(state.tipGlyph.value, '\ue900')
    frame.width = frame.height
    state.refresh()
    await flush()
    for (const [side, glyph] of [['top', '\ue904'], ['right', '\ue905'], ['bottom', '\ue906'], ['left', '\ue907']]) {
        props.placement = side
        await flush()
        assert.equal(state.tipGlyph.value, glyph)
    }
    props.rootStyle = 'border-radius: 20%'
    await flush()
    assert.equal(state.tipGlyph.value, '\ue903')
    props.rootStyle = 'border-radius: 50%'
    await flush()
    assert.equal(state.tipGlyph.value, '\ue907')
    props.rootStyle = undefined
    await flush()
    assert.equal(state.tipGlyph.value, '\ue903')
})

test('Tooltip 微信端向左显示时原位跟随滚动，切换方向不重复显隐', async t => {
    const { state, anchor, props, events } = await fixture(t, {
        visible: true, placement: 'left'
    }, {}, new Set(['MP-WEIXIN']))
    assert.equal(state.position.value.transform, 'translate(-74px, 5px)')
    anchor.top = 400
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.plan.value.rect.top, 405)
    assert.equal(state.position.value.transform, 'translate(-74px, 5px)')
    props.placement = 'top'
    await flush()
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'layout', 'layout'])
})

test('Tooltip 无尺寸观察器时移动不逐帧读取锚点，文案变化主动量取气泡', async t => {
    const { state, props, frame, events, reads, sizeReads } = await fixture(t, {
        visible: true, trigger: 'manual', movement: { x: 10, y: 50 }
    })
    const start = reads()
    const initialSizes = sizeReads()
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    for (let i = 0; i < 20; i++) {
        props.movement.x++
        await nextTick()
    }
    assert.equal(state.plan.value.rect.left, 130)
    assert.equal(sizeReads(), initialSizes)
    assert.equal(state.position.value.transform, 'translate(-10px, -44px)')
    props.content = '数值变宽了'
    frame.width = 100
    await flush()
    assert.equal(state.position.value.transform, 'translate(-30px, -44px)')
    assert.equal(sizeReads(), initialSizes + 1)
    props.movement.x = -108
    await flush()
    assert.equal(state.plan.value.body.left, 8)
    assert.equal(reads(), start)
    assert.equal(events.filter(([name]) => name === 'show').length, 1)
    props.placement = 'bottom'
    await flush()
    assert.equal(state.plan.value.placement, 'bottom')
})

test('Tooltip iOS 移动时同宽文案只更新位置，气泡实际变宽后重新量测', async t => {
    const previous = globalThis.UniResizeObserver
    const observers = new Map()
    globalThis.UniResizeObserver = class {
        constructor(callback) { this.callback = callback }
        observe(el) { this.el = el; observers.set(el, this.callback) }
        disconnect() { observers.delete(this.el) }
    }
    t.after(() => {
        if (previous) globalThis.UniResizeObserver = previous
        else delete globalThis.UniResizeObserver
    })
    const { state, props, frame, events, reads, sizeReads, unmount } = await fixture(t, {
        trigger: 'manual', visible: true, movement: { x: 0, y: 0 }, content: '10%'
    })
    const anchors = reads(), sizes = sizeReads()
    const position = state.position.value, arrow = state.tipStyle.value, layer = state.layerStyle.value
    events.length = 0
    for (let i = 1; i <= 20; i++) {
        props.movement.x = i
        props.content = (10 + i) + '%'
        await flush()
    }
    assert.equal(reads(), anchors)
    assert.equal(sizeReads(), sizes)
    assert.equal(state.position.value, position)
    assert.equal(state.tipStyle.value, arrow)
    assert.equal(state.layerStyle.value, layer)
    assert.equal(events.filter(([name]) => name === 'layout').length, 20)
    assert.equal(events.at(-1)[1].rect.left, 130)
    frame.width = 80
    props.content = '100%'
    observers.get(state.frame.value)()
    await flush()
    assert.equal(sizeReads(), sizes + 1)
    assert.equal(events.at(-1)[1].rect.width, 80)
    assert.notEqual(state.tipStyle.value.left, arrow.left)
    assert.equal(state.position.value.transform, 'translate(-20px, -44px)')
    props.movement = undefined
    props.content = '普通文案'
    await flush()
    assert.equal(sizeReads(), sizes + 2)
    unmount()
    assert.equal(observers.size, 0)
})

test('Tooltip 测量中取消，旧结果迟到不能覆盖重开后的布局', async t => {
    const { state, events } = await fixture(t)
    let release
    state.anchor.value = { getBoundingClientRectAsync: () => new Promise(resolve => { release = resolve }) }
    state.click()
    await flush()
    state.click()
    await flush()
    assert.equal(state.rendered.value, false)
    assert.equal(events.some(([e]) => e === 'show' || e === 'hide'), false)
    state.anchor.value = { getBoundingClientRectAsync: () => ({ left: 190, top: 250, width: 40, height: 40 }) }
    state.click()
    await flush()
    release({ left: 10, top: 10, width: 30, height: 30 })
    await flush()
    assert.equal(state.plan.value.rect.left, 180)
    assert.equal(events.filter(([e]) => e === 'show').length, 1)
})

test('Tooltip 同一轮关开保留最后一次点击意图，显示中的气泡不闪退', async t => {
    const { state, events, advance } = await fixture(t, { duration: 0 })
    state.click()
    await flush()
    advance(240)
    state.click()
    state.click()
    await flush()
    assert.equal(state.shown.value, true)
    assert.equal(state.tipStyle.value != null, true)
    assert.deepEqual(events.map(([name]) => name), ['update:visible', 'show', 'layout', 'update:visible', 'update:visible'])
})

test('Tooltip 多次开合后页面隐藏和卸载均作废滚动回调及量测任务', async t => {
    const { state, props, scroll, reads, sizeReads, hide, show, unmount, events, frames, advance } =
        await fixture(t, { position: 'fixed', visible: true, duration: 0 })
    for (let i = 0; i < 10; i++) {
        props.visible = false
        await flush()
        advance(120)
        assert.equal(frames.size, 0)
        props.visible = true
        await flush()
        assert.equal(frames.size, 1)
    }
    hide()
    await flush()
    async function quiet() {
        const before = [reads(), sizeReads(), events.length]
        scroll()
        t.mock.timers.tick(3000)
        advance(3000)
        await flush()
        assert.equal(frames.size, 0)
        assert.deepEqual([reads(), sizeReads(), events.length], before)
    }
    await quiet()
    show()
    await flush()
    assert.equal(state.shown.value, true)
    unmount()
    await quiet()
})

test('Tooltip 页面隐藏清理计时，恢复时仅按受控值显示，禁用和卸载不遗留动画', async t => {
    const { state, events, hide, show, props, unmount } = await fixture(t, { visible: true })
    hide()
    await flush()
    t.mock.timers.tick(3000)
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events.map(([e]) => e), ['show', 'layout', 'hide'])
    show()
    await flush()
    assert.equal(state.shown.value, true)
    props.disabled = true
    await flush()
    assert.equal(state.rendered.value, false)
    props.disabled = false
    await flush()
    props.visible = false
    await flush()
    assert.equal(state.rendered.value, true)
    unmount()
    const count = events.length
    t.mock.timers.tick(3000)
    assert.equal(events.length, count)
})

test('Tooltip 无内容不挂空壳，插槽可以独立显示，玻璃和普通模式可动态切换', async t => {
    const { props, state } = await fixture(t, { visible: true, content: '', glass: { enabled: true } })
    assert.equal(state.rendered.value, false)
    props.content = '玻璃'
    await flush()
    assert.equal(state.shown.value, true)
    assert.equal(state.tipStyle.value, null)
    props.glass.enabled = false
    props.rootStyle = { padding: '12px' }
    await flush()
    assert.ok(state.tipStyle.value)
    assert.equal(state.surfaceStyle.value.padding, '12px')
    props.rootStyle = undefined
    await flush()
    assert.equal(state.surfaceStyle.value.padding, undefined)
})

test('Tooltip 微信端可单独展示默认插槽，玻璃回退且箭头保留', async t => {
    const { state } = await fixture(t, { visible: true, content: '', glass: { enabled: true } },
        { default: () => '插槽' }, new Set(['MP-WEIXIN']))
    assert.equal(state.shown.value, true)
    assert.ok(state.tipStyle.value)
})

test('Tooltip 锚点滚出屏幕后清除本地打开状态，滚回不重开', async t => {
    const { state, anchor, events, reads } = await fixture(t)
    state.click()
    await flush()
    anchor.top = -100
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.rendered.value, false)
    const count = reads()
    anchor.top = 500
    t.mock.timers.tick(3000)
    await flush()
    assert.equal(reads(), count)
    assert.deepEqual(events.map(([e]) => e), ['update:visible', 'show', 'layout', 'hide'])
})

test('Tooltip 容器滚动后校正跟随位置，手动常驻允许移出后再次进入', async t => {
    const { state, anchor, props, reads } = await fixture(t, {
        trigger: 'manual', visible: true, movement: { x: 0, y: 0 }
    })
    const start = reads()
    for (let i = 1; i <= 5; i++) {
        props.movement.x = i * 10
        anchor.left += 10
        await nextTick()
        t.mock.timers.tick(120)
        await flush()
    }
    assert.equal(reads(), start)
    anchor.top = -100
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.shown.value, false)
    anchor.top = 12
    t.mock.timers.tick(120)
    await flush()
    assert.equal(state.plan.value.placement, 'bottom')
    assert.equal(state.plan.value.body.top, 66)
    assert.equal(state.shown.value, true)
})
