import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { computed, createRenderer, h, nextTick, onUnmounted, ref } from 'vue'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'

const weixin = new Set(['MP-WEIXIN'])
const module = { exports: {} }
Function('module', readFileSync(mioSource('shared/mio/drag-guard.wxs'), 'utf8'))(module)
const guard = module.exports
const noop = () => {}
const touch = screenY => ({ changedTouches: [{ identifier: 1, screenY, screenX: 80 }], touches: [], preventDefault: noop })

// 记录写到各原生视图的裁剪配置，保留真实的形态判断和组件监听。
const corners = new Map()
export const hasNativeCorner = () => true
export const readScreenRadius = () => 20
export const clearCorner = id => { corners.delete(id) }
export function applyCorner(options) {
    corners.set(options.elementId, options)
    return true
}
export const onResize = noop
const pageShowHooks = new Set()
const pageHideHooks = new Set()
export function onPageHide(callback) {
    pageHideHooks.add(callback)
    onUnmounted(() => pageHideHooks.delete(callback))
}
const hidePage = () => pageHideHooks.forEach(callback => callback())
export function onPageShow(callback) {
    pageShowHooks.add(callback)
    onUnmounted(() => pageShowHooks.delete(callback))
}
const showPage = () => pageShowHooks.forEach(callback => callback())

function mockSheetBridge(t) {
    const bridge = registerHooks({
        resolve(id, context, next) {
            const source = context.parentURL?.split('?')[0] ?? ''
            const sheet = source.includes('/shared/mio/sheet/') || source.includes('/components/mio-sheet/')
            if ((id === '@/uni_modules/mio-native-corner' && (sheet || source.endsWith('/utils/mio/corner-curve.ts'))) ||
                (id === '@dcloudio/uni-app' && (sheet || source.endsWith('/utils/mio/form-factor.ts')))) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        }
    })
    t.after(() => { bridge.deregister(); corners.clear() })
}

async function mountSheetCard(t, targets) {
    mockSheetBridge(t)
    const result = await mount(t, 'sheet', { mode: 'card' }, {
        useFormFactor: noop, useBackManager: noop, watchSheetWindow: () => noop,
        createSheetVisibility: () => ({ mount: noop, dispose: noop })
    }, {}, targets)
    result.state.ctx.win.value = { width: 390, screenW: 390, screenH: 844, areaH: 844 }
    return result
}

test('iOS 卡片磨砂背景随底角裁剪，开启液态玻璃后只保留其他面板样式', async t => {
    const { state, props } = await mountSheetCard(t)
    const background = { backgroundColor: 'rgba(255, 255, 255, 0.62)', backdropFilter: 'blur(12px)' }
    props.rootStyle = { ...background, opacity: 0.9 }
    await nextTick()
    assert.equal(state.useNativeBackdrop.value, true)
    assert.deepEqual(state.nativeBackdropStyle.value, background)
    assert.equal(state.resolvedPanelStyle.value.backdropFilter, undefined)
    assert.equal(state.resolvedPanelStyle.value.backgroundColor, undefined)
    assert.equal(state.resolvedPanelStyle.value.opacity, 0.9)

    props.glass = { enabled: true }
    await nextTick()
    assert.equal(state.glassSurface.value.enabled, true)
    assert.deepEqual(state.nativeBackdropStyle.value, {})
    assert.equal(state.resolvedPanelStyle.value.opacity, 0.9)
    props.mode = 'drawer'
    await nextTick()
    assert.equal(state.resolvedPanelStyle.value.backdropFilter, undefined)
    props.glass = { enabled: false }
    await nextTick()
    assert.equal(state.resolvedPanelStyle.value.backdropFilter, 'blur(12px)')
    assert.equal(state.resolvedPanelStyle.value.backgroundColor, background.backgroundColor)
})

test('iOS 贴底卡片允许关闭按钮溢出，正文单独沿背景底角裁剪，切换形态后不残留', async t => {
    const { state, props } = await mountSheetCard(t)
    const phone = state.ctx.win.value
    state.ctx.shown.value = true
    state.panelEl.value = { style: { setProperty: noop } }
    state.nativeBackdropEl.value = {}
    state.mainEl.value = {}
    await nextTick()
    assert.equal(state.overflowClass.value, 'mio-overflow-visible')
    assert.equal(corners.get(state.panelId).clipsToBounds, false)
    for (const id of [state.nativeBackdropId, state.mainId]) {
        assert.equal(corners.get(id).curve.fit, true)
        assert.equal(corners.get(id).clipsToBounds, true)
    }
    assert.equal(corners.get(state.mainId).radii.top, 0)
    assert.deepEqual(state.mainStyle.value, { overflow: 'hidden' })

    props.allowGlassOverflow = false
    await nextTick()
    assert.equal(corners.get(state.panelId).clipsToBounds, true)
    assert.equal(corners.has(state.mainId), false)
    assert.deepEqual(state.mainStyle.value, {})
    props.allowGlassOverflow = true
    await nextTick()
    assert.equal(corners.get(state.mainId).curve.fit, true)
    state.ctx.win.value = { ...phone, width: 800, screenW: 800 }
    await nextTick()
    assert.equal(state.ctx.form.value.centered, true)
    assert.equal(corners.has(state.mainId), false)
    state.ctx.win.value = phone
    await nextTick()
    assert.equal(corners.get(state.mainId).curve.fit, true)
})

function sheetClock(t, targets) {
    let now = 1000
    const frames = new Set()
    if (targets === weixin) t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now })
    else t.mock.method(Date, 'now', () => now)
    // Motion 优先使用单调时钟。微信模拟没有帧 API 的运行环境，走共享定时器。
    t.mock.method(performance, 'now', () => Date.now())
    for (const [key, value] of Object.entries({
        requestAnimationFrame: targets === weixin ? undefined : callback => {
            // 同一函数重复申请两次也会产生两个独立请求。
            const handle = () => callback()
            frames.add(handle)
            return handle
        },
        cancelAnimationFrame: targets === weixin ? undefined : callback => frames.delete(callback)
    })) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key)
        globalThis[key] = value
        t.after(() => {
            if (previous) Object.defineProperty(globalThis, key, previous)
            else delete globalThis[key]
        })
    }
    const frame = (ms = 16) => {
        if (targets === weixin) return t.mock.timers.tick(ms)
        now += ms
        const callbacks = [...frames]
        frames.clear()
        callbacks.forEach(callback => callback())
    }
    const finish = () => {
        for (let i = 0; i < 80 && (targets === weixin || frames.size); i++) frame()
        assert.equal(frames.size, 0)
    }
    return { frame, finish, frames }
}

// 使用真实的窗口同步、形态、开关和动画逻辑，只替换设备读数与页面事件来源。
function sheetWindow(t, width = 390, targets) {
    mockSheetBridge(t)
    const clock = sheetClock(t, targets)
    if (targets !== weixin) t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
    const info = { safeAreaInsets: { bottom: 0 }, windowWidth: width, windowHeight: 844, screenWidth: 820, screenHeight: 1180, statusBarHeight: 32 }
    const previous = uni.getWindowInfo
    const read = t.mock.fn(() => info)
    uni.getWindowInfo = read
    t.after(() => {
        if (previous) uni.getWindowInfo = previous
        else delete uni.getWindowInfo
    })
    const ff = {
        eventSize: null, events: ref(0), orientation: ref('portrait'), refresh: noop,
        keyboardH: ref(0), screenWidth: ref(info.screenWidth), screenHeight: ref(info.screenHeight)
    }
    const create = (props, slots = {}, component = 'sheet') => mount(t, component, { overlay: false, ...props }, {
        useFormFactor: () => ff, useBackManager: noop
    }, slots, targets)
    const panel = (props, slots) => create(props, slots, 'floating-panel')
    return { ...clock, info, read, create, panel, ff }
}

// 在同一次挂载中切换应用、局部和实例设置，保留真实窗口布局与原生裁剪路径。
async function panelConfigNode(component, ff, props, children, targets) {
    const file = mioSource('components/mio-' + component + '/mio-' + component + '.uvue', targets)
    const view = await loadComponent(file, { useFormFactor: () => ff, useBackManager: noop }, targets)
    return configNode(view, props, children)
}

test('同心卡片逐层继承和撤销边距与顶角，正文底角、玻璃和宽屏遵守同一套几何', async t => {
    const { ff, info, finish } = sheetWindow(t)
    const app = ref(undefined), local = ref(undefined)
    const props = { mode: 'card', visible: true, height: 400, glass: { enabled: true } }
    // 从渲染中的插槽记录每次提交给视图的几何，捕获先横移后补底边的中间帧。
    const samples = []
    const card = await panelConfigNode('sheet', ff, { ...props }, () => {
        const { ctx, resolvedPanelStyle } = card.state
        const style = resolvedPanelStyle.value
        if (ctx.win.value && !ctx.form.value.centered) {
            samples.push([parseFloat(style.left), 844 - parseFloat(style.top) - parseFloat(style.height)])
        }
        return []
    })
    const sibling = await panelConfigNode('sheet', ff, { ...props })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, card.render), sibling.render()], app)
    const { ctx, panelEl, mainEl, nativeBackdropEl, panelId, nativeBackdropId, mainId } = card.state
    panelEl.value = { style: { setProperty: noop } }
    mainEl.value = {}
    nativeBackdropEl.value = {}
    await nextTick()
    finish()
    const check = (gap, radius) => {
        const style = card.state.resolvedPanelStyle.value
        assert.equal(style.left, gap + 'px')
        assert.equal(style.right, gap + 'px')
        assert.equal(ctx.panelTop.value + ctx.panelH.value, 844 - gap)
        assert.equal(corners.get(panelId).radii.top, radius)
        assert.equal(corners.get(nativeBackdropId).radii.top, radius)
        assert.equal(card.state.glassBackgroundStyle.value.borderTopLeftRadius, radius + 'px')
        assert.equal(corners.get(mainId).curve.fit, true)
        assert.equal(corners.get(mainId).clipsToBounds, true)
        assert.equal(ctx.sheetY, 0)
    }
    const initial = corners.get(panelId).radii.top
    check(8, initial)
    app.value = { sheet: { inset: 14, radius: 24 } }
    await nextTick()
    check(14, 24)
    local.value = { sheet: { inset: 11, platform: { 'app-ios': { inset: 0 } } } }
    await nextTick()
    check(0, 24)
    assert.equal(sibling.state.resolvedPanelStyle.value.left, '14px')
    card.props.inset = 5
    card.props.radius = 18
    await nextTick()
    check(5, 18)
    local.value.sheet.radius = 26
    delete card.props.inset
    delete card.props.radius
    await nextTick()
    check(0, 26)
    info.windowWidth = 820
    ctx.layout.syncToWindow()
    await nextTick()
    assert.equal(ctx.form.value.centered, true)
    assert.equal(card.state.resolvedPanelStyle.value.borderBottomLeftRadius, '26px')
    assert.notEqual(card.state.resolvedPanelStyle.value.left, '0px')
    info.windowWidth = 390
    ctx.layout.syncToWindow()
    local.value = undefined
    await nextTick()
    check(14, 24)
    app.value = undefined
    await nextTick()
    check(8, initial)
    assert.ok(samples.length > 0)
    for (const [side, bottom] of samples) assert.equal(side, bottom)
    assert.deepEqual(card.events, [['open']])
})

test('SheetStack 三层展开时改间距、显式零与撤销不改层序、遮罩和关闭入口', async t => {
    const { ff, finish } = sheetWindow(t)
    const local = ref(undefined), app = ref(undefined)
    const panels = []
    for (let i = 0; i < 3; i++) panels.push(await panelConfigNode('sheet', ff, { visible: false, height: 500 }))
    const group = await panelConfigNode('sheet-stack', ff, {}, () => panels.map(p => p.render()))
    mountConfigTree(t, () => h(Provider, { config: local.value }, group.render), app)
    for (const item of panels) {
        item.props.visible = true
        await nextTick()
        finish()
    }
    const stack = group.state.stack
    const check = gap => {
        assert.deepEqual(panels.map(p => p.state.ctx.panelTop.value), [344, 344 + gap, 344 + gap * 2])
        assert.equal(stack.touchTop.value, panels[2].state.ctx.stackEntry)
        assert.equal(stack.maskProgress.value, 1)
        assert.deepEqual(panels.map(p => p.state.stackTouchBlocked.value), [true, true, false])
        for (const item of panels) assert.deepEqual(item.events, [['open']])
    }
    check(10)
    app.value = { sheetStack: { edgeOffset: 16 } }
    await nextTick()
    check(16)
    local.value = { sheetStack: { platform: { app: { edgeOffset: 6 } } } }
    await nextTick()
    check(6)
    group.props.edgeOffset = 0
    await nextTick()
    check(0)
    delete group.props.edgeOffset
    await nextTick()
    check(6)
    local.value = undefined
    await nextTick()
    check(16)
    app.value = undefined
    await nextTick()
    check(10)
    stack.dismissTop()
    finish()
    assert.equal(stack.touchTop.value, panels[1].state.ctx.stackEntry)
    assert.deepEqual(panels[2].events.at(-1), ['close'])
})

test('公共动效、两种面板偏好和显式属性逐层撤销，中途改为短缓动从当前帧继续', async t => {
    const { ff, frame, frames, finish } = sheetWindow(t)
    const app = ref({ motion: 'essential', sheet: { motion: 'full', inset: 24, radius: 36 } })
    const local = ref(undefined)
    const drawer = await panelConfigNode('sheet', ff, { height: 1, visible: true })
    const floating = await panelConfigNode('floating-panel', ff, { peekHeight: 80, anchors: [300, 600] })
    mountConfigTree(t, () => h(Provider, { config: local.value }, () => [drawer.render(), floating.render()]), app)
    await nextTick()
    const a = drawer.state.ctx, b = floating.state.ctx
    const height = a.panelH.value
    assert.equal(drawer.state.resolvedPanelStyle.value.left, '0px')
    assert.equal(floating.state.resolvedPanelStyle.value.left, '0px')
    assert.equal(floating.state.props.overlay, false)
    frame(70)
    assert.equal(b.sheetY, 540)
    const before = a.sheetY
    assert.ok(before > height / 2 && before < height)
    local.value = { motion: 'essential', floatingPanel: { motion: 'full' } }
    await nextTick()
    assert.equal(a.sheetY, before)
    assert.equal(a.panelH.value, height)
    assert.equal(a.liftLimit.value, 0)
    assert.ok(b.liftLimit.value > 0)
    frame(70)
    assert.ok(Math.abs(a.sheetY - before / 4) < 0.001)
    assert.equal(b.sheetY, 520)
    assert.deepEqual(floating.events, [])
    frame(70)
    assert.equal(a.sheetY, 0)
    assert.deepEqual(drawer.events, [['open']])
    drawer.props.motion = 'full'
    floating.props.motion = 'essential'
    await nextTick()
    assert.ok(a.liftLimit.value > 0)
    assert.equal(b.liftLimit.value, 0)
    delete drawer.props.motion
    delete floating.props.motion
    await nextTick()
    assert.equal(a.liftLimit.value, 0)
    assert.ok(b.liftLimit.value > 0)
    local.value = undefined
    await nextTick()
    assert.ok(a.liftLimit.value > 0)
    assert.equal(b.liftLimit.value, 0)
    floating.state.expand()
    frame(70)
    assert.equal(b.sheetY, 355)
    floating.state.snapTo(600)
    frame(140)
    assert.equal(b.sheetY, 0)
    assert.deepEqual(floating.events, [['update:anchor', 300], ['update:anchor', 600], ['change', 600]])
    app.value = undefined
    await nextTick()
    assert.ok(b.liftLimit.value > 0)
    floating.state.collapse()
    frame(140)
    assert.ok(b.sheetY > 0 && b.sheetY < 520)
    finish()
    assert.equal(frames.size, 0)
    assert.deepEqual(floating.events.at(-1), ['change', 0])
})

test('必要动效正常跟手和按速度换档，露头向下拖不误开，透明遮罩跟随同一帧', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const { state, events } = await panel({ motion: 'essential', peekHeight: 80, anchors: [300, 600],
        overlay: true, overlayOpacity: 0 })
    const { ctx } = state
    let progress
    state.maskEl.value = { setProgress: value => { progress = value } }
    await nextTick()
    finish()
    const grab = y => { state.onHeaderTouchStart(); state.onTouchStart(touch(y)) }
    grab(500)
    frame(16)
    state.onTouchMove(touch(600))
    assert.equal(ctx.sheetY, 520)
    frame(140)
    state.onTouchEnd(touch(600))
    assert.equal(progress, 0)
    assert.deepEqual(events, [])
    grab(500)
    frame(20)
    state.onTouchMove(touch(465))
    assert.equal(ctx.sheetY, 485)
    assert.equal(progress, 35 / 520)
    state.onTouchEnd(touch(465))
    assert.deepEqual(events, [['update:anchor', 300]])
    frame(70)
    assert.equal(ctx.sheetY, 346.25)
    assert.equal(progress, (600 - ctx.sheetY - 80) / 520)
    frame(70)
    assert.equal(ctx.sheetY, 300)
    assert.deepEqual(events.at(-1), ['change', 300])
    grab(500)
    frame(16)
    state.onTouchMove(touch(100))
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    assert.equal(ctx.panelScaleY.value, 1)
    state.onTouchMove(touch(110))
    assert.equal(ctx.sheetY, 10)
    frame(130)
    state.onTouchEnd(touch(110))
    frame(140)
    assert.equal(ctx.sheetY, 0)
    assert.deepEqual(events.slice(-2), [['update:anchor', 600], ['change', 600]])
})

test('系统减少动效优先于显式 full，拖动、上提回弹和退场中切换不重放旧动作', async t => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
    const listeners = new Set()
    const media = { matches: false,
        addEventListener: (_, listener) => listeners.add(listener),
        removeEventListener: (_, listener) => listeners.delete(listener) }
    globalThis.matchMedia = () => media
    t.after(() => previous ? Object.defineProperty(globalThis, 'matchMedia', previous) : delete globalThis.matchMedia)
    const setReduced = value => { media.matches = value; listeners.forEach(fn => fn()) }
    const { create, frame, frames, finish } = sheetWindow(t)
    const { state, events, unmount } = await create({ height: 400, visible: true, motion: 'full' })
    const { ctx } = state
    finish()
    const lift = () => {
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        frame(16)
        state.onTouchMove(touch(220))
        assert.equal(ctx.lift.value, 40)
    }
    lift()
    setReduced(true)
    assert.equal(ctx.lift.value, 0)
    assert.equal(ctx.liftOffset.value, 0)
    state.onTouchMove(touch(235))
    assert.equal(ctx.sheetY, 15)
    state.onTouchCancel()
    frame(70)
    assert.equal(ctx.sheetY, 3.75)
    frame(70)
    setReduced(false)
    lift()
    state.onTouchEnd(touch(220))
    frame(16)
    assert.equal(ctx.motion.animating(), true)
    setReduced(true)
    setReduced(false)
    assert.equal(ctx.panelScaleY.value, 1)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [['open']])
    state.close()
    frame(50)
    const y = ctx.sheetY
    setReduced(true)
    assert.equal(ctx.sheetY, y)
    frame(70)
    assert.equal(ctx.sheetY, 400 + (y - 400) / 4)
    frame(70)
    assert.equal(ctx.shown.value, false)
    assert.deepEqual(events, [['open'], ['update:visible', false], ['close']])
    unmount()
    assert.equal(listeners.size, 0)
})

for (const platform of ['APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN']) {
    test(platform + ' 平台配置同步卡片轮廓和两种面板的必要动效，撤销恢复完整上提', async t => {
        const targets = platform === 'MP-WEIXIN' ? weixin : new Set(['APP', platform])
        const { ff, frame, finish } = sheetWindow(t, 390, targets)
        // Provider 与消费组件走同一份条件编译模块，使用同一个注入键。
        const node = (name, props, children) => panelConfigNode(name, ff, props, children, targets)
        const card = await node('sheet', { visible: true, mode: 'card', height: 400 })
        const panel = await node('floating-panel', { anchor: 400, anchors: [400], peekHeight: 0 })
        const key = platform.toLowerCase()
        const provider = await node('config-provider', { config: {
            platform: { [key]: { motion: 'essential' } },
            sheet: { platform: { [key]: { inset: 0, radius: 30 } } }
        } }, () => [card.render(), panel.render()])
        mountConfigTree(t, provider.render)
        await nextTick()
        frame(160)
        const { ctx, resolvedPanelStyle } = card.state
        assert.equal(resolvedPanelStyle.value.left, '0px')
        assert.equal(ctx.panelTop.value, 444)
        if (platform === 'APP-ANDROID') {
            assert.equal(card.state.headerStyle.value.borderRadius, '30px 30px 0 0')
        } else {
            assert.equal(resolvedPanelStyle.value.borderTopLeftRadius, '30px')
        }
        for (const item of [card, panel]) {
            assert.equal(item.state.ctx.phase, 'open')
            assert.equal(item.state.ctx.liftLimit.value, 0)
        }
        provider.props.config = undefined
        await nextTick()
        finish()
        assert.equal(resolvedPanelStyle.value.left, '8px')
        assert.equal(ctx.panelTop.value, 436)
        for (const item of [card, panel]) assert.ok(item.state.ctx.liftLimit.value > 0)
    })
}

test('页面隐藏时取消拖动、量窗和键盘订阅，恢复只复核一次，不响应旧触点', async t => {
    const { handlers } = keyboardEvents(t)
    const { create, read, ff, info, frame, frames, finish } = sheetWindow(t, 820)
    const { state, events, unmount } = await create({ visible: true, height: 400 })
    const { ctx } = state
    await nextTick()
    finish()
    state.onHeaderTouchStart()
    state.onTouchStart(touch(200))
    frame()
    state.onTouchMove(touch(330))
    assert.equal(ctx.phase, 'drag')
    const reads = read.mock.callCount()
    ff.events.value++
    await nextTick()
    hidePage()
    await nextTick()
    assert.equal(ctx.dragTouchId, null)
    assert.equal(ctx.sheetY, 0)
    assert.equal(handlers.size, 0)
    assert.equal(frames.size, 0)
    info.windowHeight = 700
    for (let i = 0; i < 10; i++) {
        ff.events.value++
        await nextTick()
        t.mock.timers.tick(250)
    }
    assert.equal(read.mock.callCount(), reads)
    showPage()
    await nextTick()
    t.mock.timers.tick(500)
    assert.equal(handlers.size, 1)
    assert.equal(read.mock.callCount(), reads + 1)
    assert.equal(ctx.win.value.height, 700)
    state.onTouchEnd(touch(700))
    finish()
    assert.deepEqual(events, [['open']])
    unmount()
    assert.equal(handlers.size, 0)
})

test('离页时换档和退场落在各自目标，返回不重播，卸载后旧引用不能再派发', async t => {
    const { panel, create, frame, frames, finish } = sheetWindow(t)
    const floating = await panel({ anchors: [200, 600], peekHeight: 80 })
    const drawer = await create({ height: 400, visible: true })
    await nextTick()
    finish()
    drawer.state.close()
    floating.state.snapTo(600)
    frame(35)
    assert.equal(frames.size, 1)
    hidePage()
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(drawer.state.ctx.shown.value, false)
    assert.equal(floating.state.ctx.sheetY, 0)
    showPage()
    await nextTick()
    t.mock.timers.tick(500)
    finish()
    floating.unmount()
    floating.state.collapse()
    floating.state.expand()
    floating.state.snapTo(200)
    assert.equal(frames.size, 0)
    assert.deepEqual(floating.events, [['update:anchor', 600], ['change', 600]])
    assert.deepEqual(drawer.events, [['open'], ['update:visible', false], ['close']])
})

test('初次量测时切走，后台不重试，返回采用新尺寸并只开一次', async t => {
    const { create, panel, frames, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const drawer = await create({ visible: true })
    const floating = await panel({})
    await nextTick()
    const pending = [...queries]
    hidePage()
    await nextTick()
    for (const q of pending) q.complete([{ height: 300 }])
    t.mock.timers.tick(1000)
    assert.equal(queries.length, pending.length)
    assert.equal(frames.size, 0)
    showPage()
    await nextTick()
    t.mock.timers.tick(0)
    await nextTick()
    const next = queries.slice(pending.length)
    assert.equal(next.length, 2)
    for (const q of next) q.complete([{ height: q.selectors[0] === '.mio-sheet-header' ? 50 : 210 }])
    finish()
    assert.equal(drawer.state.ctx.panelH.value, 210)
    assert.equal(floating.state.ctx.closedH, 50)
    assert.deepEqual(drawer.events, [['open']])
    assert.deepEqual(floating.events, [])
})

test('堆叠中卸载未打开的实例不刷新层序，先关闭底层、再移除中层时顶层恢复独立高度', async t => {
    const { ff, finish } = sheetWindow(t)
    const panels = []
    for (const height of [400, 250, 350, 500]) {
        panels.push(await panelConfigNode('sheet', ff, { height, visible: false, overlay: height !== 350 }))
    }
    const active = ref([0, 1, 2, 3])
    const group = await panelConfigNode('sheet-stack', ff, {}, () => active.value.map(i => {
        const view = panels[i].render()
        view.key = i
        return view
    }))
    mountConfigTree(t, group.render)
    for (const child of panels.slice(0, 3)) {
        child.props.visible = true
        await nextTick()
        finish()
    }
    const { stack } = group.state
    const before = stack.entries.value
    const top = panels[2].state.ctx
    assert.deepEqual(panels.map(p => p.state.stackTouchBlocked.value), [true, true, false, false])
    assert.equal(panels[3].state.ctx.stackCovered.value, false)
    assert.equal(pageHideHooks.size, 1)
    assert.equal(pageShowHooks.size, 1)
    active.value = [0, 1, 2]
    await nextTick()
    assert.equal(stack.entries.value, before)
    assert.equal(stack.maskProgress.value, 1)
    assert.equal(top.panelTop.value, 464)
    panels[0].props.visible = false
    await nextTick()
    finish()
    await nextTick()
    assert.equal(top.panelTop.value, 604)
    active.value = [0, 2]
    await nextTick()
    assert.equal(top.panelH.value, 350)
    assert.equal(top.panelTop.value, 494)
    assert.equal(top.stackScale.value, 1)
    assert.equal(top.stackTouchBlocked.value, false)
    assert.equal(stack.touchTop.value, top.stackEntry)
    assert.equal(stack.maskProgress.value, 0)
    assert.deepEqual(panels[2].events, [['open']])
})

test('宽屏 Sheet 静止时不轮询，页面重新显示只检查一次，隐藏的普通抽屉跳过', async t => {
    const { create, info, read, finish } = sheetWindow(t, 820)
    const { state: { ctx } } = await create({ visible: true })
    await create({ visible: false })
    finish()
    t.mock.timers.tick(200)
    const initial = read.mock.callCount()
    const top = ctx.panelTop.value
    info.windowHeight -= 80
    t.mock.timers.tick(5000)
    assert.equal(read.mock.callCount(), initial)
    hidePage()
    showPage()
    await nextTick()
    t.mock.timers.tick(5000)
    assert.equal(read.mock.callCount(), initial + 1)
    assert.equal(ctx.panelTop.value, top - 40)
})

test('宽屏仅改变高度时延迟复核，键盘弹起时跳过，收起后补量，卸载取消待办', async t => {
    const { create, info, read, finish, ff } = sheetWindow(t, 820)
    const { state: { ctx }, unmount } = await create({ visible: true })
    finish()
    t.mock.timers.tick(200)
    // 尺寸事件先到，窗口读数暂时没跟上。
    ff.eventSize = { width: 820, height: 760 }
    ff.events.value++
    await nextTick()
    t.mock.timers.tick(100)
    assert.equal(ctx.win.value.height, 844)
    t.mock.timers.tick(60)
    assert.equal(ctx.win.value.height, 760)

    info.windowHeight = 480
    ff.eventSize = { width: 820, height: 480 }
    ff.events.value++
    await nextTick()
    t.mock.timers.tick(10)
    ff.keyboardH.value = 280
    await nextTick()
    t.mock.timers.tick(200)
    assert.equal(ctx.win.value.height, 760)
    info.windowHeight = 800
    ff.keyboardH.value = 0
    await nextTick()
    t.mock.timers.tick(200)
    assert.equal(ctx.win.value.height, 800)

    ff.events.value++
    await nextTick()
    const count = read.mock.callCount()
    unmount()
    t.mock.timers.tick(1000)
    assert.equal(read.mock.callCount(), count)
})

function keyboardEvents(t) {
    const handlers = new Set()
    for (const [name, fn] of [
        ['onKeyboardAnimationChange', callback => handlers.add(callback)],
        ['offKeyboardAnimationChange', callback => assert.equal(handlers.delete(callback), true)]
    ]) {
        const previous = Object.getOwnPropertyDescriptor(uni, name)
        uni[name] = fn
        t.after(() => previous ? Object.defineProperty(uni, name, previous) : delete uni[name])
    }
    const send = (state, height) => handlers.forEach(callback => callback({ state, height }))
    return { handlers, send }
}

for (const target of ['APP-ANDROID', 'APP-IOS', 'APP-HARMONY']) {
    test(target + ' 宽窗 Sheet 键盘动画不逐帧读窗，收起只复核一次，换焦和重开不复用临时高度', async t => {
        const { handlers, send } = keyboardEvents(t)
        const { create, info, read, finish, ff } = sheetWindow(t, 820, new Set(['APP', target]))
        const { props, state: { ctx }, unmount } = await create({ visible: false })
        assert.equal(handlers.size, 0)
        props.visible = true
        await nextTick()
        finish()
        await nextTick()
        t.mock.timers.tick(200)
        assert.equal(handlers.size, 1)
        const before = read.mock.callCount()
        if (target === 'APP-ANDROID') ff.keyboardH.value = 300
        send('start', 0)
        for (let i = 1; i <= 20; i++) {
            send('running', 15 * i)
            ff.eventSize = { width: 820, height: 844 - 15 * i }
            ff.events.value++
            await nextTick()
            t.mock.timers.tick(16)
        }
        send('end', 300)
        ff.keyboardH.value = 300
        await nextTick()
        assert.equal(read.mock.callCount(), before)
        send('start', 300)
        ff.keyboardH.value = 0
        await nextTick()
        t.mock.timers.tick(180)
        send('start', 190)
        send('end', 290)
        ff.keyboardH.value = 290
        await nextTick()
        t.mock.timers.tick(900)
        assert.equal(read.mock.callCount(), before)
        send('start', 290)
        info.windowHeight = 790
        if (target === 'APP-ANDROID') ff.keyboardH.value = 0
        send('end', 0)
        ff.keyboardH.value = 0
        await nextTick()
        t.mock.timers.tick(900)
        assert.equal(ctx.win.value.height, 790)
        assert.equal(read.mock.callCount(), before + 1)
        const old = [...handlers][0]
        props.visible = false
        await nextTick()
        finish()
        await nextTick()
        assert.equal(handlers.size, 0)
        props.visible = true
        await nextTick()
        finish()
        await nextTick()
        t.mock.timers.tick(200)
        assert.equal(handlers.size, 1)
        const count = read.mock.callCount()
        old({ state: 'end', height: 0 })
        t.mock.timers.tick(900)
        assert.equal(read.mock.callCount(), count)
        send('start', 300)
        unmount()
        assert.equal(handlers.size, 0)
        t.mock.timers.tick(1000)
        assert.equal(read.mock.callCount(), count)
    })
}

test('键盘动画期间转屏立即重新排版，缺少结束事件恢复高度检查，窄屏不订阅', async t => {
    const { handlers, send } = keyboardEvents(t)
    const { create, info, finish, ff } = sheetWindow(t, 820)
    ff.screenWidth.value = 390
    const { state: { ctx } } = await create({ visible: true })
    finish()
    await nextTick()
    assert.equal(handlers.size, 0)
    ff.screenWidth.value = 820
    await nextTick()
    assert.equal(handlers.size, 1)
    send('start', 200)
    ff.orientation.value = 'landscape'
    info.windowWidth = 1040
    ff.eventSize = { width: 1040, height: 740 }
    ff.events.value++
    await nextTick()
    t.mock.timers.tick(20)
    assert.equal(ctx.win.value.width, 1040)
    info.windowHeight = 700
    ff.eventSize = { width: 1040, height: 530 }
    ff.events.value++
    await nextTick()
    t.mock.timers.tick(850)
    assert.equal(ctx.win.value.height, 700)
})

test('iOS 与 Android 首次展开才创建面板节点，元素迟到时补写当前帧，关闭后复用', async t => {
    const file = mioSource('components/mio-sheet/mio-sheet.uvue')
    for (const system of ['APP-IOS', 'APP-ANDROID']) {
        const template = preprocess(file, new Set(['APP', system]))
        const panels = template.match(/<view[^>]*class="mio-sheet-panel"[^>]*>/g) ?? []
        assert.equal(panels.length, 1)
        assert.match(panels[0], /v-if="mounted"/, system)
    }
    const { create, frame, finish } = sheetWindow(t)
    const { state: { ctx, panelEl, resolvedPanelStyle }, props } = await create({ height: 410 })
    assert.equal(panelEl.value, null)
    props.visible = true
    await nextTick()
    assert.equal(resolvedPanelStyle.value.height, '410px')
    // 原生引用就绪前，首次布局也要停在关闭位，不能先闪出一帧完整面板。
    assert.equal(resolvedPanelStyle.value.transform, 'translate3d(0, 410px, 0)')
    t.mock.timers.tick(0)
    frame(48)
    const setProperty = t.mock.fn()
    const node = { style: { setProperty } }
    panelEl.value = node
    const current = ctx.sheetY
    assert.ok(current > 0 && current < 410)
    props.rootStyle = { opacity: 0.9 }
    await nextTick()
    assert.equal(resolvedPanelStyle.value.transform, 'translate3d(0, ' + current + 'px, 0)')
    t.mock.timers.tick(32)
    assert.deepEqual(setProperty.mock.calls.at(-1).arguments, ['transform', 'translate3d(0, ' + current + 'px, 0)'])
    finish()
    props.visible = false
    await nextTick()
    finish()
    assert.equal(ctx.mounted.value, true)
    assert.equal(ctx.shown.value, false)
})

test('隐藏抽屉首次打开才量窗和补写位置，初始可见只量一次，再次打开复用面板', async t => {
    const { create, read, finish } = sheetWindow(t)
    const { props, state: { ctx, resolvedPanelStyle } } = await create({ visible: false, height: 1 })
    assert.equal(read.mock.callCount(), 0)
    assert.equal(ctx.mounted.value, false)
    assert.ok(parseFloat(resolvedPanelStyle.value.top) + parseFloat(resolvedPanelStyle.value.height) <= 0)
    const rewrite = t.mock.method(ctx.platform, 'rewriteAfterMount')
    props.visible = true
    await nextTick()
    assert.equal(read.mock.callCount(), 1)
    assert.equal(ctx.mounted.value, true)
    assert.equal(ctx.sheetY, ctx.layout.yClosed())
    finish()
    assert.equal(ctx.phase, 'open')
    props.visible = false
    await nextTick()
    finish()
    assert.equal(ctx.shown.value, false)
    assert.equal(ctx.mounted.value, true)
    props.visible = true
    await nextTick()
    finish()
    assert.equal(rewrite.mock.callCount(), 1)
    assert.equal(read.mock.callCount(), 2)
    await create({ visible: true })
    finish()
    assert.equal(read.mock.callCount(), 3)
})

test('自然布局按实高入场，增减内容只更新关闭行程，高度和顶部不反写样式', async t => {
    const { create, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { state: { ctx, resolvedPanelStyle }, props } = await create({ visible: true })
    await nextTick()
    assert.equal(ctx.phase, 'closed')
    assert.equal(ctx.builtinScroll.value, true)
    assert.deepEqual(queries.at(-1).selectors, ['.mio-sheet-panel'])
    queries.at(-1).complete([{ height: 224 }])
    assert.equal(ctx.sheetY, 224)
    finish()
    const max = 844 - 32 - 40
    for (const h of [300, max, 180]) {
        ctx.content.afterUpdate()
        queries.at(-1).complete([{ height: h }])
        assert.equal(ctx.layout.yClosed(), h)
        assert.equal(ctx.panelH.value, h)
        assert.equal(ctx.panelTop.value, 844 - h)
        assert.equal(ctx.sheetY, 0)
        const style = resolvedPanelStyle.value
        assert.equal(style.maxHeight, max + 'px')
        assert.equal(style.bottom, '0px')
        assert.equal(style.top, undefined)
        assert.equal(style.height, undefined)
    }
    ctx.motion.close()
    finish()
    assert.equal(ctx.sheetY, 180)
    props.visible = false
    props.height = 0.5
    await nextTick()
    props.visible = true
    await nextTick()
    finish()
    assert.equal(ctx.builtinScroll.value, true)
    assert.equal(ctx.autoFit.value, false)
    assert.equal(resolvedPanelStyle.value.height, '406px')
    assert.equal(resolvedPanelStyle.value.bottom, undefined)
    assert.equal(resolvedPanelStyle.value.maxHeight, undefined)
})

test('#body 优先于普通正文，省略高度也只用调用方的滚动视口', async t => {
    const { create, finish } = sheetWindow(t)
    const { state: { ctx }, props } = await create({ visible: true }, { default: noop, body: noop })
    await nextTick()
    finish()
    assert.equal(ctx.autoFit.value, false)
    assert.equal(ctx.builtinScroll.value, false)
    assert.equal(ctx.panelH.value, 772)
    props.height = 0.5
    await nextTick()
    assert.equal(ctx.panelH.value, 406)
    assert.equal(ctx.builtinScroll.value, false)
    const { state: fixed } = await create({ height: 0.4, bodyScrollable: false })
    assert.equal(fixed.ctx.builtinScroll.value, false)
})

test('多段只绑定 anchor 即可开合，换档同步正文高度，正档间不重复触发开合', async t => {
    const { create, frame, finish } = sheetWindow(t)
    const { state: { ctx, bodyStyle }, props, events } = await create({
        anchors: [0, 0.1, 0.3, 0.8], anchor: 0.3, height: 0.4
    }, { body: noop })
    await nextTick()
    finish()
    assert.equal(ctx.panelH.value, 650)
    assert.equal(ctx.sheetY, 406)
    assert.equal(bodyStyle.value.bottom, '406px')
    assert.deepEqual(events, [['update:visible', true], ['open']])
    events.length = 0
    props.anchors = [...props.anchors]
    props.anchor = 0.8
    await nextTick()
    frame()
    assert.ok(ctx.sheetY > 0 && ctx.sheetY < 406)
    finish()
    assert.equal(ctx.sheetY, 0)
    assert.equal(bodyStyle.value.bottom, undefined)
    props.anchor = 0.1
    await nextTick()
    frame()
    assert.ok(ctx.sheetY > 0 && ctx.sheetY < 569)
    finish()
    assert.equal(ctx.sheetY, 569)
    assert.equal(bodyStyle.value.bottom, '569px')
    assert.deepEqual(events, [])
    props.anchor = 0.11
    await nextTick()
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(events.pop(), ['update:anchor', 0.1])
    props.anchors = [...props.anchors]
    props.anchor = 0
    await nextTick()
    finish()
    assert.equal(ctx.sheetY, 650)
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('多段浮动面板量头部后忽略被遮住的档位，慢拖就近吸附，快甩、取消和越界回弹保留正确目标', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { state, events, props } = await panel({
        anchors: [0.8, NaN, 0, 0.01, -20, 0.3, 0.3, 406], anchor: 0
    })
    const { ctx, bodyStyle } = state
    await nextTick()
    queries.at(-1).complete([{ height: 56 }])
    finish()
    assert.equal(ctx.sheetY, 594)
    assert.equal(ctx.anchors.firstHeight, 244)
    assert.equal(ctx.builtinScroll.value, true)
    assert.equal(ctx.autoFit.value, false)
    const drag = (distance, fast = false, cancel = false) => {
        state.onHeaderTouchStart()
        state.onTouchStart(touch(600))
        frame()
        state.onTouchMove(touch(600 + distance))
        if (!fast) frame(110)
        if (cancel) state.onTouchCancel()
        else state.onTouchEnd(touch(600 + distance))
    }
    drag(-202)
    finish()
    assert.equal(ctx.sheetY, 406)
    assert.equal(bodyStyle.value.bottom, '406px')
    assert.deepEqual(events, [['update:anchor', 0.3], ['change', 0.3]])
    events.length = 0
    props.anchor = 0.3
    await nextTick()
    drag(-22, true)
    assert.deepEqual(events, [['update:anchor', 406]])
    props.anchor = 406
    await nextTick()
    finish()
    assert.equal(ctx.sheetY, 244)
    assert.equal(bodyStyle.value.bottom, '244px')
    drag(-260, false, true)
    finish()
    assert.equal(ctx.sheetY, 244)
    assert.equal(bodyStyle.value.bottom, '244px')
    drag(-290)
    finish()
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    assert.deepEqual(events.slice(-2), [['update:anchor', 0.8], ['change', 0.8]])
    drag(580)
    finish()
    assert.equal(ctx.sheetY, 594)
    assert.deepEqual(events.slice(-2), [['update:anchor', 0], ['change', 0]])
})

test('多段在同轮修改档位和目标时以外部新值为准，动画期间取消多段不会留下偏移', async t => {
    const { create, finish, frame } = sheetWindow(t)
    const { state: { ctx, bodyStyle }, props, events } = await create({
        visible: true, anchors: [0, 0.3, 0.8], anchor: 0.3
    }, { body: noop })
    await nextTick()
    finish()
    events.length = 0
    props.anchors = [0, 0.4, 0.9]
    props.anchor = 0.9
    await nextTick()
    finish()
    assert.equal(ctx.panelH.value, 731)
    assert.equal(ctx.sheetY, 0)
    assert.deepEqual(events, [])
    props.anchor = 0.4
    await nextTick()
    frame()
    frame(80)
    props.anchors = []
    await nextTick()
    finish()
    assert.equal(ctx.panelH.value, 772)
    assert.equal(ctx.sheetY, 0)
    assert.equal(bodyStyle.value.bottom, undefined)
    assert.deepEqual(events, [])
})

test('多段切为居中后保留单段几何，关闭时仍同步 0 档', async t => {
    const { create, info, finish } = sheetWindow(t)
    const { state: { ctx, bodyStyle }, events } = await create({ anchors: [0, 0.3, 0.8], anchor: 0.3 })
    finish()
    info.windowWidth = 820
    hidePage()
    showPage()
    t.mock.timers.tick(0)
    await nextTick()
    assert.equal(ctx.form.value.centered, true)
    assert.equal(ctx.sheetY, 0)
    assert.equal(bodyStyle.value.bottom, undefined)
    ctx.motion.close()
    finish()
    assert.deepEqual(events.slice(-3), [['update:anchor', 0], ['update:visible', false], ['close']])
})

test('微信多段正文实高随档位改变，列表只在落位后测一次，保持最后一条或顶部', async t => {
    const { create, finish, frame } = sheetWindow(t, 390, weixin)
    const { state: { ctx, bodyStyle }, props } = await create({
        anchors: [0, 200, 400, 600], anchor: 400
    }, { body: noop })
    const { state: list } = await mountList(t, ctx, {}, weixin)
    const viewport = t.mock.fn(async () => ({
        height: ctx.panelH.value - parseInt(bodyStyle.value.bottom ?? '0') - 100
    }))
    let size = 900
    list.scrollElement.value = { getBoundingClientRectAsync: viewport }
    list.contentElement.value = { getBoundingClientRectAsync: async () => ({ height: size }) }
    finish()
    await flush()
    assert.equal(list.autoFit.value, false)
    list.handleScroll({ detail: { scrollTop: 600, scrollHeight: size } })
    assert.equal(list.atBottom.value, true)
    for (const [height, expected] of [[200, 800], [600, 400], [400, 600], [600, 0], [200, 0]]) {
        if (expected === 0) size = 60
        const calls = viewport.mock.callCount()
        props.anchor = height
        await nextTick()
        frame(80)
        assert.equal(viewport.mock.callCount(), calls)
        finish()
        await flush()
        assert.equal(viewport.mock.callCount(), calls + 1)
        assert.equal(ctx.panelH.value - ctx.sheetY, height)
        assert.equal(list.resolvedScrollTop.value, expected)
        assert.equal(list.atTop.value, expected === 0)
    }
})

test('静态正文禁用上提回弹后仍可换档，切换为自定义正文时不重置选档', async t => {
    const { create, finish, frame } = sheetWindow(t)
    const slots = { default: noop }
    const { state, props, events } = await create({
        visible: true, anchors: [0, 200, 500], bodyScrollable: false, liftEnabled: false
    }, slots)
    finish()
    assert.deepEqual(events, [['update:anchor', 200], ['open']])
    state.onTouchStart(touch(400))
    frame()
    state.onTouchMove(touch(100))
    frame(110)
    state.onTouchEnd(touch(100))
    finish()
    assert.equal(state.ctx.sheetY, 0)
    assert.deepEqual(events.at(-1), ['update:anchor', 500])
    slots.body = noop
    props.bodyScrollable = true
    await nextTick()
    assert.equal(state.ctx.hasBody.value, true)
    assert.equal(state.ctx.builtinScroll.value, false)
    assert.equal(state.ctx.sheetY, 0)
    delete slots.body
    props.title = '普通正文'
    await nextTick()
    assert.equal(state.ctx.hasBody.value, false)
    assert.equal(state.ctx.builtinScroll.value, true)
    assert.equal(state.ctx.sheetY, 0)
})

test('卡片自然高度保留底部间距，尺寸变化重算行程，关闭后丢弃旧量测', async t => {
    const { create, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const previous = globalThis.UniResizeObserver
    let resized, disconnected = 0
    globalThis.UniResizeObserver = class {
        constructor(callback) { resized = callback }
        observe() {}
        disconnect() { disconnected++ }
    }
    t.after(() => {
        if (previous) globalThis.UniResizeObserver = previous
        else delete globalThis.UniResizeObserver
    })
    const { state: { ctx, resolvedPanelStyle, panelEl } } = await create({ visible: true, mode: 'card', inset: 12 })
    panelEl.value = { style: { setProperty: noop } }
    await nextTick()
    queries.at(-1).complete([{ height: 220 }])
    finish()
    const count = queries.length
    ctx.content.afterUpdate()
    assert.equal(queries.length, count)
    resized()
    queries.at(-1).complete([{ height: 350 }])
    assert.equal(ctx.panelH.value, 350)
    assert.equal(resolvedPanelStyle.value.maxHeight, '760px')
    assert.equal(resolvedPanelStyle.value.bottom, '12px')
    assert.equal(ctx.layout.yClosed(), 362)
    ctx.liftOffset.value = 15
    resized()
    assert.equal(queries.length, count + 1)
    assert.equal(resolvedPanelStyle.value.paddingBottom, undefined)
    assert.equal(resolvedPanelStyle.value.maxHeight, '760px')
    assert.equal(ctx.panelScaleY.value, 1 + 15 / 350)
    assert.equal(ctx.anchors.bodyStyle.value.transform, 'scaleY(' + 1 / ctx.panelScaleY.value + ')')
    assert.equal(ctx.panelH.value, 350)
    ctx.liftOffset.value = 0
    resized()
    const stale = queries.at(-1)
    ctx.motion.close()
    finish()
    await nextTick()
    assert.equal(disconnected, 1)
    stale.complete([{ height: 500 }])
    assert.equal(ctx.panelH.value, 350)
})

test('短面板 从露头打开时保留短面板的实际行程，关闭后仍只露头', async t => {
    const { panel, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { props, state: { ctx } } = await panel({ anchors: [180] })
    await nextTick()
    const sizes = [{ height: 36 }]
    queries.at(-1).complete(sizes)
    finish()
    assert.equal(ctx.sheetY, 144)
    props.anchor = 180
    await nextTick()
    assert.equal(ctx.sheetY, 144)
    await nextTick()
    queries.at(-1).complete(sizes)
    finish()
    assert.equal(ctx.sheetY, 0)
    props.anchor = 0
    await nextTick()
    finish()
    assert.equal(ctx.sheetY, 144)
    assert.equal(ctx.shown.value, true)
})

test('自然高度等待排版时关闭再打开，迟到的量测不会重放第一次的入场', async t => {
    const { create, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { props, events, state: { ctx } } = await create({ visible: true })
    await nextTick()
    const old = queries.at(-1)
    props.visible = false
    await nextTick()
    props.visible = true
    await nextTick()
    await nextTick()
    old.complete([{ height: 420 }])
    assert.equal(ctx.phase, 'closed')
    queries.at(-1).complete([{ height: 160 }])
    finish()
    assert.equal(ctx.panelH.value, 160)
    assert.equal(ctx.phase, 'open')
    assert.equal(events.filter(([name]) => name === 'open').length, 1)
})

test('宽屏浮动面板贴底限宽，切换头部丢弃迟到的量测，缩窗后维持露头', async t => {
    const { panel, info, finish } = sheetWindow(t, 820)
    const queries = mockSheetQueries(t)
    const { props, state: { ctx, resolvedPanelStyle } } = await panel({})
    await nextTick()
    assert.equal(ctx.form.value.centered, false)
    assert.equal(ctx.mounted.value, true)
    assert.equal(ctx.preparingPeek.value, true)
    assert.deepEqual(queries.map(query => query.selectors), [['.mio-sheet-header']])
    props.head = 'header'
    await nextTick()
    queries[0].complete([{ height: 28 }])
    assert.equal(ctx.preparingPeek.value, true)
    queries.at(-1).complete([{ height: 40 }])
    finish()
    assert.equal(ctx.shown.value, true)
    assert.equal(ctx.panelH.value - ctx.sheetY, 40)
    assert.equal(resolvedPanelStyle.value.left, '160px')
    info.windowWidth = 390
    hidePage()
    showPage()
    await nextTick()
    t.mock.timers.tick(0)
    await nextTick()
    assert.equal(resolvedPanelStyle.value.left, '0px')
    assert.equal(ctx.panelH.value - ctx.sheetY, 40)
    info.windowWidth = 820
    ctx.layout.syncToWindow(true)
    await nextTick()
    assert.equal(ctx.shown.value, true)
    assert.equal(ctx.sheetY, ctx.layout.yClosed())
    assert.equal(resolvedPanelStyle.value.right, '160px')
})

// 只替代平台、几何和初始挂载，入口的 props、watch、手势和动画使用正式实现。
async function sheet(t, peek = false, targets) {
    mockSheetBridge(t)
    const { createSheetAnchors } = await import(mioSource('shared/mio/sheet/core/sheet-anchors.ts', targets))
    const { createSheetMotion } = await import(mioSource('shared/mio/sheet/core/sheet-motion.ts', targets))
    const { createSheetGesture } = await import(mioSource('shared/mio/sheet/core/sheet-gesture.ts', targets))
    const { frame, finish, frames } = sheetClock(t, targets)
    const result = await mount(t, peek ? 'floating-panel' : 'sheet', peek ? { anchor: 0, anchors: [440] } : { visible: true, overlay: false }, {
        useFormFactor: noop, useBackManager: noop, watchSheetWindow: () => noop,
        createSheetControls: () => ({}), createSheetSurface: () => ({}), createSheetCorner: () => ({ mainStyle: ref({}), clear: noop }),
        createSheetVisibility: () => ({ mount: noop, dispose: noop }),
        createSheetContext(props, host) {
            const ctx = {
                props, formProps: props, essential: ref(false), host, mode: 'none', dragTouchId: null, visibilityRevision: 0, pageHidden: ref(false),
                phase: peek ? 'closed' : 'open', opened: ref(!peek), shown: ref(true), mounted: ref(true),
                sheetY: peek ? 400 : 0, closedH: peek ? 40 : 0, panelH: ref(peek ? 440 : 400),
                peek: ref(peek), form: ref({ peek }), customCorners: ref(false), preparingPeek: ref(false), peekShadowVisible: ref(true),
                showHandle: ref(peek), showHeader: ref(!peek), maskEl: ref(null),
                canDrag: computed(() => props.closable !== false && props.draggable),
                stack: null, stackEntry: { backBehavior: noop }, stackCovered: ref(false), stackTouchBlocked: ref(false), stackTop: ref(null),
                stackScale: ref(1), panelScaleY: ref(1), panelOffset: ref(0),
                liftLimit: computed(() => props.liftEnabled ? 40 : 0), liftOffset: ref(0), builtinScroll: ref(false), autoFit: ref(false),
                panelTop: ref(100), win: ref(null), layout: { yClosed: () => 400, measure: noop, refresh: noop },
                platform: { move: noop, rest: noop },
                content: { dispose: noop, fitLayout: noop, afterUpdate: noop }
            }
            ctx.lift = computed(() => Math.min(ctx.liftOffset.value, ctx.liftLimit.value))
            ctx.contentLift = ctx.lift
            ctx.anchors = createSheetAnchors(ctx)
            if (peek) ctx.anchors.layout(440, 40)
            ctx.motion = createSheetMotion(ctx)
            ctx.gesture = createSheetGesture(ctx)
            return ctx
        }
    }, {}, targets)
    return { ...result, frame, finish, frames }
}

for (const platform of ['APP-ANDROID', 'APP-IOS', 'APP-HARMONY', 'WEB']) {
    test(platform + ' Sheet 开合只保留一个帧请求，反向后旧帧不回写面板或遮罩', async t => {
        const targets = new Set(platform === 'WEB' ? ['WEB'] : ['APP', platform])
        const { state: { ctx }, events, frames, frame, finish } = await sheet(t, false, targets)
        const masks = []
        ctx.maskEl.value = { setProgress: p => masks.push(p) }
        const intervals = t.mock.method(globalThis, 'setInterval')
        ctx.motion.close()
        assert.equal(frames.size, 1)
        frame(8)
        frame(9)
        assert.equal(frames.size, 1)
        assert.ok(ctx.sheetY > 0 && ctx.sheetY < 400)
        assert.equal(masks.at(-1), (400 - ctx.sheetY) / 400)
        const queued = [...frames][0]
        ctx.motion.open()
        assert.equal(frames.size, 1)
        const previous = [ctx.sheetY, masks.length]
        queued()
        assert.deepEqual([ctx.sheetY, masks.length], previous)
        assert.equal(frames.size, 1)
        finish()
        assert.deepEqual([ctx.phase, ctx.sheetY, masks.at(-1)], ['open', 0, 1])
        assert.deepEqual(events.filter(([e]) => e === 'open' || e === 'close'), [['open']])
        ctx.motion.close()
        ctx.motion.stopAnims()
        assert.equal(frames.size, 0)
        assert.equal(intervals.mock.callCount(), 0)
    })
}

test('不同面板行程均在 360ms 入场，点击关闭立即缓出并在 220ms 落位', async t => {
    const { state: { ctx }, frame } = await sheet(t)
    for (const distance of [400, 408, 650]) {
        ctx.layout.yClosed = () => distance
        ctx.phase = 'closed'
        ctx.opened.value = false
        ctx.motion.open()
        frame()
        frame(164)
        assert.ok(ctx.sheetY > 0 && ctx.sheetY < distance)
        frame(179)
        assert.equal(ctx.phase, 'enter')
        frame(1)
        assert.equal(ctx.phase, 'open')
        assert.equal(ctx.sheetY, 0)
        ctx.motion.close()
        frame()
        assert.ok(ctx.sheetY > distance * 0.1)
        frame(94)
        assert.equal(ctx.sheetY / distance, 0.75)
        frame(109)
        assert.equal(ctx.phase, 'leave')
        frame(1)
        assert.equal(ctx.phase, 'closed')
        assert.equal(ctx.sheetY, distance)
    }
})

test('浮动面板露头不触发展开，连续开关只通知最后到达的目标', async t => {
    const { state: { ctx }, props, frame, finish, events } = await sheet(t, true)
    const mask = t.mock.fn()
    ctx.maskEl.value = { setProgress: mask }
    await nextTick()
    ctx.motion.writeY(ctx.panelH.value)
    ctx.motion.slideIn()
    frame()
    frame(343)
    assert.equal(ctx.motion.animating(), true)
    frame(1)
    assert.equal(ctx.sheetY, 400)
    assert.equal(mask.mock.callCount(), 1)
    assert.deepEqual(mask.mock.calls[0].arguments, [0])
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [])
    for (const visible of [true, false, true]) {
        props.anchor = visible ? 440 : 0
        await nextTick()
        frame()
        frame(90)
    }
    finish()
    assert.equal(ctx.sheetY, 0)
    assert.deepEqual(events, [['change', 440]])
})

test('快速甩到关闭边界后不再重复写入位移和遮罩，收敛后仍同步落点并通知关闭', async t => {
    const { state: { ctx }, frame, finish, events } = await sheet(t)
    ctx.motion.writeY(395)
    const progress = []
    ctx.maskEl.value = { setProgress: p => progress.push(p) }
    await nextTick()
    const move = t.mock.method(ctx.platform, 'move')
    const rest = t.mock.method(ctx.platform, 'rest')
    ctx.motion.setOpened(false)
    ctx.motion.slideTo(false, 1.5)
    frame()
    assert.equal(ctx.sheetY, 400)
    assert.equal(ctx.phase, 'leave')
    finish()
    assert.deepEqual(move.mock.calls.map(c => c.arguments[0]), [400])
    assert.deepEqual(progress, [5 / 400, 0])
    assert.deepEqual(rest.mock.calls.map(c => c.arguments[0]), [400])
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('拖到关闭边界后继续下拉只记速度，反向时面板立即跟手', async t => {
    const { state, frame, finish } = await sheet(t)
    const move = t.mock.method(state.ctx.platform, 'move')
    state.onHeaderTouchStart()
    state.onTouchStart(touch(100))
    for (const y of [500, 520, 530, 490]) {
        frame()
        state.onTouchMove(touch(y))
    }
    assert.deepEqual(move.mock.calls.map(c => c.arguments[0]), [400, 390])
    state.onTouchEnd(touch(490))
    finish()
    assert.equal(state.ctx.phase, 'open')
})

test('停顿和快速松手都沿当前位置回弹，速度越快首帧走得越远', async t => {
    const { state, frame, finish } = await sheet(t)
    const { ctx } = state
    const positions = []
    for (const pause of [120, 0]) {
        state.onHeaderTouchStart()
        state.onTouchStart(touch(100))
        frame()
        state.onTouchMove(touch(260))
        frame()
        state.onTouchMove(touch(230))
        frame()
        state.onTouchMove(touch(200))
        frame(pause)
        state.onTouchEnd(touch(200))
        assert.equal(ctx.sheetY, 100)
        frame()
        positions.push(ctx.sheetY)
        finish()
        assert.equal(ctx.phase, 'open')
        assert.equal(ctx.sheetY, 0)
    }
    assert.ok(positions[1] > 0 && positions[1] < positions[0] && positions[0] < 100)
})

test('浮动面板收起时，点正文不展开，点把手或标题栏展开', async t => {
    const { state, finish, events } = await sheet(t, true)
    const tap = () => {
        state.onTouchStart(touch(300))
        state.onTouchEnd(touch(300))
        finish()
    }
    tap()
    assert.deepEqual(events, [])
    state.onHeaderTouchStart()
    tap()
    assert.deepEqual(events, [['update:anchor', 440], ['change', 440]])
})

test('浮动面板甩动展开后 v-model 回写保留松手速度，不重启入场', async t => {
    const { state, props, frame, finish, events } = await sheet(t, true)
    state.onHeaderTouchStart()
    state.onTouchStart(touch(300))
    frame()
    state.onTouchMove(touch(140))
    state.onTouchEnd(touch(140))
    assert.equal(state.ctx.sheetY, 240)
    assert.deepEqual(events, [['update:anchor', 440]])
    props.anchor = 440
    await nextTick()
    frame()
    assert.ok(state.ctx.sheetY < 230)
    finish()
    assert.deepEqual(events, [['update:anchor', 440], ['change', 440]])
})

test('固定高度默认不量布局，仅自定义操作区量宽度，移除插槽后忽略旧结果', async t => {
    const { ctx, slots, content, queries } = await measureSheet(t)
    content.fitLayout(true)
    content.fitLayout()
    assert.equal(queries.length, 0)
    slots.right = noop
    content.fitLayout()
    assert.deepEqual(queries[0].selectors, ['.mio-sheet-side-inner'])
    queries[0].complete([[{ width: 28 }, { width: 69.1 }]])
    assert.equal(content.sideStyle.value.minWidth, '70px')
    assert.equal(ctx.layout.refresh.mock.callCount(), 0)
    content.fitLayout()
    delete slots.right
    content.fitLayout()
    queries[1].complete([[{ width: 120 }]])
    assert.equal(content.sideStyle.value.minWidth, '44px')
    assert.equal(queries.length, 2)
})

test('露头量头部并计算安全区，自然高度读取面板整体，不重复叠加标题和安全区', async t => {
    const { ctx, slots, content, queries } = await measureSheet(t)
    ctx.form.value = { peek: true }
    ctx.showHeader.value = false
    slots.left = noop
    content.fitLayout()
    assert.deepEqual(queries[0].selectors, ['.mio-sheet-header'])
    queries[0].complete([{ height: 36 }])
    assert.equal(ctx.headH, 70)
    ctx.showHeader.value = true
    ctx.autoFit.value = true
    const opened = t.mock.fn()
    content.fitLayout(true, opened)
    assert.deepEqual(queries[1].selectors, ['.mio-sheet-header', '.mio-sheet-panel', '.mio-sheet-side-inner'])
    queries[1].complete([{ height: 48 }, { height: 100.5 }, [{ width: 60 }]])
    assert.equal(content.sideStyle.value.minWidth, '60px')
    assert.equal(opened.mock.callCount(), 1)
    assert.equal(queries.length, 2)
    assert.deepEqual(ctx.layout.setNatural.mock.calls.map(call => call.arguments[0]), [101])
})

function mockSheetQueries(t) {
    const queries = []
    const previous = uni.createSelectorQuery
    uni.createSelectorQuery = () => ({
        selectors: [],
        in() { return this },
        select(name) { this.selectors.push(name); return this },
        selectAll(name) { return this.select(name) },
        boundingClientRect() { return this },
        exec(complete) { queries.push({ selectors: this.selectors, complete }) }
    })
    t.after(() => {
        if (previous) uni.createSelectorQuery = previous
        else delete uni.createSelectorQuery
    })
    return queries
}

async function measureSheet(t) {
    const { createSheetContent } = await import(mioSource('shared/mio/sheet/core/sheet-content.ts'))
    const queries = mockSheetQueries(t)
    const ctx = {
        props: {}, owner: {}, page: { safeAreaInsets: { bottom: 34 } }, phase: 'open', visibilityRevision: 0, pageHidden: ref(false),
        shown: ref(true), showHeader: ref(true), autoFit: ref(false), form: ref({ peek: false }),
        platform: { panelEl: ref(null) }, lift: ref(0), preparingPeek: ref(false),
        motion: { animating: () => false }, layout: { refresh: t.mock.fn(), setNatural: t.mock.fn() }
    }
    const slots = {}
    const content = createSheetContent(ctx, slots)
    t.after(content.dispose)
    return { ctx, slots, content, queries }
}

for (const prop of ['closable', 'draggable']) {
    test('Sheet 拖动途中取消 ' + prop + ' 后松手，回到展开位且不发关闭事件', async t => {
        const { props, state, events, finish } = await sheet(t)
        state.onHeaderTouchStart()
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(150))
        assert.equal(state.ctx.phase, 'drag')
        props[prop] = false
        await nextTick()
        assert.equal(state.ctx.dragTouchId, null)
        state.onTouchMove(touch(500))
        state.onTouchEnd(touch(500))
        finish()
        assert.equal(state.ctx.phase, 'open')
        assert.equal(state.ctx.sheetY, 0)
        assert.deepEqual(events, [])
    })
}

test('浮动面板上拖时收到外部打开指令，原触点取消不会撤销打开', async t => {
    const { props, state, events, finish } = await sheet(t, true)
    state.onHeaderTouchStart()
    state.onTouchStart(touch(100))
    state.onTouchMove(touch(85))
    assert.equal(state.ctx.phase, 'drag')
    props.anchor = 440
    await nextTick()
    state.onTouchCancel()
    finish()
    assert.equal(state.ctx.phase, 'open')
    assert.equal(state.ctx.opened.value, true)
    assert.deepEqual(events, [['change', 440]])
})

test('已展开的 Sheet 动态添加遮罩，挂载当帧写满进度', async t => {
    const { state, props } = await sheet(t)
    const progress = []
    props.overlay = true
    await nextTick()
    state.maskEl.value = { setProgress: value => progress.push(value) }
    await nextTick()
    assert.deepEqual(progress, [1])
    state.maskEl.value = null
    await nextTick()
    state.maskEl.value = { setProgress: value => progress.push(value) }
    await nextTick()
    assert.deepEqual(progress, [1, 1])
})

test('抽屉和浮动面板越过最高档后逐渐增加阻力，松手和重新抓取沿用同一曲线', async t => {
    const { create, panel, frame, finish } = sheetWindow(t)
    const drawer = await create({ height: 400, visible: true })
    const floating = await panel({ anchor: 600, anchors: [300, 600], peekHeight: 0 })
    await nextTick()
    finish()
    for (const { state, events } of [drawer, floating]) {
        const { ctx, resolvedPanelStyle } = state
        events.length = 0
        const initial = resolvedPanelStyle.value
        const writes = []
        state.panelEl.value = { style: { setProperty: (key, value) => {
            if (key === 'transform') writes.push(value)
        } } }
        const slide = t.mock.method(ctx.motion, 'slideTo')
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        frame(16)
        state.onTouchMove(touch(280))
        assert.equal(ctx.lift.value, 16)
        frame(16)
        state.onTouchMove(touch(220))
        assert.equal(ctx.lift.value, 40)
        assert.equal(ctx.sheetY, 0)
        await nextTick()
        // 平台直写外层，正文抵消纵向缩放，面板布局样式保持同一引用。
        assert.equal(resolvedPanelStyle.value, initial)
        const scale = 1 + 40 / ctx.panelH.value
        assert.equal(writes.at(-1), 'translate3d(0, 0px, 0) scaleY(' + scale + ')')
        assert.equal(state.bodyStyle.value.transform, 'scaleY(' + 1 / scale + ')')
        state.onTouchEnd(touch(220))
        // 此时面板速度是手指速度的四分之一。
        assert.deepEqual(slide.mock.calls[0].arguments, [true, -0.625])
        frame(32)
        frame(48)
        const held = ctx.lift.value
        assert.ok(held > 0 && held < 40)
        state.onHeaderTouchStart()
        state.onTouchStart(touch(220))
        frame(32)
        state.onTouchMove(touch(220))
        assert.ok(Math.abs(ctx.lift.value - held) < 1e-8)
        state.onTouchMove(touch(205))
        assert.ok(ctx.lift.value > held)
        state.onTouchCancel()
        finish()
        assert.equal(ctx.lift.value, 0)
        await nextTick()
        assert.equal(writes.at(-1), 'translate3d(0, 0px, 0)')
        assert.deepEqual(state.bodyStyle.value, {})
        assert.equal(ctx.phase, 'open')
        assert.deepEqual(events, [])
    }
})

for (const platform of ['APP-ANDROID', 'MP-WEIXIN']) {
    test(platform + ' 上提与回弹只改变变换，外层底边和正文比例保持不变', async t => {
        const targets = platform === 'MP-WEIXIN' ? weixin : new Set(['APP', platform])
        const { create, frame, finish } = sheetWindow(t, 390, targets)
        const { state } = await create({ visible: true, height: 400, bodyScrollable: false })
        await nextTick()
        finish()
        const { ctx, resolvedPanelStyle, bodyStyle } = state
        const initial = resolvedPanelStyle.value
        const check = () => {
            const { top, height, transform } = resolvedPanelStyle.value
            assert.deepEqual([top, height], [initial.top, initial.height])
            const outer = Number(transform.match(/scaleY\(([^)]+)\)/)?.[1] ?? 1)
            const inner = Number(bodyStyle.value.transform?.match(/scaleY\(([^)]+)\)/)?.[1] ?? 1)
            assert.ok(Math.abs((outer - 1) * 400 - ctx.lift.value) < 1e-8)
            assert.ok(Math.abs(outer * inner - 1) < 1e-8)
        }
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        state.onTouchMove(touch(220))
        assert.equal(ctx.lift.value, 40)
        check()
        state.onTouchMove(touch(312))
        assert.equal(ctx.lift.value, 0)
        assert.equal(ctx.sheetY, 12)
        check()
        state.onTouchMove(touch(220))
        frame(130)
        state.onTouchEnd(touch(220))
        frame(32)
        assert.ok(ctx.lift.value > 0 && ctx.lift.value < 40)
        check()
        finish()
        check()
        assert.deepEqual(bodyStyle.value, {})
    })
}

test('同心卡片上提和回弹时正文底角跟住底边，内置列表和自定义列表都跟随标题', async t => {
    const { create, frame, finish } = sheetWindow(t)
    for (const custom of [false, true]) {
        const { state, props } = await create({
            visible: true, mode: 'card', height: 400, allowGlassOverflow: true, radiusBottom: 46
        }, custom ? { body: noop } : {})
        const { ctx, bodyStyle, mainStyle } = state
        const { state: list } = await mountList(t, ctx)
        state.panelEl.value = { style: { setProperty: noop } }
        state.mainEl.value = {}
        await nextTick()
        finish()
        assert.equal(corners.get(state.panelId).clipsToBounds, false)
        assert.equal(corners.get(state.mainId).clipsToBounds, true)

        const check = () => {
            const lift = ctx.lift.value
            assert.ok(lift > 0 && lift < 80)
            assert.equal(bodyStyle.value.bottom, '-80px')
            assert.equal(mainStyle.value.overflow, 'hidden')
            assert.equal(mainStyle.value.transform, 'translateY(' + (lift - 80) + 'px)')
            assert.deepEqual(list.sheetContentStyle.value, { paddingTop: '80px', transform: 'translateY(-' + lift + 'px)' })
        }
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        for (const y of [280, 220, 180, 220]) {
            state.onTouchMove(touch(y))
            check()
        }
        frame(130)
        state.onTouchEnd(touch(220))
        frame(32)
        check()
        finish()
        assert.deepEqual(mainStyle.value, { overflow: 'hidden' })
        assert.equal(list.sheetContentStyle.value, null)

        ctx.cornerFailed.value = true
        await nextTick()
        assert.deepEqual(mainStyle.value, {
            overflow: 'hidden', borderBottomLeftRadius: '46px', borderBottomRightRadius: '46px'
        })
        props.mode = 'drawer'
        await nextTick()
        assert.deepEqual(mainStyle.value, {})
    }
})

test('最高档列表一次性预留视口，上提期间行高和底部操作栏位置不变，换档后撤掉预留', async t => {
    const { panel, finish } = sheetWindow(t)
    for (const custom of [true, false]) {
        const { state } = await panel({ anchor: 500, anchors: [240, 500], peekHeight: 0 }, custom ? { body: noop } : {})
        const { ctx, bodyStyle, contentStyle } = state
        const { state: list } = await mountList(t, ctx)
        await nextTick()
        finish()
        assert.deepEqual(bodyStyle.value, {})
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        for (const [y, lift] of [[280, 16], [220, 40], [180, 48], [280, 16]]) {
            state.onTouchMove(touch(y))
            assert.equal(state.contentLift.value, lift)
            assert.equal(bodyStyle.value.bottom, '-80px')
            const style = list.sheetContentStyle.value
            if (custom) {
                assert.equal(contentStyle.value.transform, 'translateY(' + (lift - 80) + 'px)')
                assert.deepEqual(style, { paddingTop: '80px', transform: 'translateY(-' + lift + 'px)' })
            } else {
                assert.deepEqual(style, { paddingBottom: '80px' })
            }
        }
        state.snapTo(240)
        finish()
        assert.deepEqual(bodyStyle.value, { bottom: '260px' })
        assert.deepEqual(contentStyle.value, {})
        assert.equal(list.sheetContentStyle.value, null)
    }
})

test('宽屏卡片上提只平移，松手打断后正文和面板都不留形变', async t => {
    const { create, finish } = sheetWindow(t, 820)
    const { state } = await create({ visible: true, height: 400 })
    const { ctx, panelEl, resolvedPanelStyle, bodyStyle } = state
    const setProperty = t.mock.fn()
    panelEl.value = { style: { setProperty } }
    await nextTick()
    finish()
    const initial = resolvedPanelStyle.value
    state.onHeaderTouchStart()
    state.onTouchStart(touch(300))
    state.onTouchMove(touch(220))
    await nextTick()
    assert.ok(ctx.lift.value > 0)
    assert.equal(state.contentLift.value, 0)
    assert.equal(resolvedPanelStyle.value, initial)
    assert.deepEqual(bodyStyle.value, {})
    assert.deepEqual(setProperty.mock.calls.at(-1).arguments, ['transform', 'translate3d(0, -' + ctx.lift.value + 'px, 0)'])
    state.onTouchCancel()
    finish()
    await nextTick()
    assert.deepEqual(setProperty.mock.calls.at(-1).arguments, ['transform', 'translate3d(0, 0px, 0)'])
})

test('上提行程随实际顶部空间收窄，满高抽屉和浮动面板的静止高度不变', async t => {
    const { create, panel, finish } = sheetWindow(t)
    const drawer = await create({ height: 1, visible: true })
    const floating = await panel({ anchor: 1, anchors: [0.5, 1], peekHeight: 0 })
    const tall = await create({ height: 0.98, visible: true })
    await nextTick()
    finish()
    for (const [state, gap] of [[drawer.state, 40], [floating.state, 40], [tall.state, 16]]) {
        const { ctx } = state
        assert.equal(ctx.panelTop.value - ctx.win.value.areaTop, gap)
        state.onHeaderTouchStart()
        state.onTouchStart(touch(600))
        state.onTouchMove(touch(100))
        assert.ok(ctx.lift.value > gap * 0.9 && ctx.lift.value < gap)
        state.onTouchEnd(touch(100))
        finish()
        assert.equal(ctx.lift.value, 0)
        assert.equal(ctx.sheetY, 0)
    }
})

test('App 静态正文与头部可上提回弹，列表从顶部下拉后反推最多回到展开位', async t => {
    const { state, props, finish } = await sheet(t)
    const { ctx } = state
    props.bodyAtTop = true
    await nextTick()
    state.onTouchStart(touch(100))
    state.onTouchMove(touch(140))
    assert.equal(ctx.sheetY, 32)
    const stopPropagation = t.mock.fn()
    state.onBodyTouchMoveCapture({ ...touch(60), stopPropagation })
    assert.equal(stopPropagation.mock.callCount(), 1)
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    state.onTouchEnd(touch(60))
    finish()

    for (const header of [false, true]) {
        props.bodyScrollable = header
        await nextTick()
        if (header) state.onHeaderTouchStart()
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(60))
        assert.ok(ctx.lift.value > 0)
        state.onTouchEnd(touch(60))
        finish()
        assert.equal(ctx.lift.value, 0)
        assert.equal(ctx.phase, 'open')
    }
})

// 微信捕获按外到内派发。没有真实滚动容器时只核对拦截决策与面板位置。
async function weixinSheet(t, options = {}) {
    const sheetState = await sheet(t, false, weixin)
    const { state, props } = sheetState
    Object.assign(props, { bodyAtTop: true }, options)
    await nextTick()
    const storage = {}
    const owner = { getState: () => storage }
    const point = (dy = 0, dx = 0, id = -3) => ({ identifier: id, clientX: 80 + dx, clientY: 120 + dy })
    let timeStamp = 100
    function send(kind, finger, others = [], dt = 16) {
        const done = kind === 'end' || kind === 'cancel'
        const dataset = { axis: state.bodyGuardAxis.value, top: props.bodyAtTop, slop: state.DRAG_SLOP, lock: state.LOCK }
        const event = {
            touches: done ? others : [...others, finger], changedTouches: finger ? [finger] : [],
            timeStamp: timeStamp += dt, currentTarget: { dataset }, preventDefault: noop
        }
        if (kind === 'move') {
            state.onTouchMove(event)
            if (state.ctx.props.bodyScrollable) return guard.move(event, owner) === false
            return guard.blockActive({ currentTarget: { dataset: { active: true } } }) === false
        }
        guard[done ? 'finish' : 'start'](event, owner)
        if (kind === 'start') state.onTouchStart(event)
        else if (kind === 'end') state.onTouchEnd(event)
        else state.onTouchCancel(event)
    }
    return { ...sheetState, ctx: state.ctx, send, point, storage }
}

test('微信滚动正文只在顶部起手下拉，越过阈值跟手，回推不带起上提阻尼', async t => {
    const { ctx, props, send, point, events, storage } = await weixinSheet(t)
    send('start', point())
    assert.equal(send('move', point(7)), false)
    assert.equal(ctx.mode, 'none')
    assert.equal(send('move', point(8)), true)
    assert.equal(send('move', point(40)), true)
    assert.equal(ctx.sheetY, 32)
    props.bodyAtTop = false
    await nextTick()
    assert.equal(send('move', point(-60)), true)
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    send('end', point(-60))
    assert.equal(storage.mioDrag, null)
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(events, [])
})

test('微信列表途中到顶不接管，下一次从顶下拉快甩只关闭一次', async t => {
    const { ctx, props, send, point, events, finish } = await weixinSheet(t, { bodyAtTop: false })
    send('start', point())
    props.bodyAtTop = true
    await nextTick()
    assert.equal(send('move', point(80)), false)
    send('end', point(80))
    assert.equal(ctx.sheetY, 0)
    send('start', point())
    assert.equal(send('move', point(40)), true)
    send('end', point(60))
    finish()
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('微信上滚、横滑、斜向等距和刷新均让行，转向也不接管', async t => {
    const { ctx, props, send, point } = await weixinSheet(t)
    for (const first of [point(-6), point(-60), point(0, 6), point(8, 8)]) {
        send('start', point())
        assert.equal(send('move', first), false)
        assert.equal(send('move', point(80)), false)
        send('end', point(80))
        assert.equal(ctx.phase, 'open')
        assert.equal(ctx.lift.value, 0)
    }
    for (const prop of ['closeOnContentDrag', 'closable', 'draggable', 'bodyAtTop']) {
        props[prop] = false
        await nextTick()
        send('start', point())
        assert.equal(send('move', point(60)), false)
        props[prop] = true
        await nextTick()
        assert.equal(send('move', point(100)), false)
        send('end', point(100))
        assert.equal(ctx.sheetY, 0)
    }
})

test('微信按住时离顶或开启刷新、堆叠覆盖、第二指及系统取消均不会误关', async t => {
    const { ctx, props, send, point, events, finish, storage } = await weixinSheet(t)
    send('start', point())
    props.bodyAtTop = false
    await nextTick()
    assert.equal(send('move', point(4)), false)
    props.bodyAtTop = true
    await nextTick()
    assert.equal(send('move', point(30)), false)
    send('end', point(30))
    for (const action of ['refresh', 'blocked', 'cancel', 'mode']) {
        send('start', point())
        assert.equal(send('move', point(260)), true)
        const other = point(70, 30, 2)
        send('start', other, [point(260)])
        send('end', other, [point(260)])
        assert.equal(ctx.dragTouchId, -3)
        assert.equal(storage.mioDrag.claimed, true)
        if (action === 'refresh') props.closeOnContentDrag = false
        if (action === 'blocked') ctx.stackTouchBlocked.value = true
        if (action === 'mode') props.bodyScrollable = false
        await nextTick()
        if (action === 'cancel') send('cancel', null)
        else send('end', point(280))
        finish()
        assert.equal(ctx.dragTouchId, null)
        assert.equal(storage.mioDrag, null)
        assert.equal(ctx.sheetY, 0)
        assert.equal(ctx.phase, 'open')
        props.closeOnContentDrag = true
        props.bodyScrollable = true
        ctx.stackTouchBlocked.value = false
        await nextTick()
    }
    assert.deepEqual(events, [])
})

test('微信静态正文与头部保持上提和回弹，刷新开关只影响正文下拉', async t => {
    const { ctx, state, props, send, point, finish } = await weixinSheet(t, { bodyScrollable: false })
    send('start', point())
    assert.equal(send('move', point(-50)), true)
    assert.ok(ctx.lift.value > 0)
    send('end', point(-50), [], 150)
    finish()
    assert.equal(ctx.lift.value, 0)
    props.bodyScrollable = true
    props.closeOnContentDrag = false
    await nextTick()
    state.onHeaderTouchStart()
    state.onTouchStart(touch(100))
    state.onTouchMove(touch(60))
    assert.ok(ctx.lift.value > 0)
    state.onTouchCancel()
    finish()
    assert.equal(ctx.lift.value, 0)
    assert.equal(ctx.phase, 'open')
})

test('微信抽屉示例不在懒挂载的插槽里提前引用原生滚动节点', () => {
    const page = ['sheet', 'floating-panel'].map(name => preprocess(
        new URL('../../pages/component/' + name + '.uvue', import.meta.url), weixin)).join('\n')
    const sheets = page.match(/<mio-(sheet|floating-panel)(?=[\s>])[^>]*>[\s\S]*?<\/mio-\1>/g) ?? []
    const lists = sheets.filter(sheet => /<(?:mio-refresh-scroll|scroll-view)\b/.test(sheet))
    assert.equal(lists.length, 7)
    assert.doesNotMatch(page, /useSheetScroll|:body-at-(?:top|bottom)=|measure\w+Viewport/)
    for (const list of lists) {
        assert.match(list, /<template #body>/)
        if (/title="(?:消息列表|备注填写)"/.test(list)) assert.doesNotMatch(list.split('>')[0], /:height=/)
        assert.doesNotMatch(list, /<scroll-view\b[^>]*\bref\s*=/)
    }
})

test('微信正文先捕获位移再执行 WXS，其他平台保留原有事件路径', () => {
    const file = mioSource('components/mio-sheet/mio-sheet.uvue')
    const mp = preprocess(file, weixin)
    const refresh = preprocess(mioSource('components/mio-refresh-scroll/mio-refresh-scroll.uvue'), weixin)
    assert.match(mp, /drag-guard\.wxs" module="sheetDragGuard"/)
    assert.doesNotMatch(refresh, /module="sheetDragGuard"/)
    assert.match(mp, /mio-sheet-main[^>]*@touchmove\.capture="outerGuard && onTouchMove\(\$event\)"[\s\S]*?mio-sheet-content[^>]*@touchmove\.capture="sheetDragGuard\.move"/)
    assert.match(mp, /@touchmove="sheetDragGuard\.blockActive"/)
    assert.match(mp, /@touchmove\.stop\.prevent="onTouchMove"/)
    for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'APP-HARMONY']) {
        const source = preprocess(file, new Set([target]))
        assert.doesNotMatch(source, /sheetDragGuard|drag-guard\.wxs|canPullFromList/)
        assert.equal(source.includes('@touchmove.capture='), target === 'APP-IOS')
    }
})

// 微信在 scroll-view 内部消费移动，外层只会收到起手和松手。这里刻意不发送外层 move。
const scrollModule = { exports: {} }
Function('module', 'require', readFileSync(mioSource('components/mio-refresh-scroll/scroll-guard.wxs'), 'utf8'))(
    scrollModule, file => { assert.equal(file, '../../shared/mio/drag-guard.wxs'); return guard }
)
const scrollGuard = scrollModule.exports
async function mountList(t, ctx, props = {}, targets) {
    const { host } = ctx.gesture.scroll
    return mount(t, 'refresh-scroll', props, {
        useSheetScrollHost(source) {
            onUnmounted(host.attach(source))
            return host
        }
    }, {}, targets)
}

async function scrollList(t, top, max = 600, options = {}) {
    const { refresh, ...panelProps } = options
    const base = await weixinSheet(t, { bodyAtTop: null, ...panelProps })
    const { state, ctx, point } = base
    const child = await mountList(t, ctx, refresh ? { refresh: async () => {} } : {}, weixin)
    child.state.onScroll({ detail: { scrollTop: top, scrollHeight: max + 400 } })
    assert.equal(state.outerGuard.value, false)
    const rect = { outer: { top: 100, height: 400 }, inner: { top: 100 - top, height: 400 + max } }
    const memory = {}, forwarded = []
    const owner = {
        getState: () => memory,
        selectComponent(selector) {
            assert.equal(selector, '.mio-refresh-scroll')
            return { getBoundingClientRect: () => rect.outer }
        },
        callMethod(method, data) {
            assert.equal(method, 'onSheetDrag')
            forwarded.push(data)
            child.state[method](data)
        }
    }
    let time = 100
    function send(kind, dy, dx = 0, id = -3) {
        const finger = { ...point(dy, dx, id), screenX: 200 + dx, screenY: 320 + dy }
        const dataset = { active: true, viewport: '.mio-refresh-scroll', axis: child.state.axis.value,
            refresh: child.state.refreshEnabled.value, top: child.state.atTop.value, bottom: child.state.atBottom.value,
            slop: child.state.DRAG_SLOP, lock: child.state.lock }
        const event = { currentTarget: { dataset }, instance: { getBoundingClientRect: () => rect.inner },
            changedTouches: [finger], touches: kind === 'end' || kind === 'cancel' ? [] : [finger],
            timeStamp: time += 16, preventDefault: noop }
        if (kind === 'move') return scrollGuard.move(event, owner) === false
        if (kind === 'start') {
            scrollGuard.start(event, owner)
            child.state.activateList(event)
            state.onTouchStart(event)
        } else {
            scrollGuard.finish(event, owner)
            if (kind === 'end') state.onTouchEnd(event)
            else state.onTouchCancel(event)
        }
    }
    return { ...base, child, rect, send, forwarded, memory }
}

test('微信自然高度内置列表覆盖旧静态参数，只有到顶下拉能收起，每次起手只复核一次尺寸', async t => {
    const { ctx, state, child, rect, send } = await scrollList(t, 200, 600, { bodyAtTop: true, bodyScrollable: false })
    ctx.builtinScroll.value = true
    ctx.autoFit.value = true
    const measure = t.mock.method(ctx.content, 'fitLayout')
    assert.equal(child.state.autoFit.value, true)
    assert.equal(state.scrollable.value, true)
    assert.equal(ctx.gesture.scroll.atTop.value, false)
    send('start', 0)
    assert.equal(send('move', 20), false)
    assert.equal(send('move', 50), false)
    send('end', 50)
    assert.equal(measure.mock.callCount(), 1)
    assert.equal(ctx.sheetY, 0)
    rect.inner.top = rect.outer.top
    child.state.onScroll({ detail: { scrollTop: 0, scrollHeight: 1000 } })
    send('start', 0)
    assert.equal(send('move', 40), true)
    assert.equal(ctx.sheetY, 32)
    assert.equal(measure.mock.callCount(), 2)
    send('cancel', 40)
})

test('微信列表滚到上下边界后只拦向外的移动，反向立即能滚，途中到顶不收起', async t => {
    const { send, rect, ctx, forwarded } = await scrollList(t, 300)
    send('start', 0)
    assert.equal(send('move', -300), false)
    rect.inner.top = -500
    assert.equal(send('move', -340), true)
    assert.equal(send('move', -360), true)
    assert.equal(send('move', -320), false)
    assert.equal(send('move', 240), false)
    rect.inner.top = 100
    assert.equal(send('move', 270), true)
    assert.equal(send('move', 250), false)
    send('end', 250)
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(forwarded, [])
})

test('微信内部列表顶部起手后跟手收起，回推锁住列表，无需外层捕获移动', async t => {
    const { send, ctx, memory, forwarded, finish, events } = await scrollList(t, 0)
    send('start', 0)
    assert.equal(send('move', 6), true)
    assert.equal(forwarded.length, 0)
    assert.equal(send('move', 48), true)
    assert.equal(ctx.sheetY, 40)
    assert.equal(send('move', 80, 0, 7), false)
    assert.equal(ctx.sheetY, 40)
    assert.equal(send('move', -60), true)
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    send('cancel', -60)
    finish()
    assert.equal(memory.mioScroll, null)
    assert.deepEqual(events, [])
    send('start', 0)
    assert.equal(send('move', 70), true)
    send('end', 95)
    finish()
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('微信开启刷新时整次下拉优先刷新，短列表上推仍不能带动背景', async t => {
    const { send, forwarded } = await scrollList(t, 0, 0, { refresh: true })
    send('start', 0)
    assert.equal(send('move', 80), false)
    assert.equal(send('move', 10), false)
    send('end', 10)
    send('start', 0)
    assert.equal(send('move', -40), true)
    send('end', -40)
    assert.deepEqual(forwarded, [])
})

test('微信禁止拖动仍守住边界，横滑让行，实际位置优先于滞后的到顶事件', async t => {
    const { send, props, rect, forwarded, child } = await scrollList(t, 0, 600, { draggable: false })
    send('start', 0)
    assert.equal(send('move', 40), true)
    assert.equal(send('move', 35), false)
    send('end', 35)
    send('start', 0)
    assert.equal(send('move', 10, 40), false)
    assert.equal(send('move', 100, 40), false)
    send('end', 100)
    props.draggable = true
    await nextTick()
    rect.inner.top = 0
    send('start', 0)
    assert.equal(send('move', 50), false)
    send('end', 50)
    assert.deepEqual(forwarded, [])
    child.state.onScroll({ detail: { scrollTop: 100, scrollHeight: 1000 } })
    await nextTick()
    rect.inner.top = 100
    send('start', 0)
    assert.equal(send('move', 50), true)
    assert.equal(forwarded.length, 1)
    send('cancel', 50)
})

test('微信普通列表和刷新列表都在原生滚动区内拦截，其他端不引入守卫', () => {
    const file = mioSource('components/mio-refresh-scroll/mio-refresh-scroll.uvue')
    assert.match(preprocess(file, weixin), /<scroll-view\b[^>]*>\s*<view\b[^>]*@touchmove="scrollGuard\.move"/)
    for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'APP-HARMONY']) {
        assert.doesNotMatch(preprocess(file, new Set([target])), /scrollGuard|onSheetDrag|drag-guard\.wxs/)
    }
})

test('微信滚动组件只接入最近的 Sheet，卸载最后一个列表后恢复外层处理', async t => {
    const { provideSheetScroll, useSheetScrollHost } = await import(mioSource('shared/mio/sheet/scroll.ts', weixin))
    const parents = [], hosts = [], canceled = []
    const renderer = createRenderer({
        createElement: () => ({}), createComment: () => ({}), createText: () => ({}),
        insert: noop, remove: noop, patchProp: noop, setText: noop, setElementText: noop,
        parentNode: () => null, nextSibling: () => null
    })
    const list = { setup() { hosts.push(useSheetScrollHost({
        atTop: ref(true), canRefresh: ref(false), measure: noop
    })); return () => null } }
    const size = ref(2)
    const panel = { setup(_, { slots }) {
        const index = parents.length
        parents.push(provideSheetScroll({ bodyScrollable: true }, {
            canPull: () => index === 0, lock: 8, drag: noop, cancel: () => canceled.push(index),
            lift: ref(0), liftLimit: ref(40), pinBottom: ref(true)
        }))
        return () => h('view', slots.default())
    } }
    const app = renderer.createApp({ render: () => h('view', [
        h(list),
        h(panel, () => [
            ...Array.from({ length: size.value }, (_, i) => h(list, { key: i })),
            h(panel, { key: 'nested' }, () => h(list))
        ])
    ]) })
    app.mount({})
    t.after(() => app.unmount())
    assert.equal(hosts[0], null)
    assert.equal(hosts[1], hosts[2])
    assert.equal(hosts[1].axis.value, 'down')
    assert.equal(hosts[3].axis.value, '')
    assert.equal(parents[0].outerGuard.value, false)
    assert.equal(parents[0].bodyGuardAxis.value, '')
    size.value = 1
    await nextTick()
    assert.equal(parents[0].outerGuard.value, false)
    size.value = 0
    await nextTick()
    assert.deepEqual(canceled, [0])
    assert.equal(parents[0].bodyGuardAxis.value, 'down')
    assert.equal(parents[1].outerGuard.value, false)
})

test('iOS 回弹期间起手整次留给列表，归位后重新下拉才能关闭 Sheet', async t => {
    const { state, finish, events } = await sheet(t)
    const { ctx } = state
    const { state: list } = await mountList(t, ctx)
    let top = 0
    list.scrollElement.value = { get scrollTop() { return top }, set scrollTop(value) { assert.fail('不应写入 ' + value) } }
    const scroll = scrollTop => {
        top = scrollTop
        list.handleScroll({ detail: { scrollTop, scrollHeight: 1250 } })
    }
    const listMove = y => {
        const event = { ...touch(y), preventDefault: assert.fail, stopPropagation: assert.fail,
            get changedTouches() { assert.fail('交给列表后不再读取移动坐标') } }
        state.onBodyTouchMoveCapture(event)
        state.onTouchMove(event)
        assert.equal(ctx.mode, 'none')
        assert.equal(ctx.sheetY, 0)
    }
    scroll(240)
    state.onTouchStart(touch(100))
    scroll(-118)
    listMove(480)
    state.onTouchEnd(touch(480))

    scroll(-82)
    state.onTouchStart(touch(100))
    listMove(150)
    scroll(0)
    listMove(390)
    state.onTouchEnd(touch(390))
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(events, [])

    // 已归位后新起手，越过拖动阈值前的轻微越界属于本次下拉。
    state.onTouchStart(touch(100))
    scroll(-3)
    state.onTouchMove(touch(390))
    assert.equal(ctx.sheetY, 282)
    state.onTouchEnd(touch(390))
    finish()
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('iOS 只检查手指命中的列表，节点和滚动事件任一仍越界时都不抢下拉', async t => {
    const { state, finish } = await sheet(t)
    const a = await mountList(t, state.ctx)
    const b = await mountList(t, state.ctx)
    a.state.scrollElement.value = Object.freeze({ scrollTop: -90 })
    const drag = list => {
        list.activateList({ touches: [{}] })
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(140))
        const moved = state.ctx.sheetY
        state.onTouchCancel()
        finish()
        return moved
    }
    assert.equal(drag(a.state), 0)
    state.onHeaderTouchStart()
    assert.equal(drag(a.state), 40)
    b.state.onScroll({ detail: { scrollTop: -25, scrollHeight: 900 } })
    assert.equal(drag(b.state), 0)
    b.state.scrollElement.value = Object.freeze({ scrollTop: 0 })
    assert.equal(drag(b.state), 0)
    b.state.onScroll({ detail: { scrollTop: 0, scrollHeight: 900 } })
    assert.equal(drag(b.state), 32)
    assert.equal(drag(a.state), 0)
})

test('App 普通列表自动交接顶部，刷新与显式边界优先，头部仍可拖动', async t => {
    const { state, props, finish } = await sheet(t)
    const { ctx } = state
    const child = await mountList(t, ctx)
    const drag = () => {
        child.state.activateList({ touches: [{}] })
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(150))
        const moved = ctx.sheetY
        state.onTouchCancel()
        finish()
        return moved
    }
    assert.equal(drag(), 42)
    child.state.onScroll({ detail: { scrollTop: 80, scrollHeight: 900 } })
    assert.equal(drag(), 0)
    child.state.onScroll({ detail: { scrollTop: 0, scrollHeight: 900 } })
    props.bodyAtTop = false
    await nextTick()
    assert.equal(drag(), 0)
    props.bodyAtTop = null
    child.props.refresh = async () => {}
    await nextTick()
    assert.equal(drag(), 0)
    state.onHeaderTouchStart()
    assert.equal(drag(), 50)
    child.props.refresherEnabled = false
    await nextTick()
    assert.equal(drag(), 42)
})

for (const platform of ['APP-IOS', 'APP-ANDROID', 'WEB']) {
    test(platform + ' 滚动途中到底、末页重新上滑及短列表均交给列表回弹', async t => {
        const targets = new Set(platform === 'WEB' ? [platform] : ['APP', platform])
        const { state, finish } = await sheet(t, false, targets)
        const { ctx } = state
        const child = await mountList(t, ctx, { loadMore: async () => {} }, targets)
        const list = child.state
        list.scrollElement.value = { getBoundingClientRectAsync: async () => ({ height: 400 }) }
        list.contentElement.value = { getBoundingClientRectAsync: async () => ({ height: 1000 }) }
        await list.measureBottom()
        const move = y => {
            const event = { ...touch(y), preventDefault: assert.fail, stopPropagation: assert.fail }
            if (platform === 'APP-IOS') state.onBodyTouchMoveCapture(event)
            state.onTouchMove(event)
            assert.equal(ctx.mode, 'none')
            assert.equal(ctx.sheetY, 0)
            assert.equal(ctx.lift.value, 0)
        }
        list.onScroll({ detail: { scrollTop: 560, scrollHeight: 1000 } })
        state.onTouchStart(touch(200))
        move(170)
        list.onScroll({ detail: { scrollTop: 600, scrollHeight: 1000 } })
        assert.equal(list.atBottom.value, true)
        move(140)
        child.props.hasMore = false
        await nextTick()
        move(110)
        move(80)
        state.onTouchEnd(touch(80))

        for (const [scrollTop, scrollHeight] of [[600, 1000], [0, 200]]) {
            list.onScroll({ detail: { scrollTop, scrollHeight } })
            assert.equal(list.atBottom.value, true)
            state.onTouchStart(touch(200))
            move(150)
            state.onTouchEnd(touch(150))
        }

        state.onHeaderTouchStart()
        state.onTouchStart(touch(200))
        state.onTouchMove(touch(150))
        assert.ok(ctx.lift.value > 0)
        assert.equal(list.sheetContentStyle.value.paddingTop, '40px')
        assert.equal(list.sheetContentStyle.value.transform, 'translateY(-' + ctx.lift.value + 'px)')
        state.onTouchEnd(touch(150))
        finish()
        assert.equal(list.sheetContentStyle.value?.paddingTop, undefined)
    })
}

test('浮动面板每次展开后重新量测，列表卸载后不沿用之前的边界', async t => {
    const { state, finish } = await sheet(t, true)
    const { ctx } = state
    const child = await mountList(t, ctx)
    let height = 200
    child.state.scrollElement.value = { getBoundingClientRectAsync: async () => ({ height: 400 }) }
    child.state.contentElement.value = { getBoundingClientRectAsync: async () => ({ height }) }
    for (height of [200, 800]) {
        ctx.motion.setOpened(true)
        ctx.motion.slideTo(true)
        finish()
        await new Promise(resolve => setImmediate(resolve))
        assert.equal(child.state.atBottom.value, height <= 400)
        ctx.motion.setOpened(false)
        ctx.motion.slideTo(false)
        finish()
    }
    child.unmount()
    assert.equal(ctx.gesture.scroll.atTop.value, false)
})

test('微信刷新开关变化后重新起手才能收起，显式禁止时只拦截越界', async t => {
    const { child, props, ctx, send, finish } = await scrollList(t, 0, 600, { refresh: true })
    send('start', 0)
    assert.equal(send('move', 40), false)
    child.props.refresherEnabled = false
    await nextTick()
    assert.equal(send('move', 120), false)
    send('end', 120)
    assert.equal(ctx.sheetY, 0)
    send('start', 0)
    assert.equal(send('move', 80), true)
    assert.equal(ctx.sheetY, 72)
    child.props.refresherEnabled = true
    await nextTick()
    send('end', 140)
    finish()
    assert.equal(ctx.phase, 'open')
    child.props.refresherEnabled = false
    props.bodyAtTop = false
    await nextTick()
    send('start', 0)
    assert.equal(send('move', 40), true)
    assert.equal(ctx.sheetY, 0)
    send('end', 40)
})

test('多个列表用首指命中的边界，卸载后恢复到剩余的列表', async t => {
    const { state } = await sheet(t)
    const a = await mountList(t, state.ctx, { refresh: async () => {} })
    const b = await mountList(t, state.ctx, { scrollTop: 100 })
    const { scroll } = state.ctx.gesture
    assert.equal(scroll.canClose.value, false)
    b.state.activateList({ touches: [{}] })
    assert.equal(scroll.canClose.value, true)
    assert.equal(scroll.atTop.value, false)
    a.state.activateList({ touches: [{}, {}] })
    assert.equal(scroll.atTop.value, false)
    b.unmount()
    assert.equal(scroll.atTop.value, true)
    assert.equal(scroll.canClose.value, false)
})

test('手动接入原生 scroll-view 保留旧接口，替换节点后丢弃旧量测', async t => {
    const { useSheetScroll } = await import(mioSource('components/mio-sheet/use-sheet-scroll.ts'))
    let list
    await mount(t, 'refresh-scroll', {}, { useSheetScrollHost() {
        list = useSheetScroll()
        return null
    } })
    list.scrollEl.value = { getBoundingClientRectAsync: async () => ({ height: 300 }) }
    list.contentEl.value = { getBoundingClientRectAsync: async () => ({ height: 150 }) }
    const previous = list.measure()
    list.contentEl.value = { getBoundingClientRectAsync: async () => ({ height: 650 }) }
    await previous
    assert.equal(list.atBottom.value, false)
    await list.measure()
    list.onScroll({ detail: { scrollTop: 350, scrollHeight: 650 } })
    assert.equal(list.atTop.value, false)
    assert.equal(list.atBottom.value, true)
    list.onScroll({ detail: { scrollTop: 0, scrollHeight: 650 } })
    assert.equal(list.atTop.value, true)
    assert.equal(list.atBottom.value, false)
    list.onReachBottom()
    assert.equal(list.atBottom.value, true)
})

const android = new Set(['APP', 'APP-ANDROID'])

test('Android 磨砂卡片移除实色底层并保留屏幕底角半径，清除背景时恢复原生层', async t => {
    const { state, props } = await mountSheetCard(t, android)
    props.glass = { enabled: true }
    await nextTick()
    assert.equal(state.cornerLayer.value, true)
    props.rootStyle = { backgroundColor: 'rgba(255, 255, 255, 0.62)', backdropFilter: 'blur(12px)' }
    await nextTick()
    assert.equal(state.cornerLayer.value, false)
    assert.equal(state.resolvedPanelStyle.value.backdropFilter, 'blur(12px)')
    assert.equal(state.resolvedPanelStyle.value.borderBottomLeftRadius, '12px')
    props.rootStyle = 'backdrop-filter: blur(6px)'
    await nextTick()
    assert.equal(state.cornerLayer.value, false)
    assert.equal(state.resolvedPanelStyle.value['backdrop-filter'], 'blur(6px)')
    props.rootStyle = { opacity: 0.9 }
    await nextTick()
    assert.equal(state.cornerLayer.value, true)
    assert.equal(state.resolvedPanelStyle.value.borderBottomLeftRadius, undefined)
})

test('Android 单卡逐帧位移直接写入元素，改样式和几何时带上当前位移', async () => {
    const { createPlatform } = await import(mioSource('shared/mio/sheet/core/platform/app.ts', android))
    const { createSheetSurface } = await import(mioSource('shared/mio/sheet/core/sheet-surface.ts', android))
    const ctx = {
        props: ref({ rootStyle: {} }).value, win: ref(null), preparingPeek: ref(false),
        panelTop: ref(100), panelH: ref(400),
        stack: null, stackScale: ref(1), panelScaleY: ref(1), panelOffset: ref(0),
        form: ref({ centered: false })
    }
    const platform = createPlatform(ctx)
    ctx.platform = platform
    const { resolvedPanelStyle } = createSheetSurface(ctx, {}, () => false)
    platform.move(400)
    platform.rest(400)
    assert.equal(resolvedPanelStyle.value.transform, 'translateY(400px)')
    const writes = []
    platform.panelEl.value = { style: { setProperty: (name, value) => writes.push([name, value]) } }
    platform.move(0)
    platform.rest(0)
    const initial = resolvedPanelStyle.value
    for (const y of [5, 15, 25]) {
        platform.move(y)
        assert.equal(resolvedPanelStyle.value, initial)
        assert.deepEqual(writes.at(-1), ['transform', 'translateY(' + y + 'px)'])
    }
    ctx.props.rootStyle = { opacity: 0.8 }
    assert.equal(resolvedPanelStyle.value.transform, 'translateY(25px)')
    platform.move(35)
    ctx.panelH.value = 410
    assert.equal(resolvedPanelStyle.value.transform, 'translateY(35px)')
})

async function stackPanels(t, count, props, targets) {
    mockSheetBridge(t)
    const { createSheetStack, SHEET_STACK_KEY } = await import(mioSource('shared/mio/sheet/stack.ts', targets))
    const { createSheetContext } = await import(mioSource('shared/mio/sheet/sheet-context.ts', targets))
    const { resolveForm } = await import(mioSource('components/mio-sheet/form/resolve-sheet-form.ts', targets))
    const stack = createSheetStack(() => 10)
    const panels = []
    const panel = { setup() {
        const ctx = createSheetContext({ liftEnabled: true, ...props }, {
            stack, form: (win, wasCenter) => resolveForm(props, win, wasCenter), anchor: noop
        }, null, null, {}, {})
        ctx.opened.value = true
        ctx.phase = 'open'
        stack.add(ctx.stackEntry)
        panels.push(ctx)
        return () => null
    } }
    const renderer = createRenderer({ createElement: () => ({}), createComment: () => ({}), insert: noop, remove: noop })
    const app = renderer.createApp({ render: () => h('view', Array.from({ length: count }, () => h(panel))) })
    app.provide(SHEET_STACK_KEY, stack)
    app.mount({})
    t.after(() => app.unmount())
    return panels
}

test('Android 三层抽屉从正文上提再松手，模板在回弹每一帧都保持 10px 露边', async t => {
    const { frame } = sheetClock(t)
    const panels = await stackPanels(t, 3, {
        height: 1, closable: true, draggable: true, bodyScrollable: false, bodyAtTop: true
    }, android)
    const { createSheetSurface } = await import(mioSource('shared/mio/sheet/core/sheet-surface.ts', android))
    const styles = panels.map(ctx => {
        ctx.platform.panelEl.value = { style: { setProperty: noop } }
        ctx.win.value = { width: 432, screenW: 432, screenH: 796, areaH: 796, areaTop: 0, barBottom: 0 }
        ctx.layout.refresh()
        return createSheetSurface(ctx, {}, () => false).resolvedPanelStyle
    })
    // 只操作前卡。手动给后卡补写 transform 会掩盖模板在回弹中没有更新的问题。
    const front = panels[2]
    const checkEdges = () => {
        const tops = styles.map(({ value }) => {
            const scaleY = Number(value.transform.match(/scaleY\(([^)]+)\)/)?.[1] ?? 1)
            return Math.round(parseFloat(value.top) + parseFloat(value.height) * (1 - scaleY))
        })
        const top = Math.round(40 - front.lift.value)
        assert.deepEqual(tops, [top, top + 10, top + 20])
    }
    checkEdges()
    front.gesture.onTouchStart(touch(680))
    for (const y of [580, 400, 200]) {
        front.gesture.onTouchMove(touch(y))
        checkEdges()
    }
    assert.ok(front.lift.value > 30)
    frame(200)
    front.gesture.onTouchEnd(touch(200))
    assert.equal(front.phase, 'settle')
    for (let i = 0; i < 60 && front.phase === 'settle'; i++) {
        frame()
        checkEdges()
    }
    assert.equal(front.phase, 'open')
    assert.equal(front.lift.value, 0)
})

test('叠开 Sheet 时后层缩小，前层上提只带动后层纵向跟随并保持露边', async t => {
    const panels = await stackPanels(t, 2, { mode: 'card' })
    const [back, front] = panels
    assert.equal(back.stackScale.value, 1)
    for (const width of [390, 800]) {
        front.liftOffset.value = 0
        for (const ctx of panels) {
            ctx.win.value = { width, screenW: width, screenH: 844, fullH: 844, areaH: 844, areaTop: 0, barBottom: 0, origin: 0 }
            ctx.layout.refresh()
        }
        assert.equal(back.stackScale.value, 0.96)
        front.liftOffset.value = 20
        assert.equal(back.stackScale.value, 0.96)
        const centered = back.form.value.centered
        assert.equal(centered, width === 800)
        assert.equal(back.panelScaleY.value, centered ? 1 : 1 + 20 / back.panelH.value)
        // 缩放原点在底边，居中卡片等比缩放，贴底卡片只沿纵向延展。
        const scaleY = centered ? back.stackScale.value : back.panelScaleY.value
        const top = back.panelTop.value + back.panelH.value * (1 - scaleY) + back.panelOffset.value
        assert.equal(Math.round(front.panelTop.value - 20 - top), 10)
    }
})
// 两个入口使用同一套时钟、触点和尺寸桩，校验不同的收起与遮罩契约。
test('浮动面板按实际触点区分轻点、横划、阻尼下拉和拖回原点', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const { state, events } = await panel({ peekHeight: 80, anchors: [240, 500] })
    await nextTick()
    finish()
    const swipe = (x, y) => {
        const e = touch(y)
        e.changedTouches[0].screenX = x
        return e
    }
    for (const path of [[swipe(180, 302)], [swipe(200, 286)], [touch(310)], [touch(235), touch(300)]]) {
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        for (const event of path) { frame(); state.onTouchMove(event) }
        frame(120)
        state.onTouchEnd(path.at(-1))
        finish()
        assert.deepEqual(events, [])
        assert.equal(state.ctx.sheetY, 420)
    }
    // 有的端合并最后一次移动，只能从结束事件读到离开热区的触点。
    state.onHeaderTouchStart()
    state.onTouchStart(touch(300))
    state.onTouchEnd(swipe(180, 300))
    finish()
    assert.deepEqual(events, [])
    state.onHeaderTouchStart()
    state.onTouchStart(touch(300))
    state.onTouchEnd(swipe(83, 301))
    finish()
    assert.deepEqual(events, [['update:anchor', 240], ['change', 240]])
})

test('拖动时删掉最高档，抽屉与浮动面板都保留有效目标，旧触点不能提交收起', async t => {
    const { create, panel, frame, finish } = sheetWindow(t)
    for (const mountPanel of [create, panel]) {
        const { state, props, events } = await mountPanel({ anchor: 300, anchors: [300, 600] })
        await nextTick()
        finish()
        events.length = 0
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        frame()
        state.onTouchMove(touch(280))
        const { ctx } = state
        assert.equal(ctx.panelH.value - ctx.sheetY, 320)
        props.anchors = [300]
        await nextTick()
        assert.equal(ctx.dragTouchId, null)
        assert.equal(ctx.sheetY, 0)
        state.onTouchMove(touch(700))
        state.onTouchEnd(touch(700))
        finish()
        assert.equal(ctx.anchors.current.value, 300)
        assert.equal(ctx.phase, 'open')
        assert.deepEqual(events, [])
    }
})

test('上提途中关闭再恢复 liftEnabled 不带回旧拉伸，取消回弹后没有残留帧', async t => {
    const { create, frame, frames, finish } = sheetWindow(t)
    const { state, props, events } = await create({ visible: true, height: 400 })
    const { ctx } = state
    finish()
    const lift = () => {
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        frame()
        state.onTouchMove(touch(220))
        assert.equal(ctx.lift.value, 40)
    }
    lift()
    props.liftEnabled = false
    await nextTick()
    props.liftEnabled = true
    await nextTick()
    assert.equal(ctx.lift.value, 0)
    state.onTouchMove(touch(236))
    assert.equal(ctx.sheetY, 16)
    state.onTouchCancel()
    finish()
    lift()
    state.onTouchEnd(touch(220))
    frame()
    assert.equal(frames.size, 1)
    props.liftEnabled = false
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(events, [['open']])
})

test('浮动面板首次量头部时连续开关，迟到的旧读数不重放入场，当前读数保留安全区', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { state, events } = await panel({ head: 'header', anchors: [200, 500] })
    const { ctx } = state
    ctx.page = { safeAreaInsets: { bottom: 34 } }
    await nextTick()
    const initial = queries.at(-1)
    state.expand()
    await nextTick()
    frame()
    state.collapse()
    await nextTick()
    finish()
    initial.complete([{ height: 180 }])
    queries.at(-1).complete([{ height: 60 }])
    finish()
    assert.equal(ctx.closedH, 94)
    assert.equal(ctx.panelH.value - ctx.sheetY, 94)
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [['update:anchor', 200], ['update:anchor', 0]])
})

test('首次量测连续失败时露头仍可操作，安全区缺失时可重新量测', async t => {
    const { panel, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { state, props } = await panel({})
    const { ctx } = state
    ctx.page = {}
    await nextTick()
    for (let i = 0; i < 4; i++) {
        queries.at(-1).complete([{ height: NaN }])
        t.mock.timers.tick(32)
    }
    finish()
    assert.equal(queries.length, 4)
    assert.equal(ctx.preparingPeek.value, false)
    assert.equal(ctx.closedH, 44)
    props.head = 'header'
    await nextTick()
    queries.at(-1).complete([{ height: 64 }])
    finish()
    assert.equal(ctx.closedH, 64)
    ctx.page = { safeAreaInsets: { bottom: NaN } }
    props.head = 'handle'
    await nextTick()
    queries.at(-1).complete([{ height: 40 }])
    finish()
    assert.equal(ctx.closedH, 40)
})

test('露头进场或改变收起高度时调用展开，从当前帧继续且只通知最终档', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    for (const resize of [false, true]) {
        const { state, props, events } = await panel({ peekHeight: 80, anchors: [240, 500] })
        await nextTick()
        if (resize) {
            finish()
            props.peekHeight = 160
            await nextTick()
        }
        frame(50)
        const { ctx } = state
        const y = ctx.sheetY
        assert.ok(y > ctx.layout.yClosed())
        state.expand()
        assert.equal(ctx.sheetY, y)
        finish()
        assert.equal(ctx.sheetY, 260)
        assert.deepEqual(events, [['update:anchor', 240], ['change', 240]])
    }
})

test('把手随非布局属性更新时不重复量头部，切到标题栏仍更新，定高露出不量', async t => {
    const { panel, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { props, state } = await panel({})
    await nextTick()
    queries[0].complete([{ height: 44 }])
    finish()
    for (let i = 0; i < 30; i++) {
        props.rootStyle = { opacity: 0.7 + i / 100 }
        await nextTick()
    }
    assert.equal(queries.length, 1)
    props.head = 'header'
    await nextTick()
    assert.equal(queries.length, 2)
    queries.at(-1).complete([{ height: 60 }])
    finish()
    assert.equal(state.ctx.closedH, 60)
    props.peekHeight = 0
    await nextTick()
    finish()
    assert.equal(queries.length, 2)
    assert.equal(state.ctx.closedH, 0)
})

test('宽屏重复开关仅在每次打开时量窗一次，其他隐藏实例不补量', async t => {
    const { create, finish, read } = sheetWindow(t, 820)
    const { props } = await create({ height: 400 })
    await create({ height: 500 })
    for (let i = 1; i <= 3; i++) {
        props.visible = true
        await nextTick()
        finish()
        t.mock.timers.tick(500)
        assert.equal(read.mock.callCount(), i)
        props.visible = false
        await nextTick()
        finish()
        t.mock.timers.tick(500)
        assert.equal(read.mock.callCount(), i)
    }
})

test('浮动面板默认露出头部和安全区，切换零高度与像素露出量不触发换档', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { state, events, props } = await panel({})
    const { ctx, expand, collapse } = state
    ctx.page = { safeAreaInsets: { bottom: 34 } }
    await nextTick()
    queries.at(-1).complete([{ height: 44 }])
    finish()
    assert.equal(ctx.props.overlay, false)
    assert.equal(ctx.props.peekHeight, 'header')
    assert.equal(ctx.showHandle.value, true)
    assert.equal(ctx.canDrag.value, true)
    assert.equal(ctx.stack, null)
    assert.equal(ctx.closedH, 78)
    assert.equal(ctx.panelH.value, 650)
    assert.equal(ctx.panelH.value - ctx.sheetY, 78)
    const mask = t.mock.fn()
    ctx.maskEl.value = { setProgress: mask }
    props.peekHeight = 0
    await nextTick()
    frame(16)
    assert.ok(ctx.sheetY > 572 && ctx.sheetY < 650)
    finish()
    assert.equal(ctx.sheetY, 650)
    assert.equal(ctx.peekShadowVisible.value, false)
    assert.equal(ctx.mounted.value, true)
    props.peekHeight = 120
    await nextTick()
    finish()
    assert.equal(ctx.closedH, 120)
    assert.equal(ctx.panelH.value - ctx.sheetY, 120)
    assert.equal(ctx.peekShadowVisible.value, true)
    assert.deepEqual(mask.mock.calls.map(call => call.arguments[0]), [0])
    assert.deepEqual(events, [])
    expand()
    finish()
    assert.deepEqual(events, [['update:anchor', 0.8], ['change', 0.8]])
    props.peekHeight = 0
    await nextTick()
    assert.equal(ctx.sheetY, 0)
    collapse()
    finish()
    assert.equal(ctx.sheetY, 650)
    assert.deepEqual(events.slice(-2), [['update:anchor', 0], ['change', 0]])
})

test('浮动面板的三个公开方法、外部换档和回写共用一个目标', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const { state, events, props } = await panel({
        peekHeight: 120, anchors: [0, 600, 60, 120, 200, 400, 200]
    })
    await nextTick()
    finish()
    const { ctx, expand, collapse, snapTo, current } = state
    assert.equal(ctx.closedH, 120)
    assert.equal(ctx.anchors.firstValue, 200)
    assert.equal(current.value, 0)
    expand()
    assert.deepEqual(events, [['update:anchor', 200]])
    assert.equal(current.value, 200)
    props.anchor = 200
    await nextTick()
    finish()
    assert.equal(ctx.panelH.value - ctx.sheetY, 200)
    assert.deepEqual(events, [['update:anchor', 200], ['change', 200]])
    events.length = 0
    snapTo(380)
    assert.deepEqual(events, [['update:anchor', 400]])
    frame()
    props.anchor = 600
    await nextTick()
    finish()
    assert.equal(ctx.sheetY, 0)
    assert.equal(current.value, 600)
    assert.deepEqual(events, [['update:anchor', 400], ['change', 600]])
    events.length = 0
    snapTo(Number.NaN)
    snapTo(-1)
    snapTo(600)
    finish()
    assert.deepEqual(events, [])
    snapTo(0)
    props.anchor = 0
    await nextTick()
    finish()
    assert.deepEqual(events, [['update:anchor', 0], ['change', 0]])
    assert.equal(current.value, 0)
    collapse()
    finish()
    assert.equal(events.length, 2)
})

test('浮动面板只要离开收起位就拦截，进度跨过中间档直到最高档才达到 1', async t => {
    const { panel, finish, frame } = sheetWindow(t)
    const { state, props } = await panel({ overlay: true, peekHeight: 100, anchors: [250, 400, 700] })
    await nextTick()
    finish()
    const { ctx } = state
    const progress = []
    ctx.maskEl.value = { setProgress: value => progress.push(value) }
    await nextTick()
    assert.deepEqual(progress, [0])
    state.onHeaderTouchStart()
    state.onTouchStart(touch(700))
    for (const [distance, expected] of [[4, 4 / 600], [150, 0.25], [300, .5], [600, 1], [640, 1]]) {
        frame()
        state.onTouchMove(touch(700 - distance))
        assert.equal(progress.at(-1), expected)
    }
    state.onTouchCancel()
    finish()
    assert.equal(progress.at(-1), 0)
    state.snapTo(400)
    finish()
    assert.equal(progress.at(-1), .5)
    ctx.maskEl.value = null
    props.overlay = false
    await nextTick()
    const second = []
    props.overlay = true
    ctx.maskEl.value = { setProgress: value => second.push(value) }
    await nextTick()
    assert.deepEqual(second, [.5])
    state.collapse()
    frame()
    assert.ok(second.at(-1) > 0 && second.at(-1) < .5)
    finish()
    assert.equal(second.at(-1), 0)
})

test('独立抽屉仍在首个展开档达到最大遮罩暗度', async t => {
    const { create, finish } = sheetWindow(t)
    const { state: { ctx }, props } = await create({ overlay: true, anchor: 200, anchors: [200, 600] })
    const progress = []
    ctx.maskEl.value = { setProgress: value => progress.push(value) }
    await nextTick()
    finish()
    assert.equal(progress.at(-1), 1)
    props.anchor = 0
    await nextTick()
    finish()
    assert.equal(progress.at(-1), 0)
    assert.equal(ctx.shown.value, false)
})

test('自定义露出量变化时按实际高度剔除遮住的档位，保持正文实例并校正模型', async t => {
    const { panel, finish } = sheetWindow(t)
    const { state, props, events } = await panel({ anchors: [100, 240, .8], anchor: 100, peekHeight: 0 })
    const { ctx, current } = state
    await nextTick()
    finish()
    assert.equal(ctx.panelH.value - ctx.sheetY, 100)
    assert.deepEqual(events, [['change', 100]])
    events.length = 0
    props.peekHeight = 120
    await nextTick()
    assert.equal(current.value, 240)
    assert.equal(ctx.panelH.value - ctx.sheetY, 240)
    assert.equal(ctx.mounted.value, true)
    assert.deepEqual(events, [['update:anchor', 240], ['change', 240]])
    props.anchor = 240
    await nextTick()
    props.anchors = [240, .8]
    props.peekHeight = 0
    await nextTick()
    assert.equal(events.length, 2)
})

test('按住浮动面板时关闭拖动，恢复后要重新起手，轻点仍可以展开', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const { state, props, events } = await panel({ peekHeight: 120 })
    await nextTick()
    finish()
    state.onHeaderTouchStart()
    state.onTouchStart(touch(600))
    props.draggable = false
    await nextTick()
    props.draggable = true
    await nextTick()
    frame()
    state.onTouchMove(touch(200))
    state.onTouchEnd(touch(200))
    finish()
    assert.equal(state.current.value, 0)
    props.draggable = false
    await nextTick()
    state.onHeaderTouchStart()
    state.onTouchStart(touch(600))
    state.onTouchMove(touch(400))
    state.onTouchEnd(touch(400))
    finish()
    assert.deepEqual(events, [])
    state.onHeaderTouchStart()
    state.onTouchStart(touch(400))
    state.onTouchEnd(touch(400))
    finish()
    assert.deepEqual(events, [['update:anchor', .8], ['change', .8]])
})

test('浮动面板可独立关闭正文下拉，标题栏仍能收起', async t => {
    const { panel, finish } = sheetWindow(t)
    const { state, events } = await panel({
        dragFromContent: false, peekHeight: 0, anchor: .8, bodyAtTop: true
    }, { body: noop })
    await nextTick()
    finish()
    events.length = 0
    for (const header of [false, true]) {
        if (header) state.onHeaderTouchStart()
        state.onTouchStart(touch(150))
        state.onTouchMove(touch(720))
        state.onTouchEnd(touch(720))
        finish()
        assert.equal(state.current.value, header ? 0 : .8)
    }
    assert.deepEqual(events, [['update:anchor', 0], ['change', 0]])
})

test('浮动面板响应宽度和高度变化时保留当前比例，不重新报换档', async t => {
    const { panel, info, finish } = sheetWindow(t, 820)
    const { state: { ctx, resolvedPanelStyle }, events } = await panel({
        anchor: .58, anchors: [0, .3, .58, .86]
    })
    await nextTick()
    finish()
    const { value: first } = resolvedPanelStyle
    assert.equal(first.left, '160px')
    assert.equal(first.zIndex, 998)
    assert.equal(ctx.form.value.centered, false)
    for (const [width, height, screenWidth, inset] of [
        [390, 844, 820, 0], [820, 720, 820, 160], [1080, 900, 1080, 251], [690, 750, 690, 135]
    ]) {
        Object.assign(info, { windowWidth: width, windowHeight: height, screenWidth })
        ctx.layout.syncToWindow(true)
        ctx.motion.realign()
        await nextTick()
        assert.equal(resolvedPanelStyle.value.left, inset + 'px')
        assert.equal(resolvedPanelStyle.value.right, inset + 'px')
        assert.equal(ctx.panelH.value - ctx.sheetY, Math.round((height - 32) * .58))
    }
    assert.deepEqual(events, [['change', .58]])
})

test('浮动面板初始化时外部改档或卸载，旧的头部量测不再驱动入场', async t => {
    const { panel, finish, frames } = sheetWindow(t)
    const queries = mockSheetQueries(t)
    const { state, props, events, unmount } = await panel({})
    await nextTick()
    const old = queries.at(-1)
    props.anchor = .8
    await nextTick()
    await nextTick()
    old.complete([{ height: 81 }])
    queries.at(-1).complete([{ height: 44 }])
    finish()
    assert.equal(state.ctx.sheetY, 0)
    assert.equal(state.ctx.closedH, 44)
    assert.deepEqual(events, [['change', .8]])
    props.anchor = 0
    await nextTick()
    unmount()
    old.complete([{ height: 120 }])
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [['change', .8]])
})

test('浮动面板等高档位切换单位时同步落位原值，回写或重复设置不会多报', async t => {
    const { panel, finish } = sheetWindow(t)
    // 可用高度 812，406px 和 50% 对应同一个实际位置。
    const { state, props, events } = await panel({ peekHeight: 0, anchor: 406, anchors: [406, 600] })
    await nextTick()
    finish()
    assert.deepEqual(events, [['change', 406]])
    events.length = 0
    props.anchors = [.5, 600]
    await nextTick()
    assert.equal(state.current.value, .5)
    assert.equal(state.ctx.panelH.value - state.ctx.sheetY, 406)
    assert.deepEqual(events, [['update:anchor', .5], ['change', .5]])
    props.anchor = .5
    props.anchors = [.5, 600]
    await nextTick()
    finish()
    assert.equal(events.length, 2)
    props.anchors = [406, 600]
    await nextTick()
    assert.deepEqual(events.slice(2), [['update:anchor', 406], ['change', 406]])
})

test('只替换档位时，入场和退场从当前可见高度继续，不能跳出屏幕或提前结束', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    for (const closing of [false, true]) {
        const { state, props, events, unmount } = await panel({ anchors: [300, 600], anchor: 300, peekHeight: 80 })
        await nextTick()
        if (closing) {
            finish()
            props.anchor = 0
            await nextTick()
        }
        frame(closing ? 45 : 118)
        const { ctx } = state
        const before = ctx.panelH.value - ctx.sheetY
        assert.ok(before > 80 && before < 260)
        events.length = 0
        props.anchors = [120, 260]
        await nextTick()
        assert.ok(Math.abs(ctx.panelH.value - ctx.sheetY - before) < 0.001)
        assert.equal(events.some(e => e[0] === 'change'), false)
        finish()
        assert.equal(ctx.panelH.value - ctx.sheetY, closing ? 80 : 260)
        assert.deepEqual(events.filter(e => e[0] === 'change'), [['change', closing ? 0 : 260]])
        unmount()
    }
})

test('露头高度过渡时按下不会瞬移，横划放过动画，纵拖从当前帧接手', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    const { state, props, events } = await panel({ peekHeight: 80, anchors: [240, 480] })
    const { ctx } = state
    await nextTick()
    finish()
    for (const horizontal of [true, false]) {
        props.peekHeight = horizontal ? 190 : 310
        await nextTick()
        frame(60)
        const y = ctx.sheetY
        state.onHeaderTouchStart()
        state.onTouchStart(touch(300))
        assert.equal(ctx.sheetY, y)
        const move = touch(horizontal ? 299 : 280)
        if (horizontal) move.changedTouches[0].screenX = 180
        state.onTouchMove(move)
        assert.equal(ctx.sheetY, horizontal ? y : y - 20)
        state.onTouchCancel()
        finish()
        assert.equal(ctx.panelH.value - ctx.sheetY, props.peekHeight)
        assert.deepEqual(events, [])
    }
})

test('忽略零值或非有限尺寸的窗口通知，下一次有效变化仍生效', async t => {
    const { create, ff, finish } = sheetWindow(t, 820)
    const { state: { ctx } } = await create({ visible: true, mode: 'card', height: 380 })
    await nextTick()
    finish()
    const original = ctx.win.value
    const resize = async (width, height) => {
        ff.eventSize = { width, height }
        ff.events.value++
        await nextTick()
        t.mock.timers.tick(180)
        await nextTick()
    }
    for (const [w, h] of [[0, 0], [390, NaN], [Infinity, 760], [390, -1]]) {
        await resize(w, h)
        assert.equal(ctx.win.value, original)
        assert.ok(Number.isFinite(ctx.panelTop.value))
    }
    await resize(390, 740)
    assert.equal(ctx.win.value.width, 390)
    assert.equal(ctx.win.value.height, 740)
    assert.equal(ctx.panelH.value, 380)
})

test('拖动或退场时同轮改档和指定目标，按原可见高度接续，不能先报中间档或收起', async t => {
    const { panel, frame, finish } = sheetWindow(t)
    for (const closing of [false, true]) {
        const { state, props, events, unmount } = await panel({ anchors: [300, 600], anchor: 300, peekHeight: 80 })
        const { ctx } = state
        await nextTick()
        finish()
        if (closing) {
            props.anchor = 0
            await nextTick()
            frame(45)
        } else {
            state.onHeaderTouchStart()
            state.onTouchStart(touch(300))
            frame()
            state.onTouchMove(touch(280))
        }
        const height = ctx.panelH.value - ctx.sheetY
        events.length = 0
        props.anchors = [120, 260]
        props.anchor = 120
        await nextTick()
        assert.ok(Math.abs(ctx.panelH.value - ctx.sheetY - Math.min(260, height)) < 0.001)
        assert.equal(ctx.dragTouchId, null)
        assert.deepEqual(events, [])
        state.onTouchEnd(touch(740))
        finish()
        assert.equal(ctx.panelH.value - ctx.sheetY, 120)
        assert.deepEqual(events, [['change', 120]])
        unmount()
    }
})

test('Sheet 删档时同时关闭只同步 0，退场中改档重开不会多报一次关闭', async t => {
    const { create, frame, finish } = sheetWindow(t)
    const { state, props, events } = await create({ visible: true, anchors: [300, 600] })
    await nextTick()
    finish()
    events.length = 0
    props.visible = false
    props.anchors = [240, 480]
    await nextTick()
    assert.deepEqual(events, [['update:anchor', 0], ['update:visible', false]])
    frame(45)
    events.length = 0
    props.visible = true
    props.anchors = [120, 180]
    await nextTick()
    finish()
    assert.equal(state.ctx.panelH.value - state.ctx.sheetY, 120)
    assert.deepEqual(events, [['update:anchor', 120], ['open']])
})

test('自定义标题在动画中改变只补量一次，移除后恢复内置头部高度', async t => {
    const { ctx, queries, content, slots } = await measureSheet(t)
    ctx.form.value = { peek: true }
    slots.title = noop
    ctx.motion.animating = () => true
    content.afterUpdate()
    assert.equal(queries.length, 0)
    assert.equal(ctx.fitPending, true)
    ctx.motion.animating = () => false
    content.fitLayout()
    queries[0].complete([{ height: 120 }])
    assert.equal(ctx.headH, 154)
    delete slots.title
    content.afterUpdate()
    assert.equal(queries.length, 2)
    queries[1].complete([{ height: 60 }])
    assert.equal(ctx.headH, 94)
    content.afterUpdate()
    assert.equal(queries.length, 2)
})

test('浮动面板同轮替换档位和外部目标时只通知最终位置，不依赖属性写入顺序', async t => {
    const { panel, finish } = sheetWindow(t)
    for (const modelFirst of [false, true]) {
        const { state, props, events } = await panel({ peekHeight: 0, anchor: 200, anchors: [200, 400] })
        await nextTick()
        finish()
        events.length = 0
        if (modelFirst) props.anchor = 600
        props.anchors = [300, 600]
        if (!modelFirst) props.anchor = 600
        await nextTick()
        finish()
        assert.equal(state.current.value, 600)
        assert.equal(state.ctx.panelH.value - state.ctx.sheetY, 600)
        assert.deepEqual(events, [['change', 600]])
        events.length = 0
        props.anchors = [320, 650]
        props.anchor = 0
        await nextTick()
        finish()
        assert.equal(state.current.value, 0)
        assert.deepEqual(events, [['change', 0]])
    }
})

// Motion 轨道回归。保留真实的轨道、共享时钟与组件生命周期，只替换帧到达时间。
test('Sheet 与浮动面板共用 Motion 帧，单独反向和卸载只撤销自己的播放', async t => {
    const { create, panel, frame, frames, finish } = sheetWindow(t)
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
    const subscriptions = t.mock.method(clock, 'subscribe')
    const drawer = await create({ height: 400, visible: true })
    const floating = await panel({ peekHeight: 80, anchors: [300, 600] })
    await nextTick()
    const a = drawer.state.ctx, b = floating.state.ctx
    assert.equal(subscriptions.mock.callCount(), 2)
    assert.equal(frames.size, 1)
    frame(90)
    assert.ok(a.sheetY > 0 && a.sheetY < 400)
    assert.ok(b.sheetY > 520 && b.sheetY < 600)
    const first = b.sheetY
    a.motion.close()
    assert.equal(frames.size, 1)
    frame(60)
    assert.ok(b.sheetY < first)
    const last = a.sheetY
    drawer.unmount()
    assert.equal(frames.size, 1)
    finish()
    assert.equal(a.sheetY, last)
    assert.equal(a.motion.animating(), false)
    assert.deepEqual(drawer.events, [['update:visible', false]])
    assert.equal(b.sheetY, 520)
    assert.deepEqual(floating.events, [])
    floating.state.expand()
    frame(50)
    floating.unmount()
    assert.equal(frames.size, 0)
    frame(900)
    assert.deepEqual(floating.events, [['update:anchor', 300]])
})

test('面板按实际时间采样入场、换档和关闭，高刷新率或帧间隔变化时遮罩仍跟随同一位置', async t => {
    const { panel, frame, frames } = sheetWindow(t)
    const { state, events } = await panel({ overlay: true, peekHeight: 0, anchors: [200, 600] })
    await nextTick()
    const { ctx } = state
    const masks = []
    ctx.maskEl.value = { setProgress: p => masks.push(p) }
    await nextTick()
    function check(y) {
        assert.ok(Math.abs(ctx.sheetY - y) < 1e-8)
        assert.ok(Math.abs(masks.at(-1) - (600 - y) / 600) < 1e-8)
    }
    state.expand()
    frame(8)
    check(400 + 200 * (1 - 8 / 360) ** 3 * (1 + 3 * 8 / 360))
    frame(172)
    check(462.5)
    frame(180)
    check(400)
    state.snapTo(600)
    frame(150)
    check(125)
    assert.deepEqual(events.at(-1), ['update:anchor', 600])
    frame(150)
    check(0)
    state.collapse()
    frame(110)
    check(450)
    frame(110)
    check(600)
    assert.equal(frames.size, 0)
    assert.deepEqual(events.filter(([e]) => e === 'change'), [['change', 200], ['change', 600], ['change', 0]])
})

test('松手回弹由 Motion 接管，手指重新抓取后停止采样，取消后只停在有效目标', async t => {
    const { panel, frame, finish, frames } = sheetWindow(t)
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
    const subscriptions = t.mock.method(clock, 'subscribe')
    const { state, events } = await panel({ peekHeight: 0, anchor: 600, anchors: [200, 600] })
    const { ctx } = state
    await nextTick()
    finish()
    events.length = 0
    subscriptions.mock.resetCalls()
    const start = y => {
        state.onHeaderTouchStart()
        state.onTouchStart(touch(y))
    }
    start(100)
    frame()
    state.onTouchMove(touch(260))
    frame(120)
    assert.equal(ctx.sheetY, 160)
    assert.equal(frames.size, 0)
    state.onTouchEnd(touch(260))
    assert.equal(subscriptions.mock.callCount(), 1)
    frame(16)
    assert.ok(Math.abs(ctx.sheetY - 145.2544) < 1e-8)
    start(260)
    frame(8)
    const base = ctx.sheetY
    state.onTouchMove(touch(280))
    assert.equal(ctx.sheetY, base + 20)
    assert.equal(frames.size, 0)
    frame(180)
    assert.equal(ctx.sheetY, base + 20)
    state.onTouchCancel()
    assert.equal(frames.size, 1)
    finish()
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(events, [])
})

test('微信没有帧 API 时仍由 Motion 统一调度，松手后的长间隔不会留下悬空面板', async t => {
    const { panel, frame, finish } = sheetWindow(t, 390, weixin)
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts', weixin))
    const subscriptions = t.mock.method(clock, 'subscribe')
    const intervals = t.mock.method(globalThis, 'setInterval')
    const { state, events } = await panel({ peekHeight: 80, anchors: [300, 600], anchor: 300 })
    const { ctx } = state
    await nextTick()
    frame(160)
    assert.ok(ctx.sheetY > 300 && ctx.sheetY < 520)
    finish()
    assert.equal(ctx.sheetY, 300)
    state.onHeaderTouchStart()
    state.onTouchStart(touch(500))
    frame(16)
    state.onTouchMove(touch(300))
    state.onTouchEnd(touch(300))
    assert.equal(ctx.phase, 'settle')
    assert.equal(subscriptions.mock.callCount(), 2)
    frame(1300)
    assert.equal(ctx.phase, 'open')
    assert.equal(ctx.motion.animating(), false)
    assert.equal(ctx.sheetY, 0)
    assert.equal(intervals.mock.callCount(), 0)
    assert.deepEqual(events, [['change', 300], ['update:anchor', 600], ['change', 600]])
    frame(1300)
    assert.equal(events.length, 3)
})
