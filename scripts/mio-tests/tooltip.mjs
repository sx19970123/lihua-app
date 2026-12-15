import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, ref } from 'vue'
import { mount } from './runtime.mjs'

// 运行真实 setup，窗口、锚点、内容尺寸和页面生命周期由用例控制。
async function fixture(t, input = {}, slots = {}, targets) {
    const original = uni.getWindowInfo
    uni.getWindowInfo = () => targets?.has('WEB')
        ? { windowWidth: 360, windowHeight: 750, windowTop: 44, windowBottom: 50, screenHeight: 844 }
        : { windowWidth: 360, windowHeight: 750, screenHeight: 750 }
    t.after(() => { uni.getWindowInfo = original })
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
    let hide, show, scroll, count = 0, sizeCount = 0
    const { state, events, props, unmount } = await mount(t, 'tooltip', {
        content: '提示', ...input
    }, {
        useFormFactor: () => ({ events: ref(0) }),
        onPageHide(fn) { hide = fn },
        onPageShow(fn) { show = fn },
        onPageScroll(fn) { scroll = fn }
    }, slots, targets)
    const anchor = { left: 120, top: 500, width: 40, height: 40 }
    const frame = { left: 0, top: 0, width: 60, height: 30 }
    state.anchor.value = { getBoundingClientRectAsync() { count++; return { ...anchor } } }
    state.frame.value = { getBoundingClientRectAsync() { sizeCount++; return { ...frame } } }
    await flush()
    return { state, events, props, unmount, anchor, frame, hide, show, scroll, reads: () => count, sizeReads: () => sizeCount }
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

for (const controlled of [false, true]) test(`Tooltip 横竖屏切换只更新位置，保留${controlled ? '受控' : '非受控'}提示`, async t => {
    const { state, events, anchor } = await fixture(t, controlled ? { visible: true } : { duration: 0 })
    if (!controlled) {
        state.click()
        await flush()
    }
    events.length = 0
    uni.getWindowInfo = () => ({ windowWidth: 750, windowHeight: 360, screenHeight: 360 })
    Object.assign(anchor, { left: 260, top: 200 })
    state.refresh()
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

test('Tooltip fixed 离屏时立即隐藏，不在视口原点淡出，重新入屏后正常显示', async t => {
    const { state, scroll, anchor, events } = await fixture(t, { visible: true, position: 'fixed', closeOnScroll: false })
    const before = state.position.value.transform
    anchor.top = -100
    scroll()
    await flush()
    assert.equal(state.plan.value, null)
    assert.equal(state.position.value.transform, before)
    assert.deepEqual(state.motion.value, { opacity: 0, transitionDuration: '0ms' })
    anchor.top = 420
    scroll()
    await flush()
    assert.equal(state.position.value.transform, 'translate(110px, 376px)')
    assert.deepEqual(state.motion.value, { opacity: 1, transitionDuration: '120ms' })
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide', 'show', 'layout'])
})

test('Tooltip 淡出未结束就重新显示，延续原来的一次展示', async t => {
    const { state, props, events } = await fixture(t, { visible: true })
    props.visible = false
    await flush()
    t.mock.timers.tick(48)
    props.visible = true
    await flush()
    t.mock.timers.tick(120)
    assert.equal(state.shown.value, true)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
    props.visible = false
    await flush()
    t.mock.timers.tick(120)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide'])
})

for (const cancel of [true, false]) test(`Tooltip 淡出期间重开量测延迟，${cancel ? '再关闭仍通知隐藏' : '退场完成后才重新显示'}`, async t => {
    const { state, props, events, anchor } = await fixture(t, { visible: true, position: 'fixed' })
    const before = state.position.value.transform
    const tip = state.tipStyle.value
    props.visible = false
    await flush()
    t.mock.timers.tick(48)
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
    t.mock.timers.tick(72)
    await flush()
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide'])
    release({ ...anchor })
    await flush()
    assert.equal(state.shown.value, !cancel)
    assert.deepEqual(events.map(([name]) => name), cancel ? ['show', 'layout', 'hide'] : ['show', 'layout', 'hide', 'show', 'layout'])
})

test('Tooltip 原位提示抬升同级视图，退场完成后恢复原层级', async t => {
    const { state, props } = await fixture(t, { visible: false })
    assert.equal(state.hostStyle.value.zIndex, undefined)
    props.visible = true
    await flush()
    const level = state.layerStyle.value.zIndex
    assert.ok(level > 0)
    assert.equal(state.hostStyle.value.zIndex, level)
    props.visible = false
    await flush()
    assert.equal(state.hostStyle.value.zIndex, level)
    t.mock.timers.tick(150)
    await flush()
    assert.equal(state.hostStyle.value.zIndex, undefined)
})

test('Tooltip 只在气泡层淡入淡出，切换动画不重播，关闭动画后立即卸载', async t => {
    const { state, props, events } = await fixture(t, { visible: true })
    assert.equal(state.layerStyle.value.opacity, undefined)
    assert.deepEqual(state.motion.value, { opacity: 1, transitionDuration: '120ms' })
    props.animated = false
    await flush()
    assert.deepEqual(state.motion.value, { opacity: 1, transitionDuration: '0ms' })
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
    props.visible = false
    await flush()
    assert.equal(state.rendered.value, false)
    props.animated = true
    props.visible = true
    await flush()
    props.visible = false
    await flush()
    assert.deepEqual(state.motion.value, { opacity: 0, transitionDuration: '120ms' })
    t.mock.timers.tick(119)
    assert.equal(state.rendered.value, true)
    t.mock.timers.tick(1)
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide', 'show', 'layout', 'hide'])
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
