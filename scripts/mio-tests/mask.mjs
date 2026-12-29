// 对真实的遮罩入口、动画和多实例管理器执行交互，仅替换原生绘制与页面几何。
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, getCurrentInstance, h, nextTick, proxyRefs, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { MIO_MASK_ALPHA } = await import(mioSource('utils/mio/tokens.ts'))
const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const { transitionDurations } = await import(mioSource('components/mio-motion-transition/presets.ts'))

// 只替换帧时钟，直接运行 Mask 的 Motion 数值轨道。
function maskClock(t) {
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return time
}

let alpha = null
let tap
let mounts = 0
let stripWrites = 0
let nativeAvailable = true
let registerStrip

// 仅在当前测试内，将遮罩管理器的 UTS 插件导入映射到下方替身。
function attachBridge(t) {
    const bridge = registerHooks({
        resolve(id, context, next) {
            if (id === '@/uni_modules/mio-native-mask' && context.parentURL?.includes('/components/mio-mask/')) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        }
    })
    t.after(() => {
        bridge.deregister()
        registerStrip = undefined
        nativeAvailable = true
    })
}

// 宿主提供顶栏和底栏。
export function hasNativeMask() {
    return nativeAvailable
}

// 保存原生点击入口。
export function onMaskTap(callback) {
    tap = callback
}

// 捕获两段原生遮罩的合成暗度。
export function setMaskRegionAlphas(top, bar) {
    stripWrites++
    alpha = [top, bar]
}

// 只有拿到 UIKit 视图的节点才接受合帧，其余用例仍走独立的样式和条带写入。
export function setMaskFrame(element, opacity, top, bar) {
    if (!element?.nativeFrame) return false
    alpha = [top, bar]
    element.nativeFrame(opacity, top, bar)
    return true
}

// 模拟原生条带同步就绪。
export function showMaskRegionsChecked(id, contentTop, windowStrips, top, bar, ready) {
    mounts++
    if (registerStrip) return registerStrip(ready)
    setMaskRegionAlphas(top, bar)
    ready(true)
}

// 标记原生条带已移除。
export function hideMask() {
    alpha = null
}

// 以固定的顶栏、底栏验证遮罩生命周期。
const mocks = {
    onPageHide() {},
    onPageShow() {},
    useFormFactor: () => ({ width: ref(390), height: ref(844) }),
    createPlatform: ctx => ({
        carrierStyle: ref({}),
        write(p) { ctx.rootEl.value?.style.setProperty('opacity', String(p)) },
        syncBottom() {},
        isCovered: () => false,
        pageId: () => 'active',
        buildStrips: () => ({
            contentTop: 88, window: ctx.props.coverTabBar ? [{ top: 764, bottom: 844 }] : [], inset: 0
        })
    })
}

test('iOS 实际模板只淡化内层，零进度和极低暗度时外层始终接收点击', async t => {
    attachBridge(t)
    const Mask = await view('mio-mask/mio-mask', mocks)
    const mask = ref(null)
    let clicks = 0
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Mask, { ref: mask, onClick() { clicks++ } })
    }))
    for (const progress of [0, .005, .02, 1, 0]) {
        mask.value.setProgress(progress, true)
        await nextTick()
        const hit = find('mio-mask')
        const paint = find('mio-mask-paint')
        assert.equal(paint.parent, hit)
        assert.equal(hit.flatten, false)
        assert.equal(paint.flatten, false)
        assert.equal(hit.style.opacity, undefined)
        assert.equal(Number(paint.style.opacity), progress)
        hit.onClick({ stopPropagation() {} })
    }
    assert.equal(clicks, 5)
    mask.value.setProgress(0)
    await nextTick()
    assert.equal(find('mio-mask'), null)
    assert.equal(alpha, null)
})

test('Web 点击不盖底栏的顶层以外时交给下层，小程序无节点引用也能跟手', async t => {
    attachBridge(t)
    nativeAvailable = false
    const owner = {}
    const host = { ...mocks, getCurrentInstance: () => ({ parent: owner }) }
    delete host.createPlatform
    const web = new Set(['WEB'])
    const base = await mount(t, 'mask', { visible: true }, host, {}, web)
    const overlay = await mount(t, 'mask', { coverTabBar: false }, host, {}, web)
    overlay.state.setProgress(.5)
    overlay.state.rootEl.value = {
        style: { setProperty() {} }, getBoundingClientRect: () => ({ bottom: 724 })
    }
    await nextTick()
    base.state.onClick({ clientY: 723 })
    base.state.onClick({ clientY: 724 })
    base.state.onClick({ clientY: 780 })
    assert.deepEqual([base.events.length, overlay.events.length], [2, 1])
    overlay.props.coverTabBar = true
    await nextTick()
    base.state.onClick({ clientY: 780 })
    assert.equal(overlay.events.length, 2)
    const mp = await mount(t, 'mask', {}, host, {}, new Set(['MP-WEIXIN']))
    for (const p of [.05, .75, 2, -1]) {
        mp.state.setProgress(p, true)
        assert.equal(mp.state.carrierStyle.value.opacity, Math.max(0, Math.min(1, p)))
    }
    assert.equal(alpha, null)
})

test('同一轮从透明切回半暗并开始退场，起点沿用当前外部进度', async t => {
    attachBridge(t)
    const { advance } = maskClock(t)
    const { state, props } = await mount(t, 'mask', { visible: true, transparent: true }, mocks)
    let opacity
    state.rootEl.value = { nativeFrame(value) { opacity = value } }
    await nextTick()
    state.setProgress(.4)
    props.visible = props.transparent = false
    await nextTick()
    assert.equal(opacity, .4)
    assert.equal(alpha[0], 1 - (1 - .4 * MIO_MASK_ALPHA))
    advance(100)
    assert.equal(opacity, .2)
})

test('共用帧请求，静止、重复跟手、转透明和卸载都不留下额外绘制', async t => {
    attachBridge(t)
    const frames = new Map()
    const { requestAnimationFrame, cancelAnimationFrame } = globalThis
    let id = 0, now = 0, writes = 0
    t.mock.method(clock, 'now', () => now)
    globalThis.requestAnimationFrame = fn => { frames.set(++id, fn); return id }
    globalThis.cancelAnimationFrame = key => frames.delete(key)
    t.after(() => {
        if (requestAnimationFrame) globalThis.requestAnimationFrame = requestAnimationFrame
        else delete globalThis.requestAnimationFrame
        if (cancelAnimationFrame) globalThis.cancelAnimationFrame = cancelAnimationFrame
        else delete globalThis.cancelAnimationFrame
    })
    const masks = []
    for (let i = 0; i < 6; i++) masks.push(await mount(t, 'mask', {}, mocks))
    assert.equal(frames.size, 0)
    for (const { props, state } of masks) {
        state.rootEl.value = { nativeFrame() { writes++ } }
        props.visible = true
    }
    await nextTick()
    for (now = 20; now <= 200; now += 20) {
        assert.equal(frames.size, 1)
        const [fn] = frames.values()
        frames.clear()
        fn(now)
    }
    assert.equal(frames.size, 0)
    const before = writes
    for (const { state } of masks) state.setProgress(1)
    assert.equal(writes, before)
    for (const { props } of masks) props.visible = false
    await nextTick()
    assert.equal(frames.size, 1)
    for (const { props } of masks) props.transparent = true
    await nextTick()
    assert.equal(frames.size, 0)
    for (const { state, unmount } of masks) {
        state.setProgress(0, true)
        const initial = writes
        for (let i = 0; i <= 100; i++) state.setProgress(i / 100, true)
        assert.equal(writes, initial)
        unmount()
    }
    assert.equal(frames.size, 0)
    assert.equal(alpha, null)
})

test('帧请求不可用时直接到达目标，不留下看不见的点击拦截层', async t => {
    attachBridge(t)
    t.mock.method(clock, 'subscribe', () => { throw Error('no frame') })
    const { props, state } = await mount(t, 'mask', {}, mocks)
    props.visible = true
    await nextTick()
    assert.equal(state.ctx.progress, 1)
    props.visible = false
    await nextTick()
    assert.equal(state.shown.value, false)
    assert.equal(alpha, null)
})

test('keep-on、外部零进度和入场首帧分别释放各自的拦截，撤销时不打断渐变', async t => {
    attachBridge(t)
    const { frames, advance } = maskClock(t)
    const { state, props, events } = await mount(t, 'mask', { keepOn: true }, mocks)
    assert.equal(state.ctx.progress, 0)
    state.onClick()
    tap(true)
    assert.equal(events.length, 2)
    state.setProgress(0, true)
    props.keepOn = false
    await nextTick()
    assert.equal(state.shown.value, true)
    state.setProgress(0)
    assert.equal(state.shown.value, false)
    props.keepOn = true
    await nextTick()
    assert.equal(state.shown.value, true)
    state.setProgress(0)
    assert.equal(state.shown.value, true)
    props.visible = true
    props.keepOn = false
    await nextTick()
    assert.equal(state.shown.value, true)
    assert.equal(frames.size, 1)
    advance(200)
    props.visible = false
    props.keepOn = true
    await nextTick()
    advance(200)
    assert.equal(frames.size, 0)
    assert.equal(state.ctx.progress, 0)
    assert.equal(state.shown.value, true)
    props.keepOn = false
    await nextTick()
    assert.equal(alpha, null)
    assert.equal(state.shown.value, false)
})

test('iOS 页内节点就绪时只发合帧，原生栏不能抢先单独压暗', async t => {
    attachBridge(t)
    const { state } = await mount(t, 'mask', {}, mocks)
    state.setProgress(.5)
    const before = stripWrites
    const frames = []
    state.rootEl.value = { nativeFrame(...args) { frames.push(args) } }
    await nextTick()
    assert.equal(stripWrites, before)
    const opacity = 1 - (1 - .5 * MIO_MASK_ALPHA)
    assert.deepEqual(frames, [[.5, opacity, opacity]])
})

test('原生挂载失败只重试三次，卸载和重开后不接受旧回执，旧基座异常回退页内绘制', async t => {
    attachBridge(t)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const ready = []
    registerStrip = callback => ready.push(callback)
    const mask = await mount(t, 'mask', { duration: 0 }, mocks)
    mask.state.setProgress(1)
    const previous = ready.pop()
    mask.state.setProgress(0)
    mask.state.setProgress(1)
    previous(false)
    t.mock.timers.tick(1000)
    assert.equal(ready.length, 1)
    for (const delay of [64, 128, 240]) {
        ready.pop()(false)
        t.mock.timers.tick(delay)
        assert.equal(ready.length, 1)
    }
    ready.pop()(false)
    t.mock.timers.tick(2000)
    assert.equal(ready.length, 0)
    mask.state.setProgress(0)
    mask.state.setProgress(1)
    mask.unmount()
    ready.pop()(false)
    t.mock.timers.tick(1000)
    assert.equal(ready.length, 0)
    registerStrip = () => { throw Error('missing native method') }
    const fallback = await mount(t, 'mask', {}, mocks)
    fallback.state.setProgress(.25)
    let opacity
    fallback.state.rootEl.value = { style: { setProperty(_, value) { opacity = value } } }
    await nextTick()
    assert.equal(opacity, '0.25')
    fallback.state.onClick()
    assert.deepEqual(fallback.events, [['click']])
    fallback.unmount()
    assert.equal(alpha, null)
})

test('iOS 切到后台保留条带，弹窗页覆盖后摘除，回来时恢复原进度和底部避让', async t => {
    attachBridge(t)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { uni, getCurrentPages } = globalThis
    const dialogs = []
    const page = {
        __nativePageId: 5, pageBody: { top: 84, bottom: 844 },
        safeAreaInsets: { bottom: 91 }, getDialogPages: () => dialogs
    }
    globalThis.getCurrentPages = () => [{ $page: page }]
    globalThis.uni = { ...uni, getWindowInfo: () => ({ screenHeight: 844, safeAreaInsets: { bottom: 34 } }) }
    t.after(() => {
        globalThis.uni = uni
        if (getCurrentPages) globalThis.getCurrentPages = getCurrentPages
        else delete globalThis.getCurrentPages
    })
    let show, hide
    const { state, events, unmount } = await mount(t, 'mask', {}, {
        getCurrentInstance: () => ({ proxy: { $page: page } }),
        useFormFactor: mocks.useFormFactor,
        onPageShow(fn) { show = fn }, onPageHide(fn) { hide = fn }
    })
    state.setProgress(.5)
    state.rootEl.value = { nativeFrame() {} }
    await nextTick()
    const initial = alpha
    assert.ok(initial[0] > 0 && initial[1] === initial[0])
    assert.equal(state.carrierStyle.value.bottom, '91px')
    hide()
    t.mock.timers.tick(1)
    tap(true)
    assert.deepEqual(events, [])
    assert.deepEqual(alpha, initial)
    show()
    hide()
    dialogs.push({ __nativePageId: '6' })
    t.mock.timers.tick(1)
    assert.equal(alpha, null)
    dialogs.pop()
    page.safeAreaInsets.bottom = 98
    show()
    assert.deepEqual(alpha, initial)
    assert.equal(state.carrierStyle.value.bottom, '98px')
    tap(true)
    assert.deepEqual(events, [['click']])
    // 弹窗页先挂载、页面栈晚一帧更新。隐藏的旧页仍持有条带，不能阻止新页接管。
    const dialog = { ...page, __nativePageId: 7 }
    hide()
    const overlay = await mount(t, 'mask', { visible: true }, {
        getCurrentInstance: () => ({ proxy: { $page: dialog } }),
        useFormFactor: mocks.useFormFactor, onPageShow() {}, onPageHide() {}
    })
    overlay.state.rootEl.value = { nativeFrame() {}, style: { setProperty() {} } }
    await nextTick()
    t.mock.timers.tick(1)
    assert.deepEqual(alpha, initial)
    dialogs.push(dialog)
    t.mock.timers.tick(64)
    tap(true)
    assert.deepEqual(overlay.events, [['click']])
    assert.deepEqual(events, [['click']])
    assert.ok(alpha[0] > initial[0])
    dialogs.pop()
    overlay.unmount()
    show()
    assert.deepEqual(alpha, initial)
    hide()
    unmount()
    t.mock.timers.tick(1000)
    assert.equal(alpha, null)
})

test('安卓全屏宿主内的遮罩使用绝对定位，独立遮罩仍固定在页面上', async t => {
    attachBridge(t)
    const android = new Set(['APP', 'APP-ANDROID'])
    const { state, props } = await mount(t, 'mask', {}, mocks, {}, android)
    const position = () => state.rootCls.value.filter(name => name === 'mio-mask-fixed' || name === 'mio-mask-contained')
    assert.deepEqual(position(), ['mio-mask-fixed'])
    props.contained = true
    await nextTick()
    assert.deepEqual(position(), ['mio-mask-contained'])
    const source = preprocess(mioSource('components/mio-mask/mio-mask.uvue'), android)
    assert.match(source, /\.mio-mask-contained\s*\{\s*position:\s*absolute;/)
    assert.match(source, /\.mio-mask-fixed\s*\{\s*position:\s*fixed;/)
    assert.doesNotMatch(source, /\.mio-mask\s*\{[^}]*position:\s*fixed/)
})

test('弹窗遮罩从当前暗度反向淡出，普通遮罩仍匀速', async t => {
    attachBridge(t)
    const { advance, frames } = maskClock(t)
    for (const easing of [undefined, 'ease-out']) {
        const { state, props, unmount } = await mount(t, 'mask', { duration: 320, easing }, mocks)
        props.visible = true
        await nextTick()
        assert.equal(state.shown.value, true)
        assert.equal(state.ctx.progress, 0)
        assert.equal(frames.size, 1)
        advance(160)
        const halfway = state.ctx.progress
        assert.equal(halfway, easing ? 0.875 : 0.5)
        props.visible = false
        props.duration = 256
        await nextTick()
        assert.equal(state.ctx.progress, halfway)
        advance(128)
        assert.equal(state.ctx.progress, halfway * (1 - halfway))
        advance(128)
        assert.equal(state.shown.value, false)
        assert.equal(frames.size, 0)
        unmount()
    }
})

test('B 后打开 A 时，页内与原生顶栏都交给 A，底栏只交给实际覆盖它的 B', async t => {
    attachBridge(t)
    const owner = {}
    const host = { ...mocks, getCurrentInstance: () => ({ parent: owner }) }
    const a = await mount(t, 'mask', { duration: 0, coverTabBar: false }, host)
    const b = await mount(t, 'mask', { duration: 0 }, host)
    b.state.setProgress(1)
    a.state.setProgress(0, true)
    b.state.onClick()
    tap(false)
    tap(true)
    assert.deepEqual([a.events.length, b.events.length], [2, 1])
    b.props.transparent = true
    await nextTick()
    b.state.onClick()
    assert.equal(a.events.length, 3)
    a.state.setProgress(0)
    b.state.onClick()
    assert.equal(b.events.length, 2)
    a.state.onClick()
    assert.equal(a.events.length, 3)
    const other = await mount(t, 'mask', { visible: true, contained: true }, mocks)
    b.state.onClick()
    assert.deepEqual([b.events.length, other.events.length], [3, 0])
})

test('已关闭及仍显示的遮罩卸载后，缓存的进度方法不能复活透明条带', async t => {
    attachBridge(t)
    for (const visible of [false, true]) {
        const { state, events, unmount } = await mount(t, 'mask', { visible }, mocks)
        const drive = state.setProgress
        unmount()
        const before = mounts
        drive(.4)
        drive(0, true)
        assert.equal(mounts, before)
        assert.equal(alpha, null)
        tap(false)
        state.onClick()
        assert.deepEqual(events, [])
    }
})

test('Motion 退场时重开、转透明、外部接管、离页和卸载都释放旧时钟', async t => {
    attachBridge(t)
    const { frames, advance } = maskClock(t)
    const lifecycle = {}
    const { state, props, unmount } = await mount(t, 'mask', { visible: true }, {
        ...mocks, onPageHide(fn) { lifecycle.hide = fn }, onPageShow(fn) { lifecycle.show = fn }
    })
    let writes = 0
    state.rootEl.value = { nativeFrame() { writes++ } }
    await nextTick()
    assert.equal(frames.size, 0)
    props.visible = false
    await nextTick()
    advance(50)
    assert.equal(state.ctx.progress, .75)
    props.visible = true
    await nextTick()
    advance(100)
    assert.equal(state.ctx.progress, .875)
    props.transparent = true
    await nextTick()
    assert.equal(frames.size, 0)
    const before = writes
    advance(400)
    assert.equal(writes, before)
    assert.equal(state.shown.value, true)
    assert.deepEqual(alpha, [0, 0])
    props.transparent = false
    await nextTick()
    assert.equal(state.ctx.progress, 1)
    props.visible = false
    await nextTick()
    advance(20)
    state.setProgress(Number.NaN)
    assert.equal(frames.size, 1)
    state.setProgress(.4)
    assert.equal(frames.size, 0)
    advance(500)
    assert.equal(state.ctx.progress, .4)
    props.visible = true
    await nextTick()
    advance(10)
    lifecycle.hide()
    assert.equal(frames.size, 0)
    assert.equal(state.ctx.progress, 1)
    lifecycle.show()
    props.visible = false
    await nextTick()
    assert.equal(frames.size, 1)
    unmount()
    assert.equal(frames.size, 0)
    advance(500)
    assert.equal(alpha, null)
})

test('Mask 配置按实例、局部、平台、应用逐层撤销，必要动效只结束自身的显隐', async t => {
    attachBridge(t)
    const { advance, frames } = maskClock(t)
    const reduced = ref(false)
    const Mask = await loadComponent(mioSource('components/mio-mask/mio-mask.uvue'), {
        ...mocks, useReducedMotion: () => reduced
    })
    const app = ref({ motion: 'essential', mask: { platform: { 'app-ios': { motion: 'full' } } } })
    const local = ref({ motion: 'essential' })
    const item = configNode(Mask, { motion: 'full' })
    const sibling = configNode(Mask)
    mountConfigTree(t, () => [h(Provider, { config: local.value }, item.render), sibling.render()], app)
    item.props.visible = sibling.props.visible = true
    await nextTick()
    advance(100)
    assert.equal(item.state.ctx.progress, .5)
    assert.equal(sibling.state.ctx.progress, .5)
    delete item.props.motion
    await nextTick()
    assert.equal(item.state.ctx.progress, 1)
    assert.equal(sibling.state.ctx.progress, .5)
    local.value = undefined
    item.props.visible = false
    await nextTick()
    advance(100)
    assert.equal(item.state.ctx.progress, .5)
    app.value = { motion: 'essential' }
    await nextTick()
    assert.equal(item.state.shown.value, false)
    assert.equal(frames.size, 0)
    item.props.visible = true
    await nextTick()
    assert.equal(item.state.ctx.progress, 1)
    item.state.setProgress(.35)
    app.value = undefined
    await nextTick()
    reduced.value = true
    await nextTick()
    assert.equal(item.state.ctx.progress, .35)
    reduced.value = false
    item.props.visible = false
    await nextTick()
    advance(100)
    assert.equal(item.state.ctx.progress, .175)
    reduced.value = true
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(item.state.shown.value, false)
    item.state.setProgress(0, true)
    assert.equal(item.state.shown.value, true)
    item.state.setProgress(0)
    assert.equal(item.state.shown.value, false)
})

test('真实 Modal 面板与 Mask 反向重开，单独减少遮罩动效也须拦截到面板离场', async t => {
    attachBridge(t)
    const time = maskClock(t)
    const config = ref(undefined)
    const visible = ref(true)
    let closed = 0
    const { find, advance, frames } = await mountMotionView(t, async transition => {
        const Mask = await view('mio-mask/mio-mask', mocks)
        const Modal = await view('mio-modal/mio-modal', {
            uni: { getWindowInfo: () => ({ screenHeight: 844 }) },
            WIDE_MIN: 600, useFormFactor: () => ({ width: ref(390), height: ref(844), events: ref(0) }),
            useBackManager() {}, useMioTheme: () => ({ isDark: false })
        }, { 'mio-motion-transition': transition, 'mio-mask': Mask })
        return {
            render: () => h(Provider, { config: config.value }, () => h(Modal, {
                visible: visible.value, onClosed() { closed++ }
            }))
        }
    })
    const { enter, leave } = transitionDurations.modal
    const tick = async ms => { time.advance(ms); await advance(ms) }
    await flush()
    await tick(enter / 2)
    assert.equal(Number(find('mio-mask-paint').style.opacity), .875)
    visible.value = false
    await flush()
    await tick(leave / 2)
    const position = Number(find('mio-mask-paint').style.opacity)
    assert.ok(position > 0 && position < .875)
    visible.value = true
    await flush()
    assert.equal(Number(find('mio-mask-paint').style.opacity), position)
    await tick(enter)
    assert.equal(closed, 0)
    config.value = { mask: { motion: 'essential' } }
    visible.value = false
    await flush()
    assert.equal(time.frames.size, 0)
    await tick(leave - 1)
    assert.ok(find('mio-modal-layer'))
    assert.ok(find('mio-mask'))
    assert.ok(alpha)
    await tick(1)
    assert.equal(closed, 1)
    assert.equal(alpha, null)
    assert.equal(find('mio-mask'), null)
    assert.equal(frames.size, 0)
})

test('透明遮罩拦截点击，动态切换与多实例叠加保持原生栏暗度和点击顺序', async t => {
    attachBridge(t)
    const a = await mount(t, 'mask', { duration: 0 }, mocks)
    const b = await mount(t, 'mask', { transparent: true, duration: 0 }, mocks)
    assert.equal(a.state.shown.value, false)
    assert.equal(b.state.shown.value, false)

    b.props.visible = true
    await nextTick()
    assert.equal(b.state.shown.value, true)
    assert.ok(b.state.rootCls.value.includes('mio-mask-transparent'))
    assert.deepEqual(alpha, [0, 0])
    tap(false)
    tap(true)
    b.state.onClick()
    assert.deepEqual(b.events, [['click'], ['click'], ['click']])

    let opacity
    b.state.rootEl.value = { style: { setProperty(_, value) { opacity = value } } }
    await nextTick()
    b.state.setProgress(0.001)
    assert.equal(opacity, '1')
    assert.deepEqual(alpha, [0, 0])
    b.state.setProgress(0, true)
    assert.equal(b.state.shown.value, true)
    assert.deepEqual(alpha, [0, 0])
    b.state.setProgress(0)
    assert.equal(b.state.shown.value, false)
    assert.equal(alpha, null)

    a.props.visible = true
    await nextTick()
    assert.deepEqual(alpha, [0, 0])
    a.state.rootEl.value = { style: { setProperty() {} } }
    await nextTick()
    const darkAlpha = alpha[0]
    assert.ok(darkAlpha > 0 && darkAlpha < 1)
    const before = mounts
    b.state.setProgress(1)
    assert.deepEqual(alpha, [darkAlpha, darkAlpha])
    tap(true)
    assert.equal(a.events.length, 0)
    assert.equal(b.events.length, 4)

    b.props.transparent = false
    await nextTick()
    assert.ok(!b.state.rootCls.value.includes('mio-mask-transparent'))
    const combined = 1 - (1 - darkAlpha) ** 2
    assert.deepEqual(alpha, [combined, combined])
    b.props.transparent = true
    b.props.coverTabBar = false
    await nextTick()
    assert.ok(b.state.rootCls.value.includes('mio-mask-uncover-tabbar'))
    assert.ok(b.state.rootCls.value.includes('mio-mask-transparent'))
    assert.deepEqual(alpha, [darkAlpha, darkAlpha])
    assert.equal(mounts, before)
    tap(true)
    tap(false)
    assert.equal(a.events.length, 1)
    assert.equal(b.events.length, 5)

    b.unmount()
    tap(false)
    assert.equal(a.events.length, 2)
    assert.deepEqual(alpha, [darkAlpha, darkAlpha])
    a.props.visible = false
    await nextTick()
    assert.equal(alpha, null)
    tap(false)
    assert.equal(a.events.length, 2)
})

test('iOS 渐变逐帧只提交一次内容和栏位，透明层仍拦截点击并保留下层暗度', async t => {
    attachBridge(t)
    const base = await mount(t, 'mask', { duration: 0 }, mocks)
    const overlay = await mount(t, 'mask', { duration: 0, coverTabBar: false }, mocks)
    const frames = []
    const styles = []
    base.state.setProgress(0.4)
    base.state.rootEl.value = { nativeFrame() {}, style: { setProperty() {} } }
    overlay.state.setProgress(0, true)
    overlay.state.rootEl.value = {
        nativeFrame(...frame) { frames.push(frame) },
        style: { setProperty(name, value) { styles.push([name, value]) } }
    }
    await nextTick()
    const transmission = 1 - 0.4 * MIO_MASK_ALPHA
    const bar = 1 - transmission
    const before = stripWrites
    frames.length = 0
    styles.length = 0
    // 只有顶栏叠加本层。若另外写了样式或单独发给条带，异步到达时仍会露出分界。
    for (const p of [0.04, 0.15, 0.6, 1, 0.8, 0.35, 0.02]) {
        overlay.state.setProgress(p)
        const top = 1 - transmission * (1 - p * MIO_MASK_ALPHA)
        assert.deepEqual(frames.splice(0), [[p, top, bar]])
    }
    overlay.props.transparent = true
    await nextTick()
    assert.deepEqual(frames, [[1, bar, bar]])
    assert.deepEqual(styles, [])
    assert.equal(stripWrites, before)
    tap(false)
    tap(true)
    assert.deepEqual(overlay.events, [['click']])
    assert.deepEqual(base.events, [['click']])
    overlay.unmount()
    assert.deepEqual(alpha, [bar, bar])
    base.unmount()
    assert.equal(alpha, null)
})

// 从真实模板获取遮罩的初始属性，避免测试自己指定 visible 或 transparent 而漏掉首帧闪黑。
async function maskProps(state) {
    const { descriptor } = parse(preprocess(mioSource('components/mio-popover/mio-popover.uvue')))
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })
    let props
    await renderToString(h(() => {
        const tree = render(proxyRefs({ ...state, $slots: {} }), [])
        const layer = tree.children.find(node => node.props?.ref === 'layer')
        const { visible, transparent, duration } = layer.children.find(node => node.type === 'mio-mask').props
        props = { visible, transparent, duration }
        return null
    }))
    return props
}

for (const delay of [0, 48]) {
    test('长按遮罩引用延迟 ' + delay + 'ms 时原生栏和内容区从同一进度起落', async t => {
        attachBridge(t)
        const { requestAnimationFrame, cancelAnimationFrame } = globalThis
        const { getWindowInfo } = uni
        t.after(() => {
            Object.assign(globalThis, { requestAnimationFrame, cancelAnimationFrame })
            uni.getWindowInfo = getWindowInfo
        })
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
        t.mock.method(performance, 'now', () => Date.now())
        globalThis.requestAnimationFrame = callback => setTimeout(callback, 16)
        globalThis.cancelAnimationFrame = clearTimeout
        uni.getWindowInfo = () => ({ screenHeight: 844, windowTop: 88 })
        const controller = usePopover()
        const { state } = await mount(t, 'popover', { controller }, {
            onPageHide() {}, onPageShow() {}, useBackManager() {}, useFormFactor: () => ({ ...mocks.useFormFactor(), events: ref(0) })
        }, { preview: () => h('view') })
        const layer = Promise.withResolvers()
        const rect = { left: 24, top: 160, width: 184, height: 156 }
        state.layer.value = { getBoundingClientRectAsync: () => layer.promise }
        for (const key of ['frame', 'viewport', 'body', 'preview']) {
            state[key].value = { getBoundingClientRectAsync: async () => rect, style: { setProperty() {} } }
        }
        const before = mounts
        assert.ok(controller.open({ value: 1, rect, scale: 0.965, readRect: async () => rect, setHidden() {} }))
        const initial = await maskProps(state)
        const mask = await mount(t, 'mask', initial, mocks)
        assert.equal(initial.visible, false)
        assert.equal(initial.transparent, false)
        assert.equal(alpha, null)
        let opacity
        function checkDim() {
            assert.equal(mask.state.shown.value, true)
            assert.ok(!mask.state.rootCls.value.includes('mio-mask-transparent'))
            assert.equal(mounts, before + 1)
            for (const strip of alpha) assert.ok(Math.abs(strip - opacity * MIO_MASK_ALPHA) < 1e-6)
        }
        async function connect() {
            state.mask.value = { setProgress: mask.state.setProgress }
            await nextTick()
            // 原生条带可以先拦点击，页内遮罩还没有元素时绝不能提前变暗。
            assert.deepEqual(alpha, [0, 0])
            if (delay > 0) {
                t.mock.timers.tick(16)
                assert.deepEqual(alpha, [0, 0])
            }
            mask.state.rootEl.value = { style: { setProperty(_, value) { opacity = Number(value) } } }
            await nextTick()
            checkDim()
        }
        if (!delay) {
            await connect()
            assert.equal(opacity, 0)
        }
        layer.resolve({ left: 0, top: 88, width: 390, height: 756 })
        await flush()
        assert.equal(state.ctx.phase.value, 'entering')
        assert.deepEqual(await maskProps(state), initial)
        if (delay) {
            t.mock.timers.tick(delay)
            assert.equal(alpha, null)
            await connect()
            assert.ok(opacity > 0 && opacity < 1)
        }
        for (const entering of [true, false]) {
            if (!entering) controller.close()
            // 按真实动画阶段逐帧检查，最多等待一秒，避免耦合具体动画时长。
            const phase = entering ? 'entering' : 'leaving'
            for (let ms = 0; ms < 1000 && state.ctx.phase.value === phase; ms += 16) {
                const previous = opacity
                t.mock.timers.tick(16)
                checkDim()
                assert.ok(entering ? opacity >= previous : opacity <= previous)
            }
            assert.equal(state.ctx.phase.value, entering ? 'open' : 'hidden')
            assert.equal(opacity, entering ? 1 : 0)
        }
        assert.equal(state.rendered.value, false)
        mask.unmount()
        assert.equal(alpha, null)
    })
}

test('对话框和弹出层交替打开时，视觉顶层先处理返回，退场反向打开保留层号', async t => {
    // 让两个组件使用同一个宿主页和真实的返回管理器。
    const page = { getPageStyle: () => ({ getBoolean: () => false }), setPageStyle() {} }
    const original = globalThis.onBackPress
    const pages = globalThis.getCurrentPages
    const listeners = []
    globalThis.getCurrentPages = () => [page]
    globalThis.onBackPress = listener => listeners.push(listener)
    t.after(() => {
        if (original == null) delete globalThis.onBackPress
        else globalThis.onBackPress = original
        if (pages == null) delete globalThis.getCurrentPages
        else globalThis.getCurrentPages = pages
    })
    const host = {
        WIDE_MIN: 600,
        onPageHide() {},
        onPageShow() {},
        useFormFactor() {
            getCurrentInstance().appContext.config.globalProperties.$page = page
            return { width: ref(390), height: ref(844), events: ref(0) }
        }
    }
    const modal = await mount(t, 'modal', { visible: true, backBehavior: 'close' }, host)
    const { state: popover } = await mount(t, 'popover', {}, host)
    const back = () => listeners.some(listener => listener())
    modal.state.onEnter()
    popover.open()
    assert.ok(popover.overlayLayer.value > modal.state.layer.value)
    assert.equal(back(), true)
    assert.equal(popover.rendered.value, false)
    assert.deepEqual(modal.events, [])

    modal.props.visible = false
    await nextTick()
    modal.state.finishClose()
    popover.open()
    modal.props.visible = true
    await nextTick()
    modal.state.onEnter()
    const top = modal.state.layer.value
    assert.ok(top > popover.overlayLayer.value)
    assert.equal(back(), true)
    assert.deepEqual(modal.events.slice(-2), [['update:visible', false], ['cancel']])
    assert.equal(popover.rendered.value, true)
    modal.props.visible = false
    await nextTick()
    modal.props.visible = true
    await nextTick()
    assert.equal(modal.state.layer.value, top)
})

test('浮动面板单独指定遮罩上限，页内和原生条带同步变暗，透明时仍能拦截', async t => {
    attachBridge(t)
    const { state, props, events } = await mount(t, 'mask', { opacity: .6, zIndex: 997 }, mocks)
    state.setProgress(.5)
    state.rootEl.value = { style: { setProperty() {} } }
    await nextTick()
    assert.equal(state.carrierStyle.value.zIndex, 997)
    assert.equal(state.paintStyle.value.backgroundColor, 'rgba(0, 0, 0, 0.6)')
    assert.ok(Math.abs(alpha[0] - .3) < 1e-6)
    for (const [value, expected] of [[0, 0], [-1, 0], [1.2, 1], [undefined, MIO_MASK_ALPHA]]) {
        props.opacity = value
        await nextTick()
        assert.ok(Math.abs(alpha[0] - expected * .5) < 1e-6)
        assert.equal(state.shown.value, true)
        state.onClick({})
    }
    assert.deepEqual(events, Array.from({ length: 4 }, () => ['click']))
    state.setProgress(0)
    assert.equal(state.shown.value, false)
})
