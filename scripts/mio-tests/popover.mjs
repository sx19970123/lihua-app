// 使用组件真实的布局、动画和开合流程，只提供宿主窗口、节点几何和帧时钟。
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, h, provide, proxyRefs, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { placePopover } = await import(mioSource('components/mio-popover/core/popover-layout.ts'))
const { readPopoverArea } = await import(mioSource('components/mio-popover/core/popover-window.ts'))
const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
const { motionFrame, previewFrame } = await import(mioSource('components/mio-popover/core/popover-motion.ts'))
const { createPreviewSlide } = await import(mioSource('shared/mio/popover/slide.ts'))
const { POPOVER_SCROLLABLE_KEY, usePopoverScrollable } = await import(mioSource('shared/mio/popover/menu.ts'))

// 锁定体验目标，布局和点击用例都按同一入场时刻检查。
const peakMs = 160
const enterMs = 250

// 创建页面逻辑像素坐标下的矩形。
function box(left, top, width, height) {
    return { left, top, width, height }
}

test('弹出层优先向下、向上，再选左右，缩放原点始终朝向按钮', () => {
    const area = box(8, 8, 374, 484)
    const panel = box(0, 0, 180, 240)
    assert.deepEqual(placePopover(area, box(340, 20, 40, 40), panel),
        { ...box(200, 68, 180, 240), scrollable: false, originX: 160, originY: 0 })
    assert.deepEqual(placePopover(area, box(0, 440, 40, 40), panel),
        { ...box(8, 192, 180, 240), scrollable: false, originX: 16, originY: 240 })
    assert.deepEqual(placePopover(area, box(20, 230, 40, 40), panel),
        { ...box(68, 130, 180, 240), scrollable: false, originX: 0, originY: 120 })
    assert.deepEqual(placePopover(area, box(330, 230, 40, 40), panel),
        { ...box(142, 130, 180, 240), scrollable: false, originX: 180, originY: 120 })
})

test('向上和向下弹出时按按钮所在区域贴左、居中或贴右，空间不足时避让安全区', () => {
    const area = box(32, 8, 420, 492)
    const panel = box(0, 0, 180, 120)
    for (const [y, top] of [[40, 88], [424, 296]]) {
        for (const [x, left, originX] of [[68, 68, 24], [200, 134, 90], [344, 212, 156]]) {
            const placement = placePopover(area, box(x, y, 48, 40), panel)
            assert.deepEqual(placement, { ...box(left, top, 180, 120), scrollable: false, originX, originY: y < top ? 0 : 120 })
        }
    }
    const wide = box(0, 0, 398, 120)
    assert.equal(placePopover(area, box(68, 40, 48, 40), wide).left, 54)
    assert.equal(placePopover(area, box(344, 40, 48, 40), wide).left, 32)
})

test('超长内容限制在按钮一侧，超宽内容不越界，屏外按钮和无效尺寸不显示', () => {
    const area = box(8, 8, 374, 484)
    const panel = box(0, 0, 500, 920)
    assert.deepEqual(placePopover(area, box(170, 230, 50, 40), panel),
        { ...box(8, 278, 374, 214), scrollable: true, originX: 187, originY: 0 })
    assert.equal(placePopover(area, box(0, -90, 50, 40), panel), null)
    assert.equal(placePopover(area, box(0, 70, NaN, 40), panel), null)
})

test('弹出层的底部避让只扣除覆盖在页面上的安全区和悬浮栏', t => {
    const original = uni.getWindowInfo
    uni.getWindowInfo = () => ({ screenHeight: 844, safeAreaInsets: { top: 44, bottom: 34 } })
    t.after(() => { uni.getWindowInfo = original })
    const page = { pageBody: { top: 88 }, safeAreaInsets: { bottom: 34 } }
    assert.deepEqual(readPopoverArea(box(0, 0, 390, 672), page), box(8, 8, 374, 656))
    page.safeAreaInsets.bottom = 84
    assert.deepEqual(readPopoverArea(box(0, 0, 390, 756), page), box(8, 8, 374, 656))
})

test('弹出层先显底色再显内容，展开持续减速，轻微放大后平滑回落', () => {
    const start = { scale: 0.37, opacity: 0, content: 0 }
    const at30 = motionFrame(true, start, 30)
    assert.ok(at30.opacity > 0)
    assert.equal(at30.content, 0)
    assert.equal(motionFrame(true, start, 120).content, 1)
    // 等间隔观察缩放增量，避免快展开与过冲衔接时再次加速。
    let previous = start.scale, step = Infinity
    for (let ms = 8; ms <= peakMs; ms += 8) {
        const { scale } = motionFrame(true, start, ms)
        assert.ok(scale > previous && scale - previous < step, ms + 'ms')
        if (ms === 96) assert.ok(scale > 0.93 && scale < 0.95)
        step = scale - previous
        previous = scale
    }
    assert.equal(previous, 1.027)
    const midway = motionFrame(true, start, (peakMs + enterMs) / 2)
    assert.ok(Math.abs(midway.scale - 1.0135) < 1e-6)
    const end = motionFrame(true, start, enterMs)
    assert.deepEqual(end, { scale: 1, opacity: 1, content: 1 })
    assert.deepEqual(motionFrame(false, end, 110), { scale: 0.8, opacity: 0, content: 0 })
})

test('退场刚开始就重开，接续当前画面，80ms 内归位且不再过冲', () => {
    const closing = motionFrame(false, { scale: 1, opacity: 1, content: 1 }, 48)
    assert.deepEqual(motionFrame(true, closing, 0), closing)
    const halfway = motionFrame(true, closing, 40)
    assert.ok(halfway.scale > closing.scale && halfway.scale < 1)
    assert.equal(motionFrame(true, closing, 80).scale, 1)
    assert.equal(motionFrame(true, closing, peakMs).scale, 1)
})

// 用可控的异步量测和帧时钟挂载组件，页面与浮层有一段坐标偏移。
async function fixture(t, controller, targets, page) {
    const original = uni.getWindowInfo
    const raf = globalThis.requestAnimationFrame
    const cancel = globalThis.cancelAnimationFrame
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    uni.getWindowInfo = () => ({ screenHeight: 844, windowTop: 88 })
    globalThis.requestAnimationFrame = callback => setTimeout(callback, 16)
    globalThis.cancelAnimationFrame = id => clearTimeout(id)
    const events = ref(0)
    let hide, show
    const provided = new Map()
    const { state, props, unmount } = await mount(t, 'popover', { controller }, {
        getCurrentInstance: () => ({ proxy: { $page: page } }),
        onPageHide(callback) { hide = callback },
        onPageShow(callback) { show = callback },
        provide(key, value) { provided.set(key, value) },
        useFormFactor: () => ({ width: ref(390), events }),
        useBackManager() {}
    }, controller == null ? {} : { preview: () => h('view') }, targets)
    t.after(() => {
        uni.getWindowInfo = original
        globalThis.requestAnimationFrame = raf
        globalThis.cancelAnimationFrame = cancel
    })
    const rects = {
        anchor: box(40, 120, 40, 40), layer: box(0, 88, 390, 756),
        viewport: box(2, 2, 386, 752),
        body: box(2, 2, 200, 120), frame: box(0, 0, 390, 756)
    }
    const dim = []
    if (controller != null) {
        rects.dragEl = box(0, 0, 156, 188)
        rects.preview = box(0, 0, 156, 188)
        state.mask.value = { setProgress(value) { dim.push(value) } }
    }
    const style = {}
    for (const key of Object.keys(rects)) {
        state[key].value = {
            getBoundingClientRectAsync: async () => rects[key],
            style: { setProperty(name, value) { style[key + '.' + name] = value } }
        }
    }
    return { state, props, events, rects, style, hide, show, unmount, provided, dim }
}

// 新平台默认绑定样式，只有直接写元素的适配器才需要重挂补帧。
for (const [name, direct] of [
    ['APP-IOS', true], ['APP-HARMONY', true], ['WEB', true],
    ['APP-ANDROID', false], ['MP-WEIXIN', false], ['MP-OTHER', false]
]) {
    test(name + ' 弹层的样式写入方式与节点重挂策略一致', async t => {
        const targets = new Set(name.startsWith('APP-') ? ['APP', name] : [name])
        const { state, style } = await fixture(t, undefined, targets)
        const platform = state.ctx.platform
        assert.equal(platform.needsFrameSync, direct)
        platform.write({ scale: 0.75, opacity: 0.6, content: 0.4 })
        if (direct) {
            assert.equal(style['frame.transform'], 'scale(0.75)')
            assert.equal(style['body.opacity'], '0.4')
            assert.deepEqual(state.frameStyle.value, {})
        } else {
            assert.equal(state.frameStyle.value.transform, 'scale(0.75)')
            assert.equal(state.bodyStyle.value.opacity, 0.4)
            assert.deepEqual(style, {})
        }
    })
}

// 模板与组件脚本使用相同的平台分支，让断言落在真实渲染属性上。
async function renderTemplate(path, state, slots = {}, targets) {
    const { descriptor } = parse(preprocess(mioSource(path), targets))
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })
    let tree
    await renderToString(h(() => {
        tree = render(proxyRefs({ ...state, $slots: slots }), [])
        return null
    }))
    return tree
}

// 空闲时只检查定位层，菜单本身尚未挂载或已经卸载。
async function renderLayer(state, targets) {
    const tree = await renderTemplate('components/mio-popover/mio-popover.uvue', state, {}, targets)
    return tree.children.find(node => node.props?.ref === 'layer')
}

// 分别模拟手指命中全屏层、遮罩和面板。
async function renderOverlay(state, targets) {
    const layer = await renderLayer(state, targets)
    const group = layer.children.find(node => node.props?.class?.includes('mio-popover-group'))
    const frame = group.children.find(node => node.props?.ref === 'frame')
    const mask = layer.children.find(node => node.type === 'mio-mask')
    const surface = frame.children.find(node => node.type === 'popover-surface')
    const viewport = surface.children.find(node => node.props?.ref === 'viewport')
    const scroll = viewport.children.find(node => node.type === 'scroll-view')
    return { layer, group, frame, mask, surface, scroll }
}

const surfacePath = 'components/mio-popover/parts/popover-surface.uvue'

test('玻璃仅用于弹出面板，使用 regular 和按压回弹，开合中保留同一材质', async t => {
    const { state, props } = await fixture(t)
    props.glass = { enabled: true, tintColor: '#112233' }
    props.rootClass = 'outline'
    props.rootStyle = 'border-radius: 12px'
    state.open()
    await flush()
    const { surface, mask } = await renderOverlay(state)
    assert.equal(mask.props.glass, undefined)
    const shell = await mount(t, surfacePath, surface.props)
    const panel = await renderTemplate(surfacePath, shell.state)
    assert.equal(panel.type, 'glass-effect-view')
    assert.equal(panel.props['glass-style'], 'regular')
    assert.equal(panel.props.interactive, true)
    assert.equal(panel.props['tint-color'], '#112233')
    assert.match(panel.props.class, /outline/)
    assert.equal(panel.children[0].props.style.borderRadius, '12px')
    shell.props.glass = { enabled: false }
    shell.props.surfaceStyle = { borderRadius: '8px' }
    await flush()
    const changed = await renderTemplate(surfacePath, shell.state)
    assert.equal(changed.type, 'glass-effect-view')
    assert.equal(changed.children[0].props.style.borderRadius, '8px')
})

test('未启用和旧系统保留普通面板，默认玻璃或无效着色使用系统原色', async t => {
    const original = uni.getDeviceInfo
    t.after(() => { uni.getDeviceInfo = original })
    for (const [osVersion, glass, active] of [
        ['26.0', undefined, false], ['26.0', { enabled: false }, false],
        ['18.6', { enabled: true }, false], ['26.0', { enabled: true }, true],
        ['26.0', { enabled: true, tintColor: 'linear-gradient(red, blue)' }, true]
    ]) {
        uni.getDeviceInfo = () => ({ osVersion })
        const { state } = await mount(t, surfacePath, { glass, surfaceStyle: {} })
        const panel = await renderTemplate(surfacePath, state)
        assert.equal(panel.type, active ? 'glass-effect-view' : 'view')
        if (active) {
            assert.equal(Object.hasOwn(panel.props, 'tint-color'), false)
            assert.equal(panel.props['glass-style'], 'regular')
            assert.equal(panel.props.interactive, true)
        } else assert.match(panel.props.class, /mio-popover-plain/)
    }
})

test('面板内点击不关闭，点全屏空白或透明遮罩均关闭并拦截底层点击', async t => {
    const { state } = await fixture(t)
    for (const target of ['layer', 'mask']) {
        state.open()
        await flush()
        t.mock.timers.tick(360)
        const nodes = await renderOverlay(state)
        let stopped = false
        const event = { stopPropagation() { stopped = true } }
        nodes.frame.props.onClick(event)
        assert.equal(stopped, true)
        assert.equal(state.ctx.phase.value, 'open')
        stopped = false
        nodes[target].props.onClick(event)
        if (target === 'layer') assert.equal(stopped, true)
        assert.equal(state.ctx.phase.value, 'leaving', target)
        t.mock.timers.tick(120)
        assert.equal(state.rendered.value, false)
    }
})

test('弹出层定位包含描边，退场中重开沿用当前缩放，窗口改变重新定位，退场结束再卸载', async t => {
    const { state, events, rects, style } = await fixture(t)
    assert.equal(state.rendered.value, false)
    state.toggle()
    await flush()
    assert.deepEqual(state.ctx.placement.value, { ...box(40, 80, 204, 124), scrollable: false, originX: 20, originY: 0 })
    t.mock.timers.tick(100)
    state.close()
    t.mock.timers.tick(48)
    const partial = style['frame.transform']
    state.open()
    assert.equal(style['frame.transform'], partial)
    t.mock.timers.tick(360)
    assert.equal(state.ctx.phase.value, 'open')
    rects.anchor.top = 780
    events.value++
    await flush()
    assert.equal(state.ctx.placement.value.top, 560)
    state.close()
    t.mock.timers.tick(80)
    assert.equal(state.rendered.value, true)
    t.mock.timers.tick(40)
    assert.equal(state.rendered.value, false)
})

test('晚回的量测不影响下一次打开，页面隐藏、量测超时及卸载均释放浮层', async t => {
    const { state, rects, hide, show, unmount } = await fixture(t)
    const late = Promise.withResolvers()
    rects.body = late.promise
    state.open()
    await flush()
    state.close()
    rects.body = box(0, 0, 150, 80)
    state.open()
    await flush()
    late.resolve(box(0, 0, 99, 99))
    await flush()
    assert.equal(state.ctx.placement.value.width, 154)
    hide()
    assert.equal(state.rendered.value, false)
    show()
    rects.body = new Promise(() => {})
    state.open()
    await flush()
    t.mock.timers.tick(1300)
    assert.equal(state.rendered.value, false)
    rects.body = box(0, 0, 150, 80)
    state.open()
    await flush()
    unmount()
    t.mock.timers.tick(400)
    assert.equal(state.rendered.value, false)
})

test('横屏下先扣安全区与描边，再按换行后的高度定位', async t => {
    const { state } = await fixture(t)
    uni.getWindowInfo = () => ({ screenHeight: 844, windowTop: 88, safeAreaInsets: { left: 32, right: 32 } })
    state.body.value.getBoundingClientRectAsync = async () => state.contentBounds.value.maxWidth === '306px'
        ? box(0, 0, 306, 140) : box(0, 0, 372, 100)
    state.open()
    await flush()
    assert.equal(state.ctx.placement.value.left, 40)
    assert.equal(state.ctx.placement.value.width, 310)
    assert.equal(state.ctx.placement.value.height, 144)
})

test('按钮菜单宽度扣除窗口边距和描边，窗口变宽后回到指定值，省略时恢复内容定宽', async t => {
    const { state, rects, props, events } = await fixture(t)
    props.contentWidth = 216
    rects.layer = box(0, 88, 190, 756)
    state.body.value.getBoundingClientRectAsync = async () => box(0, 0, parseFloat(state.contentBounds.value.width ?? '125'), 156)
    await flush()
    state.open()
    await flush()
    assert.equal(state.contentBounds.value.width, '170px')
    assert.equal(state.ctx.placement.value.width, 174)
    t.mock.timers.tick(416)
    rects.layer = box(0, 88, 390, 756)
    events.value++
    await flush()
    assert.equal(state.contentBounds.value.width, '216px')
    assert.equal(state.ctx.placement.value.width, 220)
    props.contentWidth = undefined
    await flush()
    assert.deepEqual(state.contentBounds.value, { maxWidth: '370px' })
    assert.equal(state.ctx.placement.value.width, 129)
})

test('初次量测失败可以重试，面板外观切换可分别还原', async t => {
    const { state, rects, props } = await fixture(t)
    const original = rects.body
    rects.body = null
    state.open()
    await flush()
    assert.equal(state.ctx.phase.value, 'measuring')
    rects.body = original
    t.mock.timers.tick(25)
    await flush()
    assert.equal(state.ctx.phase.value, 'entering')
    t.mock.timers.tick(360)
    props.rootClass = 'outline'
    props.rootStyle = { borderRadius: '8px' }
    await flush()
    assert.equal(state.surfaceStyle.value.borderRadius, '8px')
    props.rootClass = undefined
    await flush()
    assert.equal(state.surfaceStyle.value.borderRadius, '8px')
    props.rootStyle = undefined
    await flush()
    assert.deepEqual(state.surfaceStyle.value, {})
    assert.equal(state.ctx.phase.value, 'open')
})

// 检查模板实际传给滚动容器的模式，同时核对后代读到的状态。
async function expectScroll(host, enabled) {
    const { scroll } = await renderOverlay(host.state)
    assert.equal(scroll.props.direction, enabled ? 'vertical' : 'none')
    assert.equal(scroll.props.bounces, enabled)
    assert.equal(scroll.props['show-scrollbar'], enabled)
    assert.equal(host.provided.get(POPOVER_SCROLLABLE_KEY).value, enabled)
    return scroll.props
}

test('弹出层按最终可用高度启用滚动与回弹，换行、描边和窗口变化均参与判断', async t => {
    const host = await fixture(t)
    const { state, rects, events } = host
    // 竖向可用 668px，描边占 4px。宽内容无法改到侧边。
    rects.body = box(0, 0, 340, 664)
    state.open()
    await flush()
    await expectScroll(host, false)
    t.mock.timers.tick(360)
    rects.body.height++
    state.refresh()
    await flush()
    await expectScroll(host, true)
    rects.layer.height += 100
    events.value++
    await flush()
    await expectScroll(host, false)
    state.body.value.getBoundingClientRectAsync = async () =>
        state.contentBounds.value.maxWidth === '286px' ? box(0, 0, 286, 900) : box(0, 0, 340, 665)
    rects.layer.width = 306
    events.value++
    await flush()
    await expectScroll(host, true)
})

test('首指按下后滚动模式保持不变，忽略其他手指，松开或取消应用最新尺寸', async t => {
    const host = await fixture(t)
    const { state, rects } = host
    state.open()
    await flush()
    t.mock.timers.tick(360)
    const first = { identifier: -1 }
    const other = { identifier: 0 }
    const short = await expectScroll(host, false)
    short.onTouchstart({ touches: [first], changedTouches: [first] })
    rects.body.height = 1000
    state.refresh()
    await flush()
    short.onTouchstart({ touches: [first, other], changedTouches: [other] })
    short.onTouchend({ touches: [first], changedTouches: [other] })
    short.onTouchcancel({ touches: [first], changedTouches: [other] })
    await expectScroll(host, false)
    short.onTouchend({ touches: [], changedTouches: [first] })
    const long = await expectScroll(host, true)
    long.onTouchstart({ touches: [other], changedTouches: [other] })
    rects.body.height = 120
    state.refresh()
    await flush()
    await expectScroll(host, true)
    long.onTouchcancel({ touches: [], changedTouches: [] })
    await expectScroll(host, false)
})

test('弹出层在触摸中收起后重新量测，旧手势和上次滚动状态均不保留', async t => {
    const host = await fixture(t)
    const { state, rects, hide } = host
    rects.body.height = 1100
    state.open()
    await flush()
    const long = await expectScroll(host, true)
    long.onTouchstart({ touches: [{ identifier: 0 }], changedTouches: [] })
    hide()
    host.show()
    rects.body.height = 90
    state.open()
    await flush()
    const short = await expectScroll(host, false)
    short.onTouchstart({ touches: [{ identifier: 1 }], changedTouches: [] })
    state.close()
    t.mock.timers.tick(120)
    rects.body.height = 1100
    state.open()
    await flush()
    await expectScroll(host, true)
})

test('插槽内容共享弹出层的滚动权限，独立使用时不占用滚动手势', async t => {
    const host = await fixture(t)
    const values = []
    const consumer = { setup() {
        values.push(usePopoverScrollable())
        return () => null
    } }
    const provider = { setup() {
        provide(POPOVER_SCROLLABLE_KEY, host.provided.get(POPOVER_SCROLLABLE_KEY))
        return () => h(consumer)
    } }
    await renderToString(h('view', [h(provider), h(consumer)]))
    assert.deepEqual(values.map(v => v.value), [false, false])
    host.rects.body.height = 1200
    host.state.open()
    await flush()
    assert.deepEqual(values.map(v => v.value), [true, false])
    host.hide()
    assert.deepEqual(values.map(v => v.value), [false, false])
})

test('入场缩放期间记录内容变化，落定后再测，收起立即撤销交互和观察', async t => {
    const previous = globalThis.UniResizeObserver
    const observers = new Map()
    globalThis.UniResizeObserver = class {
        constructor(cb) { this.cb = cb }
        observe(element) { this.el = element; observers.set(element, this.cb) }
        disconnect() { observers.delete(this.el) }
    }
    t.after(() => {
        if (previous == null) delete globalThis.UniResizeObserver
        else globalThis.UniResizeObserver = previous
    })
    const { state, rects } = await fixture(t)
    state.open()
    await flush()
    t.mock.timers.tick(100)
    assert.equal(state.interactive.value, false)
    rects.body.height = 1248
    const resize = observers.get(state.body.value)
    resize()
    resize()
    assert.equal(state.scrollable.value, false)
    t.mock.timers.tick(260)
    await flush()
    assert.equal(state.interactive.value, true)
    assert.equal(state.scrollable.value, true)
    const layer = state.overlayLayer.value
    state.close()
    assert.equal(observers.size, 0)
    assert.equal(state.interactive.value, false)
    state.open()
    assert.equal(state.overlayLayer.value, layer)
    t.mock.timers.tick(360)
    await flush()
    assert.equal(state.interactive.value, true)
})

// 真实的控制器，原卡提供窗口坐标和显示权交接记录。
function card(value, rect = box(208, 160, 156, 188)) {
    const hidden = []
    return {
        value, rect, scale: 0.965, hidden,
        readRect: async () => rect,
        setHidden: state => hidden.push(state)
    }
}

test('自绘整行副本沿用投影圆角，只有预览插槽内的行省略顶线与按压反馈', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    const item = { ...card('整行'), previewRow: true, previewRadius: '14px' }
    assert.ok(controller.open(item))
    await flush()
    const { group } = await renderOverlay(state)
    const copy = group.children.find(node => node.props?.ref === 'dragEl').children[0]
    const wrapper = copy.children.find(node => node.type === 'preview-row')
    assert.equal(wrapper.props.shape.borderRadius, '14px')
    assert.equal(copy.children[0].props.style.borderRadius, '14px')
    const Preview = await view('mio-popover/parts/preview-row')
    const Row = await view('mio-list-item/mio-list-item')
    const { find } = await mountMotionView(t, () => ({
        render: () => h('view', [
            h(Preview, wrapper.props, { default: () => h(Row, { title: '整行' }) }),
            h(Row, { title: '正文', rootClass: 'menu-row' })
        ])
    }))
    const row = find('mio-list-item', find('mio-popover-row'))
    assert.equal(find('mio-row-line', row), null)
    assert.equal(row['hover-class'], 'none')
    assert.ok(find('mio-row-line', find('menu-row')))
})

test('iOS 自绘预览接续原卡阴影，回落时只淡出投影', async t => {
    const controller = usePopover()
    const targets = new Set(['APP', 'APP-IOS'])
    const { state, style } = await fixture(t, controller, targets)
    const item = card('行')
    item.scale = 1.07
    item.previewRadius = '12px'
    state.previewShadow.value = { style: { setProperty(key, value) { style[key] = value } } }
    assert.ok(controller.open(item))
    await flush()
    t.mock.timers.tick(400)
    const { group } = await renderOverlay(state, targets)
    const copy = group.children.find(node => node.props?.ref === 'dragEl').children[0]
    assert.equal(copy.children[0].props.style.borderRadius, '12px')
    assert.equal(style.opacity, '1')
    controller.close()
    await flush()
    t.mock.timers.tick(112)
    assert.ok(Number(style.opacity) > 0 && Number(style.opacity) < 1)
    assert.equal(style['preview.opacity'], '1')
})

test('入场中调整回弹和时长从下次生效，非法时长回退到默认值', async t => {
    const { state, style, props } = await fixture(t)
    for (const duration of [-1, NaN, Infinity]) {
        props.duration = duration
        props.elastic = true
        state.open()
        await flush()
        t.mock.timers.tick(64)
        props.duration = 0
        props.elastic = false
        t.mock.timers.tick(peakMs - 64)
        assert.equal(style['frame.transform'], 'scale(1.027)')
        t.mock.timers.tick(enterMs - peakMs - 16)
        assert.equal(state.interactive.value, false)
        t.mock.timers.tick(16)
        assert.equal(state.interactive.value, true)
        state.close()
        t.mock.timers.tick(110)
    }
    state.open()
    await flush()
    assert.equal(state.interactive.value, true)
    assert.equal(style['frame.transform'], 'scale(1)')
})

test('长按菜单的时长只改变面板入场，零时长仍等原卡抬起，长时长等面板落定', async t => {
    const controller = usePopover()
    const { state, props, style, dim } = await fixture(t, controller)
    for (const duration of [0, 400]) {
        props.duration = duration
        props.elastic = false
        const item = card(duration)
        assert.ok(controller.open(item))
        await flush()
        t.mock.timers.tick(32)
        assert.equal(style['frame.opacity'], '0')
        assert.deepEqual(item.hidden, [true])
        t.mock.timers.tick(16)
        assert.equal(style['frame.opacity'], duration === 0 ? '1' : '0')
        assert.ok(dim.at(-1) > 0 && dim.at(-1) < 1)
        t.mock.timers.tick(300 - 48 - 16)
        assert.equal(state.interactive.value, false)
        t.mock.timers.tick(16)
        assert.match(style['preview.transform'], /scale\(1\.03\)/)
        if (duration > 0) {
            assert.equal(state.interactive.value, false)
            const scale = Number(style['frame.transform'].match(/scale\((.+)\)/)[1])
            assert.ok(scale > 0.37 && scale < 1)
            t.mock.timers.tick(48 + duration - 300)
        }
        assert.equal(state.interactive.value, true)
        assert.equal(style['frame.transform'], 'scale(1)')
        controller.close()
        await flush()
        t.mock.timers.tick(220)
        assert.deepEqual(item.hidden, [true, false])
    }
})

test('列表共用一个控制器，预览与菜单同层，交接后原卡保留占位，退回后可换另一张', async t => {
    const controller = usePopover()
    const a = card({ title: 'A' })
    const b = card({ title: 'B' }, box(24, 620, 156, 188))
    assert.equal(controller.open(a), false)
    const { state, dim, style, unmount } = await fixture(t, controller)
    assert.equal(controller.open(a), true)
    assert.equal(controller.open(b), false)
    assert.deepEqual(a.hidden, [])
    await flush()
    assert.deepEqual(a.hidden, [true])
    assert.deepEqual(b.hidden, [])
    assert.equal(state.request.value.value, a.value)
    assert.equal(state.ctx.placement.value.source.top, 72)
    assert.match(style['preview.transform'], /scale\(0\.965\)/)
    const { group, frame, mask } = await renderOverlay(state)
    const preview = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview'))
    assert.ok(preview && frame)
    assert.equal(mask.props.transparent, false)
    assert.match(state.layout.value.group, /flex-direction:column;/)
    t.mock.timers.tick(416)
    assert.equal(state.interactive.value, true)
    assert.equal(dim.at(-1), 1)
    assert.match(style['preview.transform'], /scale\(1\.03\)/)
    preview.props.onClick({ stopPropagation() {} })
    assert.equal(state.interactive.value, false)
    t.mock.timers.tick(112)
    assert.deepEqual(a.hidden, [true])
    assert.ok(dim.at(-1) > 0 && dim.at(-1) < 1)
    t.mock.timers.tick(128)
    assert.deepEqual(a.hidden, [true, false])
    assert.equal(state.request.value, null)
    assert.equal(dim.at(-1), 0)
    assert.match(style['preview.transform'], /scale\(1\)/)
    assert.equal(controller.open(b), true)
    await flush()
    assert.match(state.layout.value.group, /flex-direction:column;/)
    controller.cancel(a)
    assert.deepEqual(b.hidden, [true])
    unmount()
    assert.deepEqual(b.hidden, [true, false])
    assert.equal(controller.open(a), false)
})

test('底部卡片抬起、退回或中途取消时，菜单顶边始终跟随卡片底边', async t => {
    const controller = usePopover()
    const { state, style } = await fixture(t, controller)
    const item = card(1, box(200, 620, 156, 188))

    // 用平台实际写入的变换计算两块的视觉间隔，菜单绕顶边缩放。
    function checkFrame() {
        const { preview, source } = state.ctx.placement.value
        const [, y, scale] = style['preview.transform'].match(/, (.+)px\) scale\((.+)\)/)
        const shift = Number(style['frame.transform'].match(/^translateY\((.+)px\) /)?.[1] ?? 0)
        const center = Number(y) + source.height / 2
        const bottom = center + source.height * Number(scale) / 2
        assert.ok(Math.abs(shift + preview.height - bottom) < 1e-6)
    }

    for (const duration of [96, 416]) {
        assert.ok(controller.open(item))
        await flush()
        for (let ms = 16; ms <= duration; ms += 16) {
            t.mock.timers.tick(16)
            checkFrame()
        }
        const current = style['frame.transform']
        if (duration === 416) assert.equal(current, 'scale(1)')
        else assert.match(current, /^translateY/)
        controller.close()
        assert.equal(style['frame.transform'], current)
        for (let ms = 16; ms <= 208; ms += 16) {
            t.mock.timers.tick(16)
            checkFrame()
        }
        t.mock.timers.tick(16)
        assert.equal(state.request.value, null)
    }
})

test('无效位置和迟到的副本量测均不能留下隐藏的原卡', async t => {
    const controller = usePopover()
    const { state, rects, hide, show, props } = await fixture(t, controller)
    assert.equal(controller.open(card(1, box(0, 0, 0, 10))), false)
    assert.equal(controller.open({ ...card(2), scale: NaN }), false)
    const copy = rects.preview
    const late = Promise.withResolvers()
    rects.preview = late.promise
    const a = card('a')
    const b = card('b')
    controller.open(a)
    await flush()
    assert.deepEqual(a.hidden, [])
    controller.cancel(a)
    assert.deepEqual(a.hidden, [false])
    rects.preview = copy
    controller.open(b)
    await flush()
    late.resolve(copy)
    await flush()
    controller.close()
    t.mock.timers.tick(250)
    assert.deepEqual(a.hidden, [false])
    assert.deepEqual(b.hidden, [true, false])
    assert.equal(state.rendered.value, false)
    const c = card('c')
    controller.open(c)
    await flush()
    hide()
    assert.deepEqual(c.hidden, [true, false])
    show()
    props.controller = usePopover()
    await flush()
    assert.equal(controller.open(a), false)
    assert.equal(props.controller.open(a), true)
    props.controller = undefined
    await flush()
    assert.equal(state.rendered.value, false)
    assert.deepEqual(a.hidden, [false, false])
})

test('无 preview 插槽时拒绝长按请求，普通锚点不受影响', async t => {
    const controller = usePopover()
    const { state, props } = await fixture(t)
    props.controller = controller
    await flush()
    assert.equal(controller.open(card('a')), false)
    const trigger = await mount(t, 'popover-trigger', { popover: controller, value: 1 }, {
        onPageShow() {}, onPageHide() {}
    })
    const read = t.mock.fn(async () => box(10, 60, 90, 80))
    trigger.state.anchor.value = { getBoundingClientRectAsync: read }
    const finger = { identifier: 1, screenX: 20, screenY: 80 }
    trigger.state.onTouchStart({ touches: [finger], changedTouches: [finger] })
    t.mock.timers.tick(100)
    const lifting = trigger.state.lifting.value
    t.mock.timers.tick(600)
    await flush()
    trigger.state.onTouchEnd({ touches: [], changedTouches: [finger] })
    trigger.state.onClick()
    assert.deepEqual([lifting, read.mock.callCount(), trigger.events], [false, 0, []])
    props.controller = undefined
    await flush()
    state.open()
    await flush()
    assert.equal(state.request.value, null)
    const { mask } = await renderOverlay(state)
    assert.equal(mask.props.transparent, true)
    assert.equal(mask.props.visible, true)
    assert.equal(mask.props.contained, false)
})

test('旋转后预览重读原卡位置，更新回程终点，菜单改为滚动模式', async t => {
    const controller = usePopover()
    const host = await fixture(t, controller)
    const { state, events, rects, style } = host
    const trigger = card('active')
    controller.open(trigger)
    await flush()
    t.mock.timers.tick(416)
    trigger.rect.left = 72
    trigger.rect.top = 200
    rects.layer.width = 344
    rects.layer.height = 456
    rects.body.height = 860
    events.value++
    await flush()
    assert.deepEqual(state.ctx.placement.value.source, box(72, 112, 156, 188))
    await expectScroll(host, true)
    const position = state.ctx.placement.value.preview
    controller.close()
    t.mock.timers.tick(240)
    assert.equal(style['preview.transform'], 'translate(' + (72 - position.left) + 'px, ' + (112 - position.top) + 'px) scale(1)')
    assert.deepEqual(trigger.hidden, [true, false])
})

test('长按时先抬起预览，打断入场从当前帧退回，内容先于副本隐去', () => {
    const first = previewFrame(true, { scale: 0.37, opacity: 0, content: 0 }, 32)
    assert.equal(first.opacity, 0)
    assert.ok(first.preview.lift > 0 && first.preview.mask > 0)
    const sample = previewFrame(true, { scale: 0.37, opacity: 0, content: 0 }, 135)
    assert.deepEqual(previewFrame(false, sample, 0), sample)
    const fading = previewFrame(false, sample, 115)
    assert.equal(fading.opacity, 0)
    assert.ok(fading.preview.lift > 0)
    assert.deepEqual(previewFrame(false, sample, 220).preview, { lift: 0, press: 0, mask: 0 })
})

test('长按遮罩从量测起受控，引用延迟就绪也能补上当前暗度', async t => {
    const controller = usePopover()
    const { state, rects } = await fixture(t, controller)
    const pending = Promise.withResolvers()
    rects.body = pending.promise
    state.mask.value = null
    controller.open(card(1))
    await flush()
    const { mask } = await renderOverlay(state)
    assert.equal(mask.props.visible, false)
    assert.equal(mask.props.transparent, false)
    const frames = []
    state.mask.value = { setProgress: (...args) => frames.push(args) }
    await flush()
    assert.deepEqual(frames.at(-1), [0, true])
    state.mask.value = null
    pending.resolve(box(2, 2, 190, 140))
    await flush()
    t.mock.timers.tick(416)
    state.mask.value = { setProgress: (...args) => frames.push(args) }
    await flush()
    assert.deepEqual(frames.at(-1), [1, true])
    controller.close()
    t.mock.timers.tick(240)
    assert.deepEqual(frames.at(-1), [0, true])
})

// 原卡片接收整段触摸。延迟第一次窗口量测，在预览插槽挂载时注入真实菜单。
async function heldCard(t, { bottom = false, rows = 3, earlyMove = false, waitForList = false, lazyOptions = false, menuStyle, prepare = false, branch = false } = {}) {
    const targets = prepare ? android : undefined
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
    const popover = usePopover()
    const { state, rects, provided, style } = await fixture(t, popover, targets)
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const anchor = box(24, bottom ? 620 : 160, 156, 188)
    const trigger = await mount(t, 'popover-trigger', { popover, value: { watched: 8, total: 12 } }, { onPageHide() {}, onPageShow() {} }, {}, targets)
    trigger.state.anchor.value = { getBoundingClientRectAsync: async () => anchor }
    const layer = rects.layer
    const delay = Promise.withResolvers()
    rects.layer = delay.promise
    rects.body = box(0, 0, 200, rows * 52)
    const options = Array.from({ length: rows }, (_, key) => ({ key, label: String(key), disabled: key === 1 }))
    if (branch) options[2].children = Array.from({ length: 18 }, (_, key) => ({ key, label: String(key) }))
    let reads = 0
    function finger(y, x = 102, identifier = -1) {
        return { identifier, clientX: x, clientY: y, screenX: x + 40, screenY: y + 96 }
    }
    function touch(y, x) {
        const point = finger(y, x)
        return { touches: [point], changedTouches: [point] }
    }
    const move = (y, x) => trigger.state.onTouchMove(touch(y, x))
    const lift = (y, x) => trigger.state.onTouchEnd({ ...touch(y, x), touches: [] })
    const start = anchor.top + 100
    trigger.state.onTouchStart(touch(start))
    t.mock.timers.tick(100)
    t.mock.timers.tick(prepare ? 300 : 400)
    if (earlyMove) move(388)
    await flush()
    assert.equal(state.ctx.phase.value, prepare ? 'preparing' : 'measuring')
    // App 蒸汽版读取 props.options.length 时会重新求值插槽里的 menuOptions(item)。
    const items = lazyOptions ? new Proxy(options, {
        get(target, key, receiver) {
            if (key === 'length') {
                const item = state.request.value?.value
                if (item.watched === item.total) return 1
            }
            return Reflect.get(target, key, receiver)
        }
    }) : options
    const menu = await mount(t, 'menu', { options: items, rootStyle: menuStyle }, {
        onPageHide() {}, onPageShow() {}, inject: (key, fallback) => provided.get(key) ?? fallback,
        usePopoverScrollable: () => state.scrollable, usePopoverInteractive: () => state.interactive
    }, {}, targets)
    function listBox() {
        const panel = state.ctx.placement.value
        return box(panel.left + layer.left + 2, panel.top + layer.top + 2, 200, rows * 52)
    }
    const pending = Promise.withResolvers()
    menu.state.list.value = { async getBoundingClientRectAsync() {
        reads++
        return waitForList ? pending.promise : listBox()
    } }
    rects.layer = layer
    delay.resolve(layer)
    await flush()
    if (prepare) {
        assert.equal(reads, 1)
        assert.deepEqual(pulses, [])
        t.mock.timers.tick(100)
        await flush()
    }
    // 从当前帧的实际位移和缩放算出可见行中心，覆盖屏底卡片上移时的触点转换。
    function row(index) {
        const transform = prepare ? state.frameStyle.value.transform : style['frame.transform']
        const shift = Number(transform.match(/^translateY\((.+)px\) /)?.[1] ?? 0)
        const scale = Number(transform.match(/scale\((.+)\)/)[1])
        return listBox().top - 2 + shift + (2 + 52 * index + 26) * scale
    }
    return { trigger, state, style, menu, options, pulses, start, move, lift, row, finger, listBox, pending, reads: () => reads }
}

for (const prepare of [false, true]) {
    test((prepare ? '安卓预排版' : '直接打开') + '首指滑到分支，在入场中松手，卡片只定位一次且不误选', async t => {
        const { state, menu, move, lift, row, trigger } = await heldCard(t, { bottom: true, branch: true, prepare })
        t.mock.timers.tick(144)
        const parent = state.ctx.placement.value
        assert.equal(parent.height, 160)
        move(row(2))
        assert.equal(menu.state.activeIndex.value, 2)
        lift(row(2))
        assert.deepEqual(state.ids.value, [])
        assert.deepEqual(menu.events, [])
        t.mock.timers.tick(320)
        await flush()
        assert.equal(state.ctx.placement.value, parent)
        assert.equal(state.ids.value.length, 1)
        const { plan } = state.submenus.lookup(state.ids.value[0])
        assert.equal(plan.left, parent.left)
        assert.equal(plan.width, parent.width)
        assert.equal(plan.height, 4 * 52)
        assert.equal(plan.top, parent.top)
        assert.equal(plan.scrollable, true)
        assert.deepEqual(menu.events, [['expand', menu.props.options[2]]])
        state.close()
        t.mock.timers.tick(224)
        if (prepare) {
            assert.equal(trigger.state.hidden.value, true)
            t.mock.timers.tick(16)
            assert.equal(trigger.state.hidden.value, false)
            t.mock.timers.tick(16)
        }
        await flush()
        assert.equal(trigger.state.hidden.value, false)
        assert.deepEqual(state.ids.value, [])
    })
}

test('微信菜单等到插槽就绪才接续长按，入场缩放期间按实际行高命中，复用菜单仍可滑选', async t => {
    const weixin = new Set(['MP-WEIXIN'])
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', weixin))
    const controller = usePopover()
    const { state, rects, provided } = await fixture(t, controller, weixin)
    const options = [1, 2, 3].map(key => ({ key, label: String(key) }))
    const item = card(1, box(24, 160, 156, 188))
    item.slide = createPreviewSlide(100, 240)
    rects.body = box(0, 0, 192, 156)
    assert.equal(controller.open(item), true)
    await flush()
    t.mock.timers.tick(96)
    assert.equal(state.phase.value, 'entering')
    const menu = await mount(t, 'menu', { options }, {
        onPageHide() {}, onPageShow() {}, inject: (key, fallback) => provided.get(key) ?? fallback,
        usePopoverScrollable: () => state.scrollable, usePopoverInteractive: () => state.interactive
    }, {}, weixin)
    const panel = state.ctx.placement.value
    const top = panel.top + rects.layer.top
    const scale = Number(state.frameStyle.value.transform.match(/scale\((.+)\)/)[1])
    const left = panel.left + panel.originX * (1 - scale)
    rects.frame = box(left, top, panel.width * scale, panel.height * scale)
    let list = box(left + 2 * scale, top + 2 * scale, 192 * scale, 156 * scale)
    let reads = 0
    item.slide.move({ clientX: 100, clientY: top + 80 * scale })
    menu.state.list.value = { async getBoundingClientRectAsync() { reads++; return list } }
    await flush()
    assert.equal(menu.state.activeIndex.value, 1)
    item.slide.finish()
    assert.deepEqual(menu.events, [['select', options[1]]])
    assert.equal(reads, 1)
    controller.cancel(item)

    // 微信可能保留同一个菜单实例，第二次打开不会再执行 setup。
    const next = card(2, item.rect)
    next.slide = createPreviewSlide(100, 240)
    rects.frame = box(0, 0, 390, 756)
    list = box(panel.left + 2, top + 2, 192, 156)
    assert.equal(controller.open(next), true)
    await flush()
    t.mock.timers.tick(416)
    next.slide.move({ clientX: 100, clientY: top + 132 })
    assert.equal(menu.state.activeIndex.value, 2)
    next.slide.finish()
    assert.deepEqual(menu.events, [['select', options[1]], ['select', options[2]]])
    assert.equal(reads, 2)
})

test('微信菜单补测时松手，迟到的坐标不选中也不影响下一次触摸', async () => {
    const slide = createPreviewSlide(100, 140)
    const panel = box(16, 260, 192, 156)
    const pending = Promise.withResolvers()
    let selections = 0
    slide.layout(panel, 96, false)
    await slide.measure()
    slide.bindDrag({ release() {}, move() {} })
    slide.frame(1, 0)
    slide.move({ clientX: 100, clientY: 338 })
    const list = { getBoundingClientRectAsync: () => pending.promise }
    slide.bind({
        layout: ref({}), element: () => list,
        begin() { selections++; return { move() {}, finish() {}, cancel() {}, leave() {} } }
    }, { getBoundingClientRectAsync: async () => panel })
    slide.finish()
    pending.resolve(panel)
    await flush()
    assert.equal(selections, 0)
    const next = slide.restart(100, 140)
    next.move({ clientX: 100, clientY: 338 })
    await flush()
    assert.equal(selections, 1)
    next.finish()
})

test('长按后首指可在屏底入场中滑选，禁用项不震，末点生效一次，量测只做一次', async t => {
    const { trigger, menu, state, move, lift, pulses, row, reads, options } = await heldCard(t, { bottom: true })
    t.mock.timers.tick(96)
    assert.equal(state.interactive.value, false)
    move(row(0))
    move(row(0) + 1)
    assert.equal(menu.state.activeIndex.value, 0)
    move(row(1))
    assert.equal(menu.state.activeIndex.value, -1)
    move(row(2))
    assert.equal(menu.state.activeIndex.value, 2)
    lift(row(0))
    trigger.state.onClick()
    menu.state.onClick(2)
    assert.equal(menu.state.activeIndex.value, -1)
    assert.deepEqual(menu.events, [['select', options[0]]])
    assert.deepEqual(trigger.events, [])
    assert.deepEqual(pulses, ['light', 'light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('长按成立后立即移动，等菜单内容出现即命中，无需再次移动或抬手', async t => {
    const { menu, state, style, lift, row, options, reads } = await heldCard(t, { earlyMove: true })
    t.mock.timers.tick(64)
    assert.deepEqual(offsetOf(style), [0, 0])
    assert.equal(menu.state.activeIndex.value, -1)
    t.mock.timers.tick(48)
    assert.equal(menu.state.activeIndex.value, 0)
    t.mock.timers.tick(320)
    assert.equal(state.interactive.value, true)
    assert.equal(menu.state.activeIndex.value, 0)
    lift(row(2))
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.equal(reads(), 1)
})

test('屏底菜单移到手指下方，原地松手和容差内抖动只保留预览', async t => {
    const { trigger, menu, start, pulses, state, move, lift, row } = await heldCard(t, { bottom: true })
    t.mock.timers.tick(416)
    assert.ok(Math.abs(row(0) - start) < 26)
    move(start + 5)
    lift(start)
    trigger.state.onClick()
    assert.deepEqual(menu.events, [])
    assert.deepEqual(trigger.events, [])
    assert.deepEqual(pulses, ['light'])
    assert.equal(state.interactive.value, true)
    menu.state.onClick(0)
    assert.equal(menu.events.length, 1)
})

test('首指滑入再移出不提交，重新移入后系统取消也不提交', async t => {
    const { trigger, menu, state, move, lift, row } = await heldCard(t)
    t.mock.timers.tick(416)
    move(row(0))
    assert.equal(menu.state.activeIndex.value, 0)
    move(row(0), 350)
    assert.equal(menu.state.activeIndex.value, -1)
    move(row(2))
    assert.equal(menu.state.activeIndex.value, 2)
    trigger.state.onTouchCancel({ touches: [], changedTouches: [] })
    assert.equal(menu.state.activeIndex.value, -1)
    lift(row(2))
    assert.deepEqual(menu.events, [])
    assert.equal(state.interactive.value, true)
})

test('滚动菜单不接手原卡片的滑选，松手后仍可按普通方式操作', async t => {
    const { menu, state, style, start, move, lift, row, listBox, pulses, reads } = await heldCard(t, { rows: 24 })
    t.mock.timers.tick(416)
    assert.equal(state.scrollable.value, true)
    move((start + listBox().top) / 2)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(start - 35, 45)
    assert.ok(offsetOf(style).every(v => v < 0))
    move(row(0))
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(start - 35, 45)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(start - 25, 65)
    assert.ok(offsetOf(style).every(v => v > 0))
    lift(row(2))
    assert.deepEqual(menu.events, [])
    assert.deepEqual(pulses, ['light'])
    assert.equal(reads(), 0)
    menu.state.onClick(0)
    assert.equal(menu.events.length, 1)
})

for (const interrupt of ['多指', '更换选项', '改变菜单间距', '退场', '卸载菜单']) {
    test('长按滑选被' + interrupt + '打断时清除高亮，后续移动和松手都不提交', async t => {
        const { trigger, menu, state, move, lift, row, finger } = await heldCard(t)
        t.mock.timers.tick(128)
        move(row(0))
        assert.equal(menu.state.activeIndex.value, 0)
        if (interrupt === '多指') trigger.state.onTouchMove({
            touches: [finger(row(0)), finger(row(2), 100, 2)], changedTouches: [finger(row(2), 100, 2)]
        })
        if (interrupt === '更换选项') menu.state.props.options.reverse()
        if (interrupt === '改变菜单间距') {
            menu.props.rootStyle = { paddingTop: '16px' }
            await flush()
        }
        if (interrupt === '退场') state.close()
        if (interrupt === '卸载菜单') menu.unmount()
        assert.equal(menu.state.activeIndex.value, -1)
        move(row(2))
        lift(row(0))
        assert.deepEqual(menu.events, [])
    })
}

test('菜单首次命中之前变更行数不使用旧尺寸，松开后预览仍在', async t => {
    const { state, menu, move, lift, row, pulses } = await heldCard(t)
    menu.state.props.options.push({ key: 3, label: '新增' })
    t.mock.timers.tick(144)
    move(row(1))
    lift(row(1))
    t.mock.timers.tick(320)
    assert.deepEqual(pulses, ['light'])
    assert.deepEqual(menu.events, [])
    assert.equal(state.interactive.value, true)
})

for (const reason of ['提前松手', '等待超时']) {
    test('菜单量测无响应时' + reason + '仍能打开预览，迟到结果无效', async t => {
        const { state, menu, move, lift, pending, pulses } = await heldCard(t, { waitForList: true })
        assert.equal(state.ctx.phase.value, 'measuring')
        if (reason === '提前松手') lift(240)
        else t.mock.timers.tick(160)
        await flush()
        assert.equal(state.ctx.phase.value, 'entering')
        t.mock.timers.tick(416)
        pending.resolve(box(20, 340, 200, 156))
        await flush()
        move(360)
        lift(360)
        assert.deepEqual(pulses, ['light'])
        assert.deepEqual(menu.events, [])
        assert.equal(state.interactive.value, true)
        menu.state.onClick(2)
        assert.equal(menu.events.length, 1)
    })
}

for (const destination of ['禁用项', '菜单外']) {
    test('长按滑到' + destination + '松开只保留预览，后续可重新点选', async t => {
        const { state, menu, move, lift, row } = await heldCard(t)
        t.mock.timers.tick(416)
        move(row(0))
        assert.equal(menu.state.activeIndex.value, 0)
        if (destination === '禁用项') lift(row(1))
        else lift(row(2), 350)
        assert.equal(menu.state.activeIndex.value, -1)
        assert.deepEqual(menu.events, [])
        assert.equal(state.interactive.value, true)
        const point = { identifier: 2, clientX: 102, clientY: row(2) }
        menu.state.onTouchStart({ touches: [point], changedTouches: [point] }, 2)
        menu.state.onTouchEnd({ touches: [], changedTouches: [point] })
        assert.equal(menu.events.length, 1)
    })
}

for (const action of ['原地松手后关闭', '滑选后关闭', '按住时退出', '重新按住滑选时退出']) {
    test(action + '先恢复原卡，解除菜单对当前条目的同步读取', async t => {
        const { state, trigger, start, move, lift, row } = await heldCard(t, { lazyOptions: true })
        t.mock.timers.tick(416)
        assert.equal(trigger.state.rootStyle.value.opacity, 0)
        if (action === '原地松手后关闭') lift(start)
        if (action === '滑选后关闭') {
            move(row(2))
            lift(row(2))
        }
        if (action === '重新按住滑选时退出') {
            lift(start)
            const { group } = await renderOverlay(state)
            const preview = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).props
            preview.onTouchstart(previewEvent(90, start))
            preview.onTouchmove(previewEvent(90, row(0)))
            state.dismiss()
        } else if (action === '按住时退出') state.dismiss()
        else {
            state.close()
            t.mock.timers.tick(240)
        }
        assert.equal(trigger.state.hidden.value, false)
        assert.notEqual(trigger.state.rootStyle.value.opacity, 0)
        assert.equal(trigger.state.contentStyle.value.transform, 'scale(1)')
        assert.equal(state.request.value, null)
        await flush()
    })
}

test('预览和菜单在卸载完成前保留同一条目，上一轮清理不会清空刚打开的新条目', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    const first = card({ watched: 1, total: 12 })
    const second = card({ watched: 4, total: 10 })
    for (const item of [first, second]) {
        assert.equal(controller.open(item), true)
        await flush()
        const values = []
        const capture = ({ value }) => { values.push(value); return [h('view')] }
        await renderTemplate('components/mio-popover/mio-popover.uvue', state, { preview: capture, default: capture })
        assert.equal(values.length, 2)
        for (const value of values) assert.equal(value, item.value)
        t.mock.timers.tick(416)
        controller.close()
        t.mock.timers.tick(240)
        assert.deepEqual(item.hidden, [true, false])
        assert.equal(state.request.value, null)
        assert.equal(state.slotValue.value, item.value)
    }
    await flush()
    assert.equal(state.slotValue.value, undefined)
})

// 触点的页面坐标和屏幕坐标带有固定偏差。
function previewEvent(x, y, up = false) {
    const point = { identifier: 88, clientX: x, clientY: y, screenX: x + 40, screenY: y + 96 }
    return { stopPropagation() {}, preventDefault() {}, changedTouches: [point], touches: up ? [] : [point] }
}

// 从预览外层读取跟手位移，内层副本保留缩放和入场位移。
function offsetOf(style) {
    const transform = style['dragEl.transform']
    if (transform == null) return [0, 0]
    const match = transform.match(/^translate\((.+)px, (.+)px\)$/)
    assert.ok(match, transform)
    return [Number(match[1]), Number(match[2])]
}

function shiftOf(style) {
    return offsetOf(style)[0]
}

// 逐帧推进预览卡片的回弹。
function settleSpring(t) {
    for (let i = 0; i < 32; i++) t.mock.timers.tick(16)
}

test('Web 再次按住副本可拖出卡片，右键不结束，失焦和卸载都撤下窗口监听', async t => {
    const saved = globalThis.window
    const view = globalThis.window = new EventTarget()
    t.after(() => {
        if (saved === undefined) delete globalThis.window
        else globalThis.window = saved
    })
    const targets = new Set(['WEB'])
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
    const controller = usePopover()
    const { state, style, unmount } = await fixture(t, controller, targets)
    const { drag } = state
    const mouse = (type, x = 100, button = 0) => Object.assign(new Event(type), previewEvent(x, 200).touches[0], { button })
    const listeners = count => {
        for (const name of ['mousemove', 'mouseup', 'blur']) assert.equal(getEventListeners(view, name).length, count)
    }
    controller.open(card('预览'))
    await flush()
    t.mock.timers.tick(416)
    drag.onTouchStart(previewEvent(100, 200))
    drag.onTouchEnd(previewEvent(100, 200, true))
    t.mock.timers.tick(699)
    drag.onMouseDown(mouse('mousedown'))
    listeners(0)
    t.mock.timers.tick(1)
    drag.onMouseDown(mouse('mousedown'))
    listeners(1)
    view.dispatchEvent(mouse('mouseup', 120, 2))
    view.dispatchEvent(mouse('mousemove', 320))
    assert.ok(shiftOf(style) > 0)
    listeners(1)
    view.dispatchEvent(new Event('blur'))
    listeners(0)
    state.onPreviewClick()
    assert.equal(state.phase.value, 'open')
    settleSpring(t)
    assert.equal(shiftOf(style), 0)
    drag.onMouseDown(mouse('mousedown'))
    view.dispatchEvent(mouse('mouseup', 240))
    listeners(0)
    state.onPreviewClick()
    assert.equal(state.phase.value, 'open')
    drag.onMouseDown(mouse('mousedown'))
    unmount()
    listeners(0)
})

test('屏底长按横拖仅移动卡片，越拖越难拉动，松手回弹不误选指下的菜单', async t => {
    const { style, state, start, move, lift, row, menu, pulses, reads } = await heldCard(t, { bottom: true })
    t.mock.timers.tick(112)
    move(start, 150)
    const first = shiftOf(style)
    assert.ok(first > 0 && first < 5)
    t.mock.timers.tick(320)
    assert.ok(Math.abs(row(0) - start) < 26)
    assert.equal(shiftOf(style), first)
    const fixed = style['frame.transform']
    const copy = style['preview.transform']
    move(start + 2, 198)
    const second = shiftOf(style)
    assert.ok(second > first && second < first * 2)
    move(start, 384)
    assert.ok(shiftOf(style) > second && shiftOf(style) < 8)
    move(start, 6)
    assert.ok(Math.abs(shiftOf(style) + second) < 0.01)
    assert.equal(style['frame.transform'], fixed)
    assert.equal(style['preview.transform'], copy)
    assert.equal(menu.state.activeIndex.value, -1)
    lift(start, 150)
    t.mock.timers.tick(48)
    assert.ok(shiftOf(style) > 0 && shiftOf(style) < first)
    settleSpring(t)
    assert.equal(shiftOf(style), 0)
    assert.equal(state.interactive.value, true)
    assert.deepEqual(menu.events, [])
    assert.deepEqual(pulses, ['light'])
    assert.equal(reads(), 1)
})

test('先横拖再下滑，卡片回弹，菜单仍按实际触点高亮和确认', async t => {
    const { style, start, move, lift, row, menu, options, pulses } = await heldCard(t, { bottom: true })
    t.mock.timers.tick(416)
    move(start, 172)
    assert.ok(shiftOf(style) > 0)
    move(row(2), 172)
    assert.equal(menu.state.activeIndex.value, 2)
    settleSpring(t)
    assert.equal(shiftOf(style), 0)
    move(row(2), 44)
    assert.equal(shiftOf(style), 0)
    lift(row(2), 44)
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light'])
})

test('长菜单保留横拖，取消或销毁时回收位移，不会留下回弹任务', async t => {
    const { style, state, start, move, trigger, menu } = await heldCard(t, { rows: 24 })
    t.mock.timers.tick(416)
    move(start, 52)
    assert.ok(shiftOf(style) < 0)
    trigger.state.onTouchCancel({ touches: [], changedTouches: [] })
    t.mock.timers.tick(48)
    assert.ok(shiftOf(style) < 0)
    state.dismiss()
    assert.equal(shiftOf(style), 0)
    t.mock.timers.tick(512)
    assert.equal(shiftOf(style), 0)
    assert.deepEqual(menu.events, [])
    assert.equal(trigger.state.hidden.value, false)
})

test('松手后再拖预览也能跟手，回弹中可再次拖动，拖后合成点击不关闭，轻点仍关闭', async t => {
    const { style, state, start, lift, finger } = await heldCard(t)
    lift(start)
    t.mock.timers.tick(416)
    const { group } = await renderOverlay(state)
    assert.equal(group.props.ref, undefined)
    const preview = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).props
    const event = (x, up = false) => {
        const point = finger(240, x)
        return { stopPropagation() {}, preventDefault() {}, changedTouches: [point], touches: up ? [] : [point] }
    }
    preview.onTouchstart(event(90))
    preview.onTouchmove(event(192))
    const distance = shiftOf(style)
    assert.ok(distance > 0)
    preview.onTouchend(event(192, true))
    preview.onClick(event(192))
    assert.equal(state.interactive.value, true)
    t.mock.timers.tick(32)
    const interrupted = shiftOf(style)
    preview.onTouchstart(event(100))
    preview.onTouchmove(event(106))
    assert.ok(shiftOf(style) >= interrupted && shiftOf(style) < interrupted + 1)
    preview.onTouchcancel(event(106, true))
    settleSpring(t)
    assert.equal(shiftOf(style), 0)
    preview.onTouchstart(event(100))
    preview.onTouchend(event(100, true))
    preview.onClick(event(100))
    assert.equal(state.ctx.phase.value, 'leaving')
})

test('滑出菜单后上下左右和斜向等距跟手，斜拉共用一个上限，回弹不改变方向', async t => {
    const { state, start, style, menu, move, lift, row, pulses, reads } = await heldCard(t)
    t.mock.timers.tick(416)
    const { group, frame } = await renderOverlay(state)
    assert.equal(group.props.ref, undefined)
    assert.equal(group.props.onTouchmove, undefined)
    assert.ok(group.children.includes(frame))
    assert.equal(group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).props.ref, 'dragEl')
    move(start + 4, 105)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(row(1))
    move(start)
    move(start, 152)
    const r = shiftOf(style)
    for (const [dx, dy] of [[-50, 0], [0, -50], [0, 50], [30, -40], [-40, 30], [40, 30]]) {
        move(start + dy, 102 + dx)
        const [x, y] = offsetOf(style)
        assert.ok(Math.abs(Math.hypot(x, y) - r) < 1e-6)
        assert.ok(Math.abs(x - r * dx / 50) < 1e-6 && Math.abs(y - r * dy / 50) < 1e-6)
    }
    move(start - 160, 222)
    const length = Math.hypot(...offsetOf(style))
    assert.ok(length > r && length < 8)
    lift(start - 160, 222)
    t.mock.timers.tick(32)
    const [x, y] = offsetOf(style)
    assert.ok(x > 0 && y < 0 && Math.hypot(x, y) < length)
    assert.ok(Math.abs(x / y + 0.75) < 1e-6)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    assert.deepEqual(pulses, ['light'])
    assert.deepEqual(menu.events, [])
    assert.equal(reads(), 1)
})

test('斜拖后滑入列表顶部 1px 立即高亮，卡片独立回弹', async t => {
    const { style, start, move, lift, listBox, menu, options, row, pulses, reads } = await heldCard(t)
    t.mock.timers.tick(416)
    const { top } = listBox()
    move(row(1))
    move(start)
    move(start + 60, 150)
    const [x, y] = offsetOf(style)
    assert.ok(x > 0 && y > 2)
    move(top + 1, 150)
    assert.equal(menu.state.activeIndex.value, 0)
    assert.deepEqual(offsetOf(style), [x, y])
    settleSpring(t)
    assert.equal(menu.state.activeIndex.value, 0)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(start - 100, 280)
    assert.equal(menu.state.activeIndex.value, -1)
    assert.deepEqual(offsetOf(style), [0, 0])
    lift(row(2))
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('横拖后按固定右边界判断接管，列表外留白不高亮，滑入 1px 即命中', async t => {
    const { style, menu, move, lift, listBox, row, pulses } = await heldCard(t)
    t.mock.timers.tick(416)
    const { left, width } = listBox()
    const right = left + width
    move(row(2), right + 45)
    const [x, y] = offsetOf(style)
    assert.ok(x > 1 && y > 0)
    // 列表和外壳相差 2px，卡片的偏移不能改变边界。
    move(row(2), right + 3)
    assert.equal(menu.state.activeIndex.value, -1)
    move(row(2), right + 1)
    assert.equal(menu.state.activeIndex.value, -1)
    move(row(2), right - 1)
    assert.equal(menu.state.activeIndex.value, 2)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    assert.equal(menu.state.activeIndex.value, 2)
    lift(row(2), right + 1)
    assert.deepEqual(menu.events, [])
    assert.deepEqual(pulses, ['light', 'light'])
})

test('先滑入禁用行也交出拖动，经过可用项只触发一次轻震', async t => {
    const { style, menu, move, lift, row, pulses, options } = await heldCard(t)
    t.mock.timers.tick(416)
    move(230, 174)
    move(row(1))
    assert.equal(menu.state.activeIndex.value, -1)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(205, 190)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(225, 170)
    assert.ok(shiftOf(style) < 0 && offsetOf(style)[1] > 0)
    move(row(2))
    lift(row(2))
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light'])
})

test('手指停在行分界下方 2px，回弹不换行、不重复轻震', async t => {
    const { start, style, menu, move, lift, row, pulses, options } = await heldCard(t)
    t.mock.timers.tick(416)
    move(row(1))
    move(start)
    move(start + 65)
    assert.ok(offsetOf(style)[1] > 2)
    const y = row(2) - 24
    move(y)
    assert.equal(menu.state.activeIndex.value, 2)
    assert.deepEqual(pulses, ['light', 'light'])
    settleSpring(t)
    assert.equal(menu.state.activeIndex.value, 2)
    lift(y)
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light'])
})

test('再次按住预览可以斜拖进入菜单，松手只提交一次，无需重测', async t => {
    const { state, start, style, lift, row, menu, options, reads, pulses } = await heldCard(t)
    // 连续操作保留弹层，确保拖动后补发的预览点击不会误关。
    menu.state.props.options[2].closeOnSelect = false
    lift(start)
    t.mock.timers.tick(416)
    const { group } = await renderOverlay(state)
    const preview = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).props
    preview.onTouchstart(previewEvent(60, 214))
    preview.onTouchmove(previewEvent(120, 300))
    assert.deepEqual(offsetOf(style), [0, 0])
    preview.onTouchmove(previewEvent(148, row(0)))
    assert.equal(menu.state.activeIndex.value, 0)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    preview.onTouchmove(previewEvent(140, 300))
    assert.equal(menu.state.activeIndex.value, -1)
    preview.onTouchmove(previewEvent(110, 280))
    assert.ok(offsetOf(style).every(v => v < 0))
    preview.onTouchend(previewEvent(160, row(2), true))
    preview.onClick(previewEvent(160, row(2)))
    assert.equal(state.interactive.value, true)
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('展开和收起期间不让新按下的手指滑选，首指已松开也不重新量测', async t => {
    const { state, start, style, lift, row, menu, reads, pulses } = await heldCard(t)
    lift(start)
    const { group } = await renderOverlay(state)
    const preview = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).props
    for (const phase of ['entering', 'leaving']) {
        if (phase === 'leaving') state.close()
        t.mock.timers.tick(112)
        assert.equal(state.ctx.phase.value, phase)
        preview.onTouchstart(previewEvent(80, start))
        preview.onTouchmove(previewEvent(120, start - 48))
        assert.deepEqual(offsetOf(style), [0, 0])
        preview.onTouchmove(previewEvent(120, row(0)))
        preview.onTouchend(previewEvent(120, row(0), true))
        assert.deepEqual(menu.events, [])
        t.mock.timers.tick(360)
    }
    assert.deepEqual(pulses, ['light'])
    assert.equal(reads(), 1)
    assert.equal(state.ctx.phase.value, 'hidden')
})

test('同一触点从四边反复滑出菜单，位移从每次离开处重算，重进同一行不重复轻震', async t => {
    const { start, style, menu, move, lift, listBox, row, reads, pulses, options } = await heldCard(t)
    t.mock.timers.tick(416)
    const { left, top, width, height } = listBox()
    move(start - 20, 176)
    move(row(0))
    for (const [x, y, dx, dy] of [
        [102, top - 16, 0, -1], [left + width + 14, row(0), 1, 0],
        [102, top + height + 14, 0, 1], [left - 10, row(0), -1, 0]
    ]) {
        settleSpring(t)
        assert.equal(menu.state.activeIndex.value, 0)
        move(y, x)
        assert.equal(menu.state.activeIndex.value, -1)
        assert.deepEqual(offsetOf(style), [0, 0])
        // 已经在拖动，滑出后再走 1px 就应有反馈。
        move(y + dy, x + dx)
        const [sx, sy] = offsetOf(style)
        assert.ok(sx * dx + sy * dy > 0 && Math.hypot(sx, sy) < 1)
        move(y + 32 * dy, x + 32 * dx)
        const [tx, ty] = offsetOf(style)
        assert.ok(tx * dx + ty * dy > 2 && Math.hypot(tx, ty) < 8)
        move(row(0))
    }
    assert.deepEqual(pulses, ['light', 'light'])
    assert.deepEqual(menu.events, [])
    lift(row(2))
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('卡片还在回弹时滑出，停手能落回原位，继续拖动后在外面松手不提交', async t => {
    const { state, start, style, menu, move, lift, row, pulses } = await heldCard(t)
    t.mock.timers.tick(416)
    move(start, 184)
    move(row(0))
    t.mock.timers.tick(32)
    const before = shiftOf(style)
    assert.ok(before > 0)
    move(265, 75)
    assert.equal(shiftOf(style), before)
    assert.equal(menu.state.activeIndex.value, -1)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(285, 45)
    const [x, y] = offsetOf(style)
    assert.ok(x < 0 && y > 0)
    lift(285, 45)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    assert.deepEqual(pulses, ['light', 'light'])
    assert.deepEqual(menu.events, [])
    assert.equal(state.interactive.value, true)
})

test('屏底原长按位置在菜单内，第一次滑出后可以水平滑回原长按位置选中', async t => {
    const { start, style, menu, move, lift, row, options, listBox } = await heldCard(t, { bottom: true })
    t.mock.timers.tick(416)
    const { left, width } = listBox()
    move(row(2))
    assert.equal(menu.state.activeIndex.value, 2)
    move(start, left + width + 20)
    move(start, left + width + 44)
    assert.ok(shiftOf(style) > 0)
    move(start)
    assert.equal(menu.state.activeIndex.value, 0)
    lift(start)
    assert.deepEqual(menu.events, [['select', options[0]]])
})

test('首次斜向滑往菜单不带动浮层，出界后沿同一路径拖动可以跟手', async t => {
    const { start, style, menu, move, lift, row, listBox, options, pulses, reads } = await heldCard(t)
    t.mock.timers.tick(416)
    const { top } = listBox()
    for (const [x, y] of [[109, start + 12], [130, start + 52], [155, top - 5]]) {
        move(y, x)
        assert.deepEqual(offsetOf(style), [0, 0])
        assert.equal(menu.state.activeIndex.value, -1)
    }
    move(row(0), 164)
    assert.equal(menu.state.activeIndex.value, 0)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(start)
    assert.equal(menu.state.activeIndex.value, -1)
    move(start + 52, 130)
    assert.ok(offsetOf(style).every(v => v > 0))
    lift(row(2))
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('在菜单前停下不高亮也不触发位移，松手只保留预览', async t => {
    const { start, state, style, menu, move, lift, pulses } = await heldCard(t)
    t.mock.timers.tick(416)
    for (let distance = 6; distance <= 80; distance += 2) {
        move(start + distance)
        assert.deepEqual(offsetOf(style), [0, 0])
    }
    lift(start + 80)
    assert.deepEqual(pulses, ['light'])
    assert.deepEqual(menu.events, [])
    assert.equal(state.interactive.value, true)
})

test('靠近菜单途中转向侧面，按转向后的距离跟手，不把前一段下滑带回来', async t => {
    const { start, style, move, menu, lift } = await heldCard(t)
    t.mock.timers.tick(416)
    move(start + 60)
    assert.deepEqual(offsetOf(style), [0, 0])
    move(start + 60, 122)
    const [x, y] = offsetOf(style)
    assert.ok(x > 0 && x < 4)
    assert.equal(y, 0)
    lift(start + 60, 122)
    settleSpring(t)
    assert.deepEqual(offsetOf(style), [0, 0])
    assert.deepEqual(menu.events, [])
})

test('首次斜下拖动但方向偏出菜单侧边，仍然保留卡片阻尼位移', async t => {
    const { start, style, move, menu, lift } = await heldCard(t)
    t.mock.timers.tick(416)
    move(start + 18, 175)
    const [x, y] = offsetOf(style)
    assert.ok(x > y && y > 0)
    lift(start + 18, 175)
    assert.deepEqual(menu.events, [])
})

test('开场中插槽重建等值选项和样式，首指高亮及跨行确认不中断', async t => {
    const { move, lift, row, menu, pulses, reads } = await heldCard(t, { menuStyle: { width: '200px' } })
    t.mock.timers.tick(128)
    move(row(0))
    assert.equal(menu.state.activeIndex.value, 0)
    menu.props.options = menu.props.options.map(item => ({ ...item, label: item.label + '!' }))
    await flush()
    assert.equal(menu.state.activeIndex.value, 0)
    menu.props.rootStyle = { width: '200px' }
    await flush()
    assert.equal(menu.state.activeIndex.value, 0)
    t.mock.timers.tick(320)
    move(row(2))
    lift(row(2))
    assert.deepEqual(menu.events, [['select', menu.props.options[2]]])
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('松手后菜单行数变化但外壳大小未变，再次按住副本按新列表位置命中', async t => {
    const { state, start, menu, lift, listBox, reads } = await heldCard(t)
    t.mock.timers.tick(416)
    lift(start)
    const { left, top, width } = listBox()
    menu.props.options = [menu.props.options[0], menu.props.options[2]]
    let extraReads = 0
    menu.state.list.value.getBoundingClientRectAsync = async () => {
        extraReads++
        return box(left, top, width, 104)
    }
    await flush()
    const { group } = await renderOverlay(state)
    const preview = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).props
    preview.onTouchstart(previewEvent(102, start))
    await flush()
    preview.onTouchmove(previewEvent(102, top + 63))
    assert.equal(menu.state.activeIndex.value, 1)
    preview.onTouchend(previewEvent(102, top + 63, true))
    assert.deepEqual(menu.events, [['select', menu.props.options[1]]])
    assert.equal(reads(), 1)
    assert.equal(extraReads, 1)
})

test('同一次更新中切换卡片，为新预览重新挂载菜单及遮罩', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    const first = card(1)
    controller.open(first)
    await flush()
    t.mock.timers.tick(416)
    const old = await renderOverlay(state)
    controller.cancel(first)
    controller.open(card(2))
    await flush()
    const next = await renderOverlay(state)
    assert.notEqual(next.layer.key, old.layer.key)
    assert.deepEqual(first.hidden, [true, false])
})

test('列表排序仅移动原卡时，退场返回最新位置，保持浮层和菜单布局不动', async t => {
    const controller = usePopover()
    const { state, style, rects } = await fixture(t, controller)
    const item = card('排序', box(24, 160, 156, 188))
    controller.open(item)
    await flush()
    t.mock.timers.tick(416)
    const preview = state.ctx.placement.value.preview
    const group = state.layout.value.group
    const target = box(208, 380, 156, 188)
    item.readRect = async () => target
    controller.close()
    assert.equal(state.ctx.phase.value, 'leaving')
    await flush()
    assert.equal(state.layout.value.group, group)
    t.mock.timers.tick(240)
    assert.equal(style['preview.transform'], 'translate(' + (target.left - rects.layer.left - preview.left) + 'px, ' + (target.top - rects.layer.top - preview.top) + 'px) scale(1)')
    assert.deepEqual(item.hidden, [true, false])
})

test('退场中途读到新位置时从当前帧继续，原卡量测超时也不阻塞关闭', async t => {
    const controller = usePopover()
    const { state, style, rects } = await fixture(t, controller)
    const item = card('慢返回', box(24, 160, 156, 188))
    const late = Promise.withResolvers()
    item.readRect = () => late.promise
    controller.open(item)
    await flush()
    t.mock.timers.tick(416)
    controller.close()
    await flush()
    t.mock.timers.tick(96)
    const current = style['preview.transform']
    const preview = state.ctx.placement.value.preview
    const target = box(208, 380, 156, 188)
    late.resolve(target)
    await flush()
    state.ctx.motion.sync()
    assert.equal(style['preview.transform'], current)
    t.mock.timers.tick(144)
    assert.equal(style['preview.transform'], 'translate(' + (target.left - rects.layer.left - preview.left) + 'px, ' + (target.top - rects.layer.top - preview.top) + 'px) scale(1)')

    const stale = Promise.withResolvers()
    item.readRect = () => stale.promise
    controller.open(item)
    await flush()
    t.mock.timers.tick(416)
    controller.close()
    await flush()
    t.mock.timers.tick(240)
    assert.equal(state.ctx.phase.value, 'hidden')
    const next = card('另一张')
    controller.open(next)
    await flush()
    t.mock.timers.tick(416)
    const plan = state.ctx.placement.value
    stale.resolve(box(200, 280, 156, 188))
    await flush()
    assert.equal(state.ctx.placement.value, plan)
    assert.equal(state.ctx.phase.value, 'open')
})

test('退场量测失败沿用原位置，按时恢复原卡和释放遮罩', async t => {
    const controller = usePopover()
    const { state, style, rects } = await fixture(t, controller)
    const item = card('不可量测')
    controller.open(item)
    await flush()
    t.mock.timers.tick(416)
    const preview = state.ctx.placement.value.preview
    item.readRect = async () => { throw new Error('节点不可用') }
    controller.close()
    await flush()
    t.mock.timers.tick(240)
    const x = item.rect.left - rects.layer.left - preview.left
    const y = item.rect.top - rects.layer.top - preview.top
    assert.equal(style['preview.transform'], 'translate(' + x + 'px, ' + y + 'px) scale(1)')
    assert.deepEqual(item.hidden, [true, false])
    assert.equal(state.rendered.value, false)
})

// 同一个菜单贴近不同边缘，观察实际绘制的缩放，避免只测曲线而漏掉渲染时的截断。
for (const [side, anchorY, width] of [['向上', 820, 340], ['向下', 120, 340], ['侧向', 320, 208]]) {
    test(side + '展开长菜单时，远端回弹不超过 8px，峰值前后连续移动', async t => {
        const { state, rects, style } = await fixture(t)
        rects.anchor = box(32, anchorY, 88, 24)
        rects.body = box(0, 0, width, 1200)
        state.open()
        await flush()
        const { originY, height } = state.ctx.placement.value
        const reach = Math.max(originY, height - originY)
        const sample = elapsed => {
            t.mock.timers.tick(elapsed)
            return Number(style['frame.transform'].slice(6, -1))
        }
        const before = sample(peakMs - 16)
        const peak = sample(16)
        const after = sample(16)
        assert.ok(before < peak && peak > after && after > 1)
        assert.ok((peak - 1) * reach <= 8 + 1e-6)
        const halfway = sample((enterMs - peakMs) / 2 - 16)
        assert.ok(Math.abs(halfway - (peak + 1) / 2) < 1e-6)
        assert.equal(sample((enterMs - peakMs) / 2), 1)
        assert.equal(state.ctx.phase.value, 'open')
    })
}

test('长菜单回弹到峰值时收起，下一帧就从画面上的比例开始缩小', async t => {
    const { state, rects } = await fixture(t, undefined, new Set(['APP', 'APP-ANDROID']))
    rects.anchor = box(32, 820, 88, 24)
    rects.body = box(0, 0, 340, 1200)
    state.open()
    await flush()
    t.mock.timers.tick(peakMs)
    const scale = () => Number(state.frameStyle.value.transform.slice(6, -1))
    const peak = scale()
    state.close()
    assert.equal(scale(), peak)
    t.mock.timers.tick(16)
    const closing = scale()
    assert.ok(closing < peak)
    state.open()
    assert.equal(scale(), closing)
    t.mock.timers.tick(80)
    assert.equal(scale(), 1)
})

test('长菜单避开导航栏，保留顶部阴影和回弹空间，不改变按钮的可见范围', async t => {
    const host = await fixture(t)
    const { state, rects, style } = host
    rects.anchor = box(32, 820, 88, 24)
    rects.body = box(0, 0, 340, 1200)
    state.open()
    await flush()
    const panel = state.ctx.placement.value
    assert.equal(panel.top, 24)
    assert.equal(panel.top + panel.height + 8, rects.anchor.top - rects.layer.top)
    await expectScroll(host, true)
    t.mock.timers.tick(peakMs)
    const scale = Number(style['frame.transform'].slice(6, -1))
    assert.ok(scale > 1 && panel.top - (scale - 1) * panel.originY >= 16 - 1e-6)
    const area = box(8, 8, 374, 740)
    const content = box(0, 0, 300, 1100)
    const first = placePopover(area, box(20, 0, 45, 12), content)
    assert.equal(first.top, 24)
    assert.equal(first.top + first.height, 748)
    const side = placePopover(area, box(12, 220, 44, 40), box(0, 0, 160, 1100))
    assert.equal(side.top, 24)
    assert.equal(side.left, 64)
    assert.equal(side.height, 724)
    const tiny = placePopover(box(8, 8, 230, 48), box(60, 10, 130, 44), content)
    assert.equal(tiny.height, 48)
})

test('预览量测未落入固定层时保留原卡，重试成功才显示菜单和遮罩', async t => {
    const controller = usePopover()
    const { state, rects, dim, style } = await fixture(t, controller)
    const item = card('预览')
    rects.preview = box(390, 120, 156, 188)
    controller.open(item)
    assert.match(state.layout.value.group, /^left:0px;/)
    await flush()
    assert.equal(state.ctx.phase.value, 'measuring')
    assert.deepEqual(item.hidden, [])
    assert.ok(dim.every(value => value === 0))
    rects.preview = box(206, 156, 156, 188)
    t.mock.timers.tick(24)
    await flush()
    t.mock.timers.tick(416)
    assert.equal(state.ctx.phase.value, 'open')
    assert.deepEqual(item.hidden, [true])
    assert.equal(style['preview.opacity'], '1')
    assert.equal(dim.at(-1), 1)
})

test('副本持续在屏外时撤销入场，下一次长按同一张卡仍能打开', async t => {
    const controller = usePopover()
    const { state, rects, dim } = await fixture(t, controller)
    const item = card('重试')
    rects.preview = box(20, 844, 156, 188)
    controller.open(item)
    for (let i = 0; i < 4; i++) {
        await flush()
        t.mock.timers.tick(24)
    }
    assert.equal(state.rendered.value, false)
    assert.deepEqual(item.hidden, [false])
    assert.ok(dim.every(value => value === 0))
    rects.preview = box(206, 156, 156, 188)
    assert.ok(controller.open(item))
    await flush()
    t.mock.timers.tick(416)
    assert.equal(state.ctx.phase.value, 'open')
})

test('连续开合同一预览，等待量测时节点替换不会留下空遮罩，打开后重挂会补画', async t => {
    const controller = usePopover()
    const { state, rects, dim, style } = await fixture(t, controller)
    const item = card('同一张')
    for (const key of ['body', 'frame', 'preview']) {
        const late = Promise.withResolvers()
        const rect = rects.preview
        rects.preview = late.promise
        assert.ok(controller.open(item))
        await flush()
        const original = state[key].value
        state[key].value = null
        late.resolve(rect)
        await flush()
        assert.equal(state.ctx.phase.value, 'measuring')
        assert.ok(!item.hidden.at(-1))
        assert.ok(!dim.at(-1))
        rects.preview = rect
        state[key].value = original
        t.mock.timers.tick(24)
        await flush()
        t.mock.timers.tick(416)
        assert.equal(state.ctx.phase.value, 'open')
        state[key].value = null
        await flush()
        for (const field of ['frame', 'body', 'preview']) style[field + '.opacity'] = '0'
        state.ctx.motion.sync()
        for (const field of ['frame', 'body', 'preview']) {
            assert.equal(style[field + '.opacity'], field === key ? '0' : '1')
        }
        state[key].value = original
        await flush()
        assert.equal(style[key + '.opacity'], '1')
        controller.close()
        await flush()
        t.mock.timers.tick(240)
        assert.equal(state.rendered.value, false)
        assert.equal(item.hidden.at(-1), false)
    }
})

// 在同一套宿主几何下切换组件模板及其写入方式，Android 不依赖节点的命令式动画写入。
const android = new Set(['APP', 'APP-ANDROID'])

// 触发器、菜单和浮层使用同一个控制器，只有节点尺寸与时钟由测试提供。
async function heldMenu(t, targets, menuOptions) {
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
    const controller = usePopover()
    const menu = await mount(t, 'context-menu', { controller, menuOptions }, {}, { preview() {} }, targets)
    const trigger = await mount(t, 'popover-trigger', { popover: controller, value: 1 },
        { onPageHide() {}, onPageShow() {} }, {}, targets)
    const { state } = await fixture(t, menu.state.panel, targets)
    const read = t.mock.fn(async () => box(24, 160, 156, 188))
    trigger.state.anchor.value = { getBoundingClientRectAsync: read }
    const finger = { identifier: 1, screenX: 100, screenY: 200 }
    const pulses = []
    t.mock.method(uni, 'vibrateShort', () => pulses.push(Date.now()))
    return {
        controller, menu, state, pulses, read, trigger,
        press() { trigger.state.onTouchStart({ touches: [finger], changedTouches: [finger] }) },
        release() { trigger.state.onTouchEnd({ touches: [], changedTouches: [finger] }) }
    }
}

for (const targets of [new Set(['WEB']), android]) {
    test([...targets].at(-1) + ' 同一次长按只构建一次稳定菜单，展示后仍响应数据变化', async t => {
        const label = ref('收藏')
        const source = t.mock.fn(() => [{ key: 1, label: label.value }])
        const { press, menu, pulses, release, controller } = await heldMenu(t, targets, source)
        press()
        t.mock.timers.tick(100)
        t.mock.timers.tick(260)
        await flush()
        assert.equal(source.mock.callCount(), targets === android ? 1 : 0)
        assert.deepEqual(menu.events, [])
        t.mock.timers.tick(140)
        await flush()
        assert.equal(source.mock.callCount(), 1)
        assert.deepEqual(menu.events, [['open', 1]])
        assert.deepEqual(pulses, targets === android ? [1500] : [])
        release()
        label.value = '取消收藏'
        assert.equal(menu.state.options.value[0].label, '取消收藏')
        assert.equal(source.mock.callCount(), 2)
        controller.close()
        for (let i = 0; i < 26; i++) t.mock.timers.tick(16)
        await flush()
        assert.deepEqual(menu.events, [['open', 1], ['close', 1]])
    })
}

test('预排版后选项读取失败不触发空菜单轻震，同卡再按仍可打开', async t => {
    const fail = ref(false)
    const warn = t.mock.method(console, 'warn', () => {})
    const { state, press, release, pulses, menu, trigger } = await heldMenu(t, android, () => {
        if (fail.value) throw new Error('读取失败')
        return [{ key: 1, label: '收藏' }]
    })
    press()
    t.mock.timers.tick(100)
    t.mock.timers.tick(260)
    await flush()
    assert.equal(state.phase.value, 'preparing')
    // 让长按确认先于关闭旧菜单的 watch 执行。
    fail.value = true
    t.mock.timers.tick(140)
    release()
    await flush()
    t.mock.timers.tick(60)
    t.mock.timers.tick(60)
    trigger.state.onClick()
    assert.equal(warn.mock.callCount(), 1)
    assert.deepEqual(pulses, [])
    assert.deepEqual(trigger.events, [])
    assert.deepEqual(menu.events, [])
    assert.equal(state.phase.value, 'hidden')
    fail.value = false
    press()
    t.mock.timers.tick(500)
    await flush()
    assert.deepEqual(menu.events, [['open', 1]])
    assert.equal(pulses.length, 1)
})

test('原卡量测中取消后释放选项，同卡再按不沿用上次结果，空组仍只轻震三次', async t => {
    let items = [{ key: 'a', label: '收藏' }]
    const source = t.mock.fn(() => items)
    const { press, read, controller, menu, pulses, state } = await heldMenu(t, android, source)
    const late = Promise.withResolvers()
    read.mock.mockImplementationOnce(() => late.promise)
    press()
    t.mock.timers.tick(100)
    t.mock.timers.tick(260)
    await flush()
    assert.equal(read.mock.callCount(), 1)
    controller.close()
    items = [{ options: [] }]
    press()
    t.mock.timers.tick(100)
    t.mock.timers.tick(260)
    late.resolve(box(24, 160, 156, 188))
    await flush()
    t.mock.timers.tick(140)
    t.mock.timers.tick(60)
    t.mock.timers.tick(60)
    assert.equal(source.mock.callCount(), 2)
    assert.equal(read.mock.callCount(), 1)
    assert.equal(state.phase.value, 'hidden')
    assert.deepEqual(menu.events, [])
    assert.deepEqual(pulses, [1860, 1920, 1980])
})

test('量测跨过长按阈值时沿用当前条目，旁路查询不换卡，数据更新不读旧值', async t => {
    const label = ref('收藏')
    const calls = []
    const { press, read, controller, menu, pulses } = await heldMenu(t, android, value => {
        calls.push(value)
        return value === 1 ? [{ key: 1, label: label.value }] : []
    })
    const late = Promise.withResolvers()
    read.mock.mockImplementationOnce(() => late.promise)
    press()
    t.mock.timers.tick(100)
    t.mock.timers.tick(260)
    assert.equal(controller.isEmpty(2), true)
    assert.equal(controller.isEmpty(1), false)
    t.mock.timers.tick(140)
    assert.deepEqual(calls, [1, 2])
    assert.deepEqual(menu.events, [])
    label.value = '取消收藏'
    late.resolve(box(24, 160, 156, 188))
    await flush()
    assert.equal(menu.state.options.value[0].label, '取消收藏')
    assert.deepEqual(calls, [1, 2, 1])
    assert.deepEqual(menu.events, [['open', 1]])
    assert.deepEqual(pulses, [1500])
})

// 两种宿主使用相同的卡片、时钟和量测结果，核对按压、预排版、交接和回落。
async function checkAndroidLift(t, withMenu) {
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', android))
    const controller = usePopover()
    const context = withMenu ? await mount(t, 'context-menu', {
        controller, menuOptions: [{ key: 'star', label: '收藏' }]
    }, {}, { preview() {} }, android) : null
    const { state } = await fixture(t, context?.state.panel ?? controller, android)
    const trigger = await mount(t, 'popover-trigger', {
        popover: controller, value: 1, rootStyle: { borderRadius: '16px', overflow: 'hidden' }
    }, { onPageHide() {}, onPageShow() {} }, {}, android)
    const card = trigger.state
    card.anchor.value = { getBoundingClientRectAsync: async () => box(24, 160, 156, 188) }
    const finger = { identifier: 1, screenX: 100, screenY: 200 }
    for (const cancel of [true, false]) {
        card.onTouchStart({ touches: [finger], changedTouches: [finger] })
        t.mock.timers.tick(100)
        assert.equal(card.contentStyle.value.transform, 'scale(1)')
        assert.equal(card.lifting.value, true)
        assert.equal(card.shadowMotion.value.opacity, 0)
        t.mock.timers.tick(259)
        assert.ok(card.shadowMotion.value.opacity > 0 && card.shadowMotion.value.opacity < 1)
        assert.equal(card.shadowMotion.value.transform, card.contentStyle.value.transform)
        await flush()
        assert.equal(state.phase.value, 'hidden')
        assert.equal(card.rootStyle.value.overflow, 'visible')
        assert.equal(card.contentStyle.value.borderRadius, '16px')
        assert.equal(card.contentStyle.value.overflow, 'hidden')
        t.mock.timers.tick(1)
        await flush()
        assert.equal(state.phase.value, 'preparing')
        assert.equal(state.request.value.previewRadius, '16px')
        assert.ok(state.request.value.scale > 1 && state.request.value.scale < 1.07)
        assert.equal(card.hidden.value, false)
        if (context) assert.deepEqual(context.events, [])
        if (cancel) {
            card.onTouchEnd({ touches: [], changedTouches: [finger] })
            t.mock.timers.tick(150)
            await flush()
            assert.equal(card.rootStyle.value.overflow, 'hidden')
            assert.equal(card.lifting.value, false)
            assert.equal(card.shadowMotion.value.opacity, 0)
            assert.equal(state.phase.value, 'hidden')
        }
    }
    const prepared = state.request.value
    t.mock.timers.tick(140)
    await flush()
    assert.equal(state.request.value, prepared)
    assert.equal(card.hidden.value, true)
    assert.equal(card.lifting.value, false)
    assert.equal(state.previewShadowStyle.value.opacity, 1)
    assert.match(state.previewStyle.value.transform, /scale\(1\.07\)$/)
    if (context) assert.deepEqual(context.events, [['open', 1]])
    t.mock.timers.tick(416)
    assert.match(state.previewStyle.value.transform, /scale\(1\.14\)$/)
    controller.close()
    await flush()
    t.mock.timers.tick(112)
    assert.ok(state.previewShadowStyle.value.opacity > 0 && state.previewShadowStyle.value.opacity < 1)
    t.mock.timers.tick(112)
    assert.equal(state.previewShadowStyle.value.opacity, 0)
    assert.match(state.previewStyle.value.transform, /scale\(1\)$/)
    t.mock.timers.tick(32)
    assert.equal(card.hidden.value, false)
    assert.equal(card.contentStyle.value.transform, 'scale(1)')
}

test('安卓长按预览只在最后 140 毫秒预排版，副本从原卡接续放大', t => checkAndroidLift(t, false))
test('安卓自绘长按菜单只在最后 140 毫秒预排版，副本从原卡接续放大', t => checkAndroidLift(t, true))

test('安卓定位层有尺寸但仍在屏幕原点时，重新挂接并用新坐标入场', async t => {
    const { state, rects } = await fixture(t, undefined, android, { pageBody: { top: 68 } })
    const writes = []
    state.layer.value.style.setProperty = (name, value) => writes.push([name, value])
    rects.layer.top = -68
    state.open()
    await flush()
    assert.equal(state.ctx.phase.value, 'measuring')
    assert.equal(state.ctx.placement.value, null)
    assert.deepEqual(writes, [['position', 'absolute'], ['position', 'fixed']])
    rects.layer.top = 0
    t.mock.timers.tick(24)
    await flush()
    assert.equal(state.ctx.phase.value, 'entering')
    assert.equal(state.ctx.placement.value.top, 168)
    assert.equal(writes.length, 2)
})

test('安卓定位层持续失效时释放遮罩，重试中关闭后不影响下次打开', async t => {
    const { state, rects, style } = await fixture(t, undefined, android, { pageBody: { top: 68 } })
    rects.layer.top = -68
    state.open()
    for (let i = 0; i < 4; i++) {
        await flush()
        t.mock.timers.tick(24)
    }
    assert.equal(state.rendered.value, false)
    assert.equal(state.blocking.value, false)
    state.open()
    await flush()
    state.close()
    delete style['layer.position']
    rects.layer.top = -12
    state.open()
    await flush()
    t.mock.timers.tick(368)
    await flush()
    assert.equal(state.ctx.phase.value, 'open')
    assert.equal(state.ctx.placement.value.top, 180)
    assert.equal(style['layer.position'], undefined)
})

test('安卓普通弹层首次打开才挂载定位层，反复开合只替换遮罩和内容', async t => {
    const { state } = await fixture(t, undefined, android)
    assert.equal(await renderLayer(state, android), undefined)
    let previous
    for (const action of ['close', 'toggle', 'close']) {
        state.open()
        await flush()
        t.mock.timers.tick(368)
        const nodes = await renderOverlay(state, android)
        assert.doesNotMatch(nodes.layer.props.class, /mio-popover-inactive/)
        assert.equal(nodes.frame.props.style.opacity, 1)
        assert.equal(nodes.mask.props.transparent, true)
        if (previous) {
            assert.equal(nodes.layer.key, previous.layer.key)
            assert.ok(nodes.layer.props.style.zIndex > previous.layer.props.style.zIndex)
            assert.notEqual(nodes.mask.key, previous.mask.key)
            assert.notEqual(nodes.group.key, previous.group.key)
        }
        previous = nodes
        state[action]()
        t.mock.timers.tick(128)
        await flush()
        const idle = await renderLayer(state, android)
        assert.equal(idle.key, nodes.layer.key)
        assert.match(idle.props.class, /mio-popover-inactive/)
        assert.ok(!idle.children.some(node => node.type === 'mio-mask' || node.props?.class?.includes('mio-popover-group')))
    }
})

test('安卓模板把拖动样式挂在预览外层，固定菜单与卡片缩放各自独立', async t => {
    const { state, start, move, lift, row, menu, options } = await heldCard(t, { prepare: true })
    t.mock.timers.tick(416)
    const { group, frame } = await renderOverlay(state, android)
    move(start - 40, 180)
    const moved = await renderOverlay(state, android)
    const preview = moved.group.children.find(node => node.props?.ref === 'dragEl')
    assert.ok(preview.props.class.split(' ').includes('mio-popover-preview'))
    assert.ok(preview.props.class.split(' ').includes('mio-overflow-visible'))
    assert.match(preview.props.style.transform, /^translate\(/)
    assert.match(preview.children[0].props.style.transform, /scale\(/)
    assert.deepEqual(moved.group.props.style, group.props.style)
    assert.deepEqual(moved.frame.props.style, frame.props.style)
    lift(row(2))
    assert.deepEqual(menu.events, [['select', options[2]]])
})

test('安卓预排版后长按不松手，屏底卡片入场中仍可滑选，松手只应用一次', async t => {
    const { menu, state, trigger, move, lift, pulses, row, reads, options } = await heldCard(t, { bottom: true, prepare: true })
    assert.equal(state.phase.value, 'entering')
    t.mock.timers.tick(112)
    move(row(0))
    assert.equal(menu.state.activeIndex.value, 0)
    move(row(2))
    lift(row(2))
    trigger.state.onClick()
    assert.deepEqual(trigger.events, [])
    assert.deepEqual(menu.events, [['select', options[2]]])
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.equal(reads(), 1)
})

test('安卓长按只保留共享定位层，提前松手和滑动不挡页面，长按确认才显示和振动', async t => {
    const popover = usePopover()
    const { state } = await fixture(t, popover, android)
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const item = { id: 1 }
    const trigger = await mount(t, 'popover-trigger', { popover, value: item }, { onPageHide() {}, onPageShow() {} }, {}, android)
    let reads = 0
    trigger.state.anchor.value = { getBoundingClientRectAsync: async () => {
        reads++
        return box(24, 160, 156, 188)
    } }
    const point = { identifier: 2, screenX: 100, screenY: 200, clientX: 100, clientY: 200 }
    const down = { touches: [point], changedTouches: [point] }
    const up = { touches: [], changedTouches: [point] }
    const idle = await renderLayer(state, android)
    assert.match(idle.props.class, /mio-popover-inactive/)
    assert.ok(!idle.children.some(node => node.type === 'mio-mask' || node.props?.class?.includes('mio-popover-group')))
    for (const action of ['tap', 'scroll', 'hold']) {
        trigger.state.onTouchStart(down)
        t.mock.timers.tick(100)
        t.mock.timers.tick(399)
        await flush()
        const before = await renderOverlay(state, android)
        assert.equal(state.phase.value, 'preparing')
        assert.ok(state.ctx.placement.value)
        assert.equal(before.layer.key, idle.key)
        assert.equal(before.mask, undefined)
        assert.match(before.layer.props.class, /mio-popover-inactive/)
        assert.equal(trigger.state.hidden.value, false)
        assert.deepEqual(pulses, [])
        if (action === 'scroll') {
            const moved = { ...point, screenY: 220 }
            trigger.state.onTouchMove({ touches: [moved], changedTouches: [moved] })
        } else if (action === 'hold') {
            t.mock.timers.tick(1)
            await flush()
            const after = await renderOverlay(state, android)
            assert.equal(after.layer.key, idle.key)
            assert.equal(after.group.key, before.group.key)
            assert.equal(after.mask.props.contained, true)
            assert.doesNotMatch(after.layer.props.class, /mio-popover-inactive/)
            assert.equal(state.phase.value, 'entering')
            assert.equal(trigger.state.hidden.value, true)
            assert.deepEqual(pulses, ['light'])
        }
        trigger.state.onTouchEnd(up)
        trigger.state.onClick()
        t.mock.timers.tick(416)
        if (action === 'hold') {
            popover.close()
            await flush()
            t.mock.timers.tick(224)
            assert.equal(trigger.state.hidden.value, true)
            t.mock.timers.tick(16)
            assert.equal(trigger.state.hidden.value, false)
            assert.equal(state.rendered.value, true)
        }
        t.mock.timers.tick(16)
        await flush()
        assert.equal(state.phase.value, 'hidden')
        assert.equal(trigger.state.hidden.value, false)
        assert.equal((await renderLayer(state, android)).key, idle.key)
    }
    assert.equal(reads, 4) // 三次按住各一次，收起时校正位置一次。
    assert.deepEqual(trigger.events, [['click', item]])
})

test('安卓确认长按时量测尚未返回，继续使用原请求，取消后迟到的量测不影响下一张', async t => {
    const controller = usePopover()
    const { state, rects } = await fixture(t, controller, android)
    const slow = Promise.withResolvers()
    const body = rects.body
    rects.body = slow.promise
    const first = card('a'), next = card('b')
    assert.ok(controller.prepare(first))
    await flush()
    assert.equal(controller.open(next), false)
    assert.ok(controller.open(first))
    assert.equal(state.phase.value, 'measuring')
    assert.deepEqual(first.hidden, [])
    controller.cancel(first)
    rects.body = body
    assert.ok(controller.prepare(next))
    await flush()
    slow.resolve(body)
    await flush()
    assert.equal(state.phase.value, 'preparing')
    assert.deepEqual(next.hidden, [])
    assert.ok(controller.open(next))
    assert.equal(state.phase.value, 'entering')
    assert.deepEqual(next.hidden, [true])
    assert.deepEqual(first.hidden, [false])
})

test('安卓普通弹层首帧已有独立阴影，跟随面板的缩放和圆角，退场移除投影节点', async t => {
    const { state, props, style } = await fixture(t, undefined, android)
    props.rootStyle = { borderRadius: '14px' }
    state.open()
    await flush()
    t.mock.timers.tick(32)
    const { frame, surface, mask } = await renderOverlay(state, android)
    assert.equal(mask.props.contained, true)
    assert.equal(mask.props.transparent, true)
    const shadow = node => node.children.find(child => child.props?.class === 'mio-popover-shadow')
    assert.equal(shadow(frame).props.style.borderRadius, '14px')
    assert.ok(frame.props.style.opacity > 0 && frame.props.style.opacity < 1)
    const shell = await mount(t, surfacePath, surface.props, {}, {}, android)
    const plain = await renderTemplate(surfacePath, shell.state, {}, android)
    assert.match(plain.props.class, /mio-popover-plain/)
    assert.doesNotMatch(preprocess(mioSource(surfacePath), android), /box-shadow:/)
    t.mock.timers.tick(368)
    assert.equal((await renderOverlay(state, android)).frame.props.style.opacity, 1)
    assert.equal(style['frame.opacity'], undefined)
    state.close()
    const closing = await renderOverlay(state, android)
    assert.equal(shadow(closing.frame), undefined)
    assert.ok(closing.surface)
    assert.ok(closing.mask)
})

test('安卓长距离回程到位后才恢复原卡，交接中隐藏页面或换卡不会误收新预览', async t => {
    const controller = usePopover()
    const { state, hide, show, dim } = await fixture(t, controller, android)
    for (const action of ['正常', '归位时隐藏', '交接时取消']) {
        const item = card(action, box(24, 745, 156, 188))
        assert.ok(controller.open(item))
        await flush()
        t.mock.timers.tick(416)
        const { source, preview } = state.ctx.placement.value
        assert.ok(source.top - preview.top > 150)
        controller.close()
        await flush()
        t.mock.timers.tick(208)
        assert.deepEqual(item.hidden, [true])
        t.mock.timers.tick(16)
        assert.equal(dim.at(-1), 0)
        assert.equal(state.previewStyle.value.transform,
            'translate(' + (source.left - preview.left) + 'px, ' + (source.top - preview.top) + 'px) scale(1)')
        assert.deepEqual(item.hidden, [true])
        if (action === '归位时隐藏') hide()
        else {
            t.mock.timers.tick(16)
            assert.deepEqual(item.hidden, [true, false])
            assert.equal(state.rendered.value, true)
            assert.equal(state.previewStyle.value.opacity, 1)
            if (action === '正常') t.mock.timers.tick(16)
            else controller.cancel(item)
        }
        assert.equal(state.rendered.value, false)
        assert.equal(state.transparentMask.value, false, '卸载旧预览时不触发透明遮罩的 visible 开关')
        if (action === '归位时隐藏') show()
        const next = card('下一张')
        assert.ok(controller.open(next))
        await flush()
        t.mock.timers.tick(64)
        assert.equal(state.request.value, next)
        assert.deepEqual(item.hidden, [true, false])
        assert.deepEqual(next.hidden, [true])
        controller.cancel(next)
    }
})

test('安卓必要动效跳过预览开合，归位仍隔帧交接原卡，隐藏后不再通知', async t => {
    const controller = usePopover()
    const { state, props, hide, dim } = await fixture(t, controller, android)
    props.motion = 'essential'
    await flush()
    for (const interrupt of [false, true]) {
        const events = []
        const item = { ...card('预览'), onPreview: event => events.push(event) }
        assert.ok(controller.open(item))
        await flush()
        assert.equal(state.phase.value, 'open')
        assert.equal(state.frameStyle.value.opacity, 1)
        assert.equal(dim.at(-1), 1)
        state.onPreviewClick()
        assert.equal(state.phase.value, 'leaving')
        assert.equal(dim.at(-1), 0)
        assert.deepEqual(item.hidden, [true])
        t.mock.timers.tick(16)
        assert.deepEqual(item.hidden, [true, false])
        assert.deepEqual(events, ['open', 'click'])
        if (interrupt) hide()
        t.mock.timers.tick(16)
        assert.deepEqual(events, ['open', 'click', 'release'])
        assert.deepEqual(item.hidden, [true, false])
        assert.equal(state.blocking.value, false)
    }
})

test('安卓同一张卡片反复开合，重建节点时模板仍带有预览、面板和内容的可见终态', async t => {
    const controller = usePopover()
    const { state, dim } = await fixture(t, controller, android)
    const item = card('同卡重开')
    for (let i = 0; i < 6; i++) {
        assert.ok(controller.open(item))
        await flush()
        t.mock.timers.tick(416)
        for (const key of ['frame', 'preview', 'body']) {
            const previous = state[key].value
            state[key].value = { getBoundingClientRectAsync: previous.getBoundingClientRectAsync }
        }
        await flush()
        const { group, frame, scroll, mask } = await renderOverlay(state, android)
        assert.equal(mask.props.contained, true)
        assert.equal(mask.props.transparent, false)
        const copy = group.children.find(node => node.props?.class?.split(' ').includes('mio-popover-preview')).children[0]
        const body = scroll.children.find(node => node.props?.class === 'mio-popover-flow').children[0]
        for (const node of [copy, frame, body]) assert.equal(node.props.style.opacity, 1)
        assert.match(copy.props.style.transform, /scale\(/)
        assert.equal(frame.props.style.transform, 'scale(1)')
        assert.equal(dim.at(-1), 1)
        controller.close()
        await flush()
        t.mock.timers.tick(224)
        t.mock.timers.tick(16)
        t.mock.timers.tick(16)
        assert.equal(state.rendered.value, false)
        assert.equal(item.hidden.at(-1), false)
    }
})

test('动态锚点共用普通面板，透明遮罩、无预览副本，重排后刷新并只释放一次', async t => {
    const controller = usePopover()
    const { state, dim } = await fixture(t, controller)
    const calls = []
    let x = 40
    const request = {
        value: { id: 2 }, readRect: async () => box(x, 120, 40, 40),
        onClose: () => calls.push('closing'), onClosed: () => calls.push('closed')
    }
    assert.equal(controller.openAt(request), true)
    assert.equal(controller.openAt(request), false)
    await flush()
    t.mock.timers.tick(360)
    assert.equal(state.ctx.phase.value, 'open')
    assert.equal(state.slotValue.value.id, 2)
    assert.equal(state.ctx.request.value, null)
    assert.equal(state.ctx.placement.value.left, 40)
    assert.equal(state.transparentMask.value, true)
    assert.equal(state.ctx.layout.value.preview, undefined)
    assert.deepEqual(dim, [])
    x = 80
    controller.refresh()
    await flush()
    assert.equal(state.ctx.placement.value.left, 80)
    const { mask } = await renderOverlay(state)
    mask.props.onClick({})
    controller.close()
    assert.deepEqual(calls, ['closing'])
    assert.equal(state.slotValue.value.id, 2)
    t.mock.timers.tick(180)
    await flush()
    assert.deepEqual(calls, ['closing', 'closed'])
    assert.equal(state.slotValue.value, undefined)
    assert.equal(state.ctx.dynamicAnchor.value, null)
})

test('页面隐藏和卸载时关闭回调不能重开弹层，回到前台仍可接受新请求', async t => {
    const controller = usePopover()
    const { state, hide, show, unmount } = await fixture(t, controller, android)
    const prepare = controller.prepare
    const events = []
    const next = card('下一张')
    const anchor = {
        value: '当前',
        readRect: async () => box(24, 180, 48, 48),
        onClosed() { events.push(controller.open(next)) }
    }
    for (const leave of [hide, unmount]) {
        assert.equal(controller.openAt(anchor), true)
        await flush()
        leave()
        await flush()
        assert.equal(events.pop(), false)
        assert.equal(controller.openAt(anchor), false)
        assert.equal(prepare(next), false)
        assert.equal(state.blocking.value, false)
        assert.equal(state.request.value, null)
        assert.deepEqual(next.hidden, [])
        if (leave === hide) show()
    }
})

test('普通锚点的延迟调用不会让离页或已销毁的面板重新量测', async t => {
    const { state, hide, show, unmount } = await fixture(t)
    const read = t.mock.method(state.body.value, 'getBoundingClientRectAsync')
    hide()
    state.open()
    await flush()
    assert.equal(read.mock.callCount(), 0)
    show()
    state.toggle()
    await flush()
    assert.equal(read.mock.callCount(), 1)
    unmount()
    state.toggle()
    await flush()
    assert.equal(read.mock.callCount(), 1)
    assert.equal(state.rendered.value, false)
})

test('安卓切换控制器后，之前保存的预排版函数不能再占用宿主', async t => {
    const first = usePopover()
    const second = usePopover()
    const { props } = await fixture(t, first, android)
    const prepare = first.prepare
    props.controller = second
    await flush()
    assert.equal(prepare(card('已失效')), false)
    assert.equal(second.open(card('当前')), true)
})

test('同一轮连续刷新只量测一次，排队后立即关闭不再读取节点', async t => {
    const { state, rects } = await fixture(t)
    state.open()
    await flush()
    t.mock.timers.tick(enterMs)
    assert.equal(state.phase.value, 'open')
    const read = t.mock.method(state.body.value, 'getBoundingClientRectAsync')
    for (let i = 0; i < 10; i++) {
        rects.anchor.left += 5
        state.refresh()
    }
    await flush()
    assert.equal(state.ctx.placement.value.left, 90)
    assert.equal(read.mock.callCount(), 1)
    state.refresh()
    state.close()
    await flush()
    assert.equal(read.mock.callCount(), 1)
})

test('首轮量测未返回时锚点已经移位，入场直接使用刷新后的位置', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    const pending = Promise.withResolvers()
    let rect = pending.promise
    controller.openAt({ value: '成员', readRect: async () => rect })
    await flush()
    rect = box(100, 220, 40, 40)
    controller.refresh()
    pending.resolve(box(20, 120, 40, 40))
    await flush()
    assert.equal(state.phase.value, 'entering')
    assert.equal(state.ctx.placement.value.left, 100)
    assert.equal(state.ctx.placement.value.top, 180)
})

test('面板打开后连续移动锚点，旧坐标晚回时保留原位置，等最新结果再定位', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    let rect = box(20, 120, 40, 40)
    controller.openAt({ value: '成员', readRect: async () => rect })
    await flush()
    t.mock.timers.tick(enterMs)
    assert.equal(state.phase.value, 'open')
    const placement = state.ctx.placement
    const start = placement.value
    const first = Promise.withResolvers()
    const second = Promise.withResolvers()
    rect = first.promise
    controller.refresh()
    await flush()
    rect = second.promise
    controller.refresh()
    first.resolve(box(60, 200, 40, 40))
    await flush()
    assert.equal(placement.value, start)
    second.resolve(box(100, 280, 40, 40))
    await flush()
    assert.equal(placement.value.left, 100)
    assert.equal(placement.value.top, 240)
})

test('动态锚点量测中取消、离页与重新打开不会串到下一个成员', async t => {
    const controller = usePopover()
    const { state, hide } = await fixture(t, controller)
    const events = []
    let resolve
    controller.openAt({ value: 1, readRect: () => new Promise(done => { resolve = done }),
        onClose: () => events.push('close'), onClosed: () => events.push('done') })
    await flush()
    controller.close()
    assert.deepEqual(events, ['close', 'done'])
    assert.equal(controller.openAt({ value: 2, readRect: async () => box(120, 200, 48, 48),
        onClosed: () => events.push('left') }), true)
    resolve(box(20, 190, 48, 48))
    await flush()
    t.mock.timers.tick(360)
    assert.equal(state.slotValue.value, 2)
    assert.equal(state.ctx.phase.value, 'open')
    hide()
    assert.deepEqual(events, ['close', 'done', 'left'])
    assert.equal(state.blocking.value, false)
})

// 从模板读取真正传给业务内容的关闭函数，保留旧函数模拟异步操作晚返回。
async function contentClose(state) {
    let close
    await renderTemplate('components/mio-popover/mio-popover.uvue', state, {
        default(slot) { close = slot.close; return [h('view')] }
    })
    assert.equal(typeof close, 'function')
    return close
}

test('动态锚点复用同一请求时，上一轮插槽异步关闭不会收起新内容', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    const events = []
    const request = { value: 'A', readRect: async () => box(20, 160, 44, 44),
        onClose: () => events.push('close'), onClosed: () => events.push('done') }
    controller.openAt(request)
    await flush()
    t.mock.timers.tick(360)
    const previous = await contentClose(state)
    controller.close()
    t.mock.timers.tick(160)
    assert.equal(controller.openAt(request), true)
    await flush()
    t.mock.timers.tick(360)
    previous()
    assert.equal(state.phase.value, 'open')
    assert.deepEqual(events, ['close', 'done'])
    const current = await contentClose(state)
    current()
    current()
    t.mock.timers.tick(160)
    assert.deepEqual(events, ['close', 'done', 'close', 'done'])
})

test('普通锚点退场中反向重开，旧关闭失效，本轮关闭跨重测仍有效', async t => {
    const { state, rects } = await fixture(t)
    state.open()
    await flush()
    t.mock.timers.tick(360)
    const previous = await contentClose(state)
    state.close()
    t.mock.timers.tick(48)
    state.toggle()
    const current = await contentClose(state)
    previous()
    t.mock.timers.tick(360)
    await flush()
    assert.equal(state.phase.value, 'open')
    rects.body.height += 40
    state.refresh()
    await flush()
    current()
    t.mock.timers.tick(160)
    assert.equal(state.phase.value, 'hidden')
})

test('关闭通知异常时仍释放遮罩，量测取消和正常退场都只通知一次', async t => {
    const controller = usePopover()
    const { state } = await fixture(t, controller)
    const log = t.mock.method(console, 'warn', () => {})
    const events = []
    for (const settled of [true, false]) {
        function fail(name) {
            events.push(name)
            if (!settled) return Promise.reject(new Error(name))
            throw new Error(name)
        }
        const request = { value: 1, readRect: async () => box(20, 160, 44, 44),
            onClose: () => fail('close'), onClosed: () => fail('done') }
        assert.equal(controller.openAt(request), true)
        if (settled) {
            await flush()
            t.mock.timers.tick(360)
        }
        controller.close()
        controller.close()
        t.mock.timers.tick(160)
        await flush()
        assert.equal(state.blocking.value, false)
        assert.equal(state.phase.value, 'hidden')
    }
    assert.deepEqual(events, ['close', 'done', 'close', 'done'])
    assert.equal(log.mock.callCount(), 4)
})

test('普通短菜单保留完整回弹，长按长菜单限制回弹距离，两者都在落定后开放点击', async t => {
    const controller = usePopover()
    const { state, style, rects } = await fixture(t, controller)
    controller.openAt({ value: 1, readRect: async () => box(20, 180, 44, 44) })
    await flush()
    t.mock.timers.tick(128)
    assert.equal(state.interactive.value, false)
    assert.equal(style['body.opacity'], '1')
    t.mock.timers.tick(peakMs - 128)
    assert.equal(style['frame.transform'], 'scale(1.027)')
    t.mock.timers.tick(enterMs - peakMs - 16)
    assert.equal(state.interactive.value, false)
    t.mock.timers.tick(16)
    assert.equal(state.interactive.value, true)
    assert.equal(style['frame.transform'], 'scale(1)')
    assert.ok(!(await renderOverlay(state)).frame.children.some(v => v.props?.class === 'mio-popover-guard'))
    controller.close()
    t.mock.timers.tick(128)
    rects.body = box(0, 0, 208, 1200)
    controller.open(card(2))
    await flush()
    // 长按预览先抬起卡片，菜单延后 48ms 展开，绕自身顶边缩放。
    t.mock.timers.tick(48 + peakMs)
    const peak = Number(style['frame.transform'].match(/scale\((.+)\)/)[1])
    const { height, scrollable } = state.ctx.placement.value
    assert.ok(scrollable && peak > 1 && (peak - 1) * height <= 8 + 1e-6)
    t.mock.timers.tick(300 - 48 - peakMs - 16)
    assert.equal(state.interactive.value, false)
    t.mock.timers.tick(16)
    assert.equal(state.interactive.value, true)
    assert.match(style['preview.transform'], /scale\(1\.03\)/)
})

test('异步片单三行变五行时保留下侧展开，重测和收短不换边，移动锚点后重新选边', async t => {
    const { state, rects } = await fixture(t)
    rects.layer = box(0, 0, 375, 640)
    rects.anchor = box(262, 390, 82, 32)
    rects.frame = rects.viewport = rects.layer
    rects.body = box(0, 0, 216, 156)
    state.ctx.branches.value = 1
    state.open()
    await flush()
    t.mock.timers.tick(360)
    await flush()
    const placement = state.ctx.placement
    assert.equal(placement.value.top, 430)
    const update = state.ctx.visibility.resizeMenu(156, 260)
    let capped
    for (const height of [156, 182, 202, 208, 234, 260]) {
        rects.body.height = height
        update(height)
        assert.equal(placement.value.top, 430)
        assert.equal(placement.value.height, Math.min(height, 202))
        assert.equal(placement.value.scrollable, height > 202)
        if (height === 208) capped = placement.value
        if (height > 208) assert.equal(placement.value, capped)
    }
    await flush()
    assert.equal(placement.value.top, 430)
    assert.equal(placement.value.height, 202)
    assert.equal(state.scrollable.value, true)
    const shrink = state.ctx.visibility.resizeMenu(260, 156)
    for (const height of [234, 202, 180, 156]) {
        rects.body.height = height
        shrink(height)
        assert.equal(placement.value.top, 430)
        assert.equal(placement.value.height, Math.min(height, 202))
        assert.equal(placement.value.scrollable, height > 202)
    }
    await flush()
    assert.equal(placement.value.top, 430)
    assert.equal(state.scrollable.value, false)
    rects.anchor.top = 580
    state.refresh()
    await flush()
    assert.equal(placement.value.top, 416)
    rects.body.height = 52
    state.refresh()
    await flush()
    assert.equal(placement.value.top, 520)
})

test('屏底只容一行时，加载完成先换到上方再增高，展开途中不穿过触发按钮', async t => {
    const { state, rects } = await fixture(t)
    rects.layer = box(0, 0, 375, 640)
    rects.anchor = box(140, 540, 82, 32)
    rects.frame = rects.viewport = rects.layer
    rects.body = box(0, 0, 216, 52)
    state.open()
    await flush()
    t.mock.timers.tick(enterMs)
    assert.equal(state.phase.value, 'open')
    const placement = state.ctx.placement
    assert.equal(placement.value.top, 580)
    const update = state.ctx.visibility.resizeMenu(52, 260)
    for (const height of [78, 104, 156, 208, 260]) {
        rects.body.height = height
        update(height)
        assert.equal(placement.value.top + placement.value.height, 532)
        assert.equal(placement.value.originY, height)
    }
    await flush()
    assert.equal(placement.value.top, 272)
})

test('同一锚点上方和侧边内容更新保持方向，失去操作空间才换边', () => {
    const area = box(8, 8, 359, 624)
    const anchor = box(140, 390, 82, 32)
    const small = box(0, 0, 216, 52)
    const top = placePopover(area, anchor, box(0, 0, 216, 260))
    assert.equal(placePopover(area, anchor, small, false, top).top, 330)
    const side = placePopover(area, anchor, box(0, 0, 110, 480))
    assert.equal(placePopover(area, anchor, box(0, 0, 110, 52), false, side).left, side.left)
    // 贴顶锚点的中心落在阴影预留区，右侧面板此时绕左上角缩放。
    const corner = box(18, 0, 44, 24)
    const right = placePopover(area, corner, box(0, 0, 110, 620))
    assert.equal(right.originY, 0)
    assert.equal(right.left, 70)
    assert.equal(placePopover(area, corner, small, false, right).left, right.left)
    const edge = box(140, 540, 82, 32)
    const bottom = placePopover(area, edge, small)
    assert.equal(bottom.top, 580)
    assert.equal(placePopover(area, edge, small, true, bottom).top, 480)
})
