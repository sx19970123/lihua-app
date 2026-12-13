// 对真实的遮罩入口、动画和多实例管理器执行交互，仅替换原生绘制与页面几何。
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, getCurrentInstance, h, nextTick, proxyRefs, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { MIO_MASK_ALPHA } = await import(mioSource('utils/mio/tokens.ts'))
const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))

let alpha = null
let tap
let mounts = 0
let stripWrites = 0

// 仅在当前测试内，将遮罩管理器的 UTS 插件导入映射到下方替身。
function attachBridge() {
    return registerHooks({
        resolve(id, context, next) {
            if (id === '@/uni_modules/mio-native-mask' && context.parentURL?.includes('/components/mio-mask/')) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        }
    })
}

// 宿主提供顶栏和底栏。
export function hasNativeMask() {
    return true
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
            contentTop: 88, window: ctx.props.coverTabBar ? [{ top: 764, bottom: 844 }] : []
        })
    })
}

test('安卓全屏宿主内的遮罩使用绝对定位，独立遮罩仍固定在页面上', async t => {
    const bridge = attachBridge()
    t.after(() => bridge.deregister())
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
    const bridge = attachBridge()
    t.after(() => bridge.deregister())
    t.mock.timers.enable({ apis: ['Date', 'setInterval'] })
    for (const easing of [undefined, 'ease-out']) {
        const { state, props, unmount } = await mount(t, 'mask', { duration: 320, easing }, mocks)
        props.visible = true
        await nextTick()
        t.mock.timers.tick(160)
        const halfway = state.ctx.progress
        assert.equal(halfway, easing ? 0.875 : 0.5)
        props.visible = false
        props.duration = 256
        await nextTick()
        assert.equal(state.ctx.progress, halfway)
        t.mock.timers.tick(128)
        assert.equal(state.ctx.progress, halfway * (1 - halfway))
        t.mock.timers.tick(128)
        assert.equal(state.shown.value, false)
        unmount()
    }
})

test('透明遮罩拦截点击，动态切换与多实例叠加保持原生栏暗度和点击顺序', async t => {
    const bridge = attachBridge()
    t.after(() => bridge.deregister())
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
    const bridge = attachBridge()
    t.after(() => bridge.deregister())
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
        const bridge = attachBridge()
        const { requestAnimationFrame, cancelAnimationFrame } = globalThis
        const { getWindowInfo } = uni
        t.after(() => {
            bridge.deregister()
            Object.assign(globalThis, { requestAnimationFrame, cancelAnimationFrame })
            uni.getWindowInfo = getWindowInfo
        })
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
        globalThis.requestAnimationFrame = callback => setTimeout(callback, 16)
        globalThis.cancelAnimationFrame = clearTimeout
        uni.getWindowInfo = () => ({ screenHeight: 844, windowTop: 88 })
        const controller = usePopover()
        const { state } = await mount(t, 'popover', { controller }, {
            onPageHide() {}, useBackManager() {}, useFormFactor: () => ({ ...mocks.useFormFactor(), events: ref(0) })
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
    const listeners = []
    globalThis.onBackPress = listener => listeners.push(listener)
    t.after(() => {
        if (original == null) delete globalThis.onBackPress
        else globalThis.onBackPress = original
    })
    const host = {
        WIDE_MIN: 600,
        onPageHide() {},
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
