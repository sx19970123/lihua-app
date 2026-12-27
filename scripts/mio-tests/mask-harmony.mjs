// 运行真实的 Mask 组件、UTS 桥和 ArkTS 条带逻辑。只替换窗口、原生节点及 ArkUI 绘制。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { nextTick, ref } from 'vue'
import { mount } from './runtime.mjs'

const harmony = new Set(['APP', 'APP-HARMONY'])
const folder = new URL('../../uni_modules/mio-native-mask/utssdk/app-harmony/', import.meta.url)
const code = file => readFileSync(new URL(file, folder), 'utf8').replace(/^import .*$/gm, '').replace(/^@Builder$/m, '')
const source = stripTypeScriptTypes((code('MaskOverlay.ets') + '\n' + code('index.uts')).replace(/^export /gm, ''))
const load = Function('UTSHarmony', 'getCurrentPages', 'getUniApp', 'ComponentContent', 'wrapBuilder', source +
    '\nreturn { hasNativeMask, onMaskTap, getMaskBarInset, showMaskRegionsChecked, setMaskRegionAlphas, hideMask }')

const layers = new Set()
let barPixels = 282
let measures = 0
const bar = { isVisible: true, style: { glassEffect: true }, tabBar: { getUniqueId: () => 15 } }
const page = {
    __nativePageId: 'page', pageBody: { top: 80, bottom: 802 }, safeAreaInsets: { bottom: 28 },
    getDialogPages: () => []
}
const pageManager = {
    findPageById: id => id === page.__nativePageId ? { parentPage: { page: { tabBarController: bar } } } : null
}
const ui = {
    px2vp: px => px / 3,
    getFrameNodeByUniqueId: id => id === 15 ? { getMeasuredSize() { measures++; return { height: barPixels } } } : null,
    getOverlayManager: () => ({
        addComponentContent(node) { layers.add(node) },
        removeComponentContent(node) { layers.delete(node) }
    })
}
const win = { getUIContext: () => ui, getWindowProperties: () => ({ windowRect: { height: 2406 } }) }
class Content {
    constructor(_ui, _build, data) { this.data = data }
    update(data) { assert.ok(!this.disposed); this.data = data }
    dispose() { this.disposed = true }
}
export const { hasNativeMask, onMaskTap, getMaskBarInset, showMaskRegionsChecked, setMaskRegionAlphas, hideMask } =
    load({ getCurrentWindow: () => win }, () => [page], () => ({ pageManager }), Content, fn => fn)

function fixture(t) {
    const hooks = registerHooks({
        resolve(id, context, next) {
            if (id === '@/uni_modules/mio-native-mask' && context.parentURL?.includes('/components/mio-mask/')) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        }
    })
    const pages = globalThis.getCurrentPages
    const masks = []
    t.after(() => {
        for (const mask of masks) mask.unmount()
        hooks.deregister()
        if (pages) globalThis.getCurrentPages = pages
        else delete globalThis.getCurrentPages
    })
    globalThis.getCurrentPages = () => [page]
    t.mock.timers.enable({ apis: ['setTimeout'] })
    barPixels = 282
    const viewport = { width: ref(360), height: ref(802) }
    async function open(props, beforeElement) {
        const events = {}
        const mask = await mount(t, 'mask', { duration: 0, ...props }, {
            getCurrentInstance: () => ({ proxy: { $page: page } }),
            useFormFactor: () => viewport,
            onPageShow(fn) { events.show = fn }, onPageHide(fn) { events.hide = fn }
        }, {}, harmony)
        masks.push(mask)
        const style = {}
        mask.state.setProgress(1)
        beforeElement?.()
        mask.state.rootEl.value = { style: { setProperty(key, value) { style[key] = value } } }
        await nextTick()
        return { ...mask, ...events, style }
    }
    const regions = () => [...layers].map(({ data }) => [data.y, data.height])
    const opacity = () => [...layers].map(({ data }) => data.alpha)
    return { open, viewport, regions, opacity }
}

test('新页的遮罩先于页面入栈时，栈稳定后补挂条带，提前关闭不再重试', async t => {
    const { open, regions } = fixture(t)
    const current = globalThis.getCurrentPages
    globalThis.getCurrentPages = () => [{ __nativePageId: 'previous' }]
    const mask = await open({ visible: true })
    assert.deepEqual(regions(), [])
    globalThis.getCurrentPages = current
    mask.show()
    t.mock.timers.tick(64)
    assert.deepEqual(regions(), [[0, 80], [708, 94]])
    mask.state.setProgress(0)
    globalThis.getCurrentPages = () => []
    mask.state.setProgress(1)
    mask.state.setProgress(0)
    globalThis.getCurrentPages = current
    t.mock.timers.tick(1000)
    assert.deepEqual(regions(), [])
})

test('鸿蒙页内节点就绪时同步重新量测，窗口变化只量一次，关闭后停止量测', async t => {
    const { open, viewport, regions } = fixture(t)
    const mask = await open({}, () => { barPixels = 300 })
    t.mock.timers.tick(1000)
    assert.equal(mask.style.bottom, '100px')
    assert.deepEqual(regions(), [[0, 80], [702, 100]])
    measures = 0
    barPixels = 282
    viewport.width.value++
    await nextTick()
    assert.equal(measures, 1)
    assert.equal(mask.style.bottom, '94px')
    assert.deepEqual(regions(), [[0, 80], [708, 94]])
    mask.state.setProgress(0)
    measures = 0
    viewport.width.value++
    await nextTick()
    assert.equal(measures, 0)
    assert.deepEqual(regions(), [])
})

test('鸿蒙多层遮罩旋转时共享一次量测，最早打开的实例退出后仍能更新', async t => {
    const { open, viewport, regions } = fixture(t)
    const a = await open({ coverTabBar: false })
    const b = await open({})
    const c = await open({ transparent: true })
    for (const pixels of [300, 330]) {
        measures = 0
        barPixels = pixels
        viewport.width.value++
        viewport.height.value--
        await nextTick()
        assert.equal(measures, 1)
        assert.equal(b.style.bottom, pixels / 3 + 'px')
        assert.equal(c.style.bottom, b.style.bottom)
        assert.deepEqual(regions(), [[0, 80], [802 - pixels / 3, pixels / 3]])
        a.unmount()
    }
})

test('鸿蒙玻璃栏未就绪时重试，按实测高度分界，遮罩离页立即摘除并按原层序恢复', async t => {
    const { open, regions, opacity } = fixture(t)
    barPixels = 0
    const a = await open({})
    assert.deepEqual(regions(), [[0, 80]])
    barPixels = 282
    t.mock.timers.tick(64)
    assert.equal(a.style.bottom, '94px')
    assert.deepEqual(regions(), [[0, 80], [708, 94]])
    const [top, bottom] = layers
    const alpha = top.data.alpha
    assert.ok(alpha > 0)
    const b = await open({ coverTabBar: false, transparent: true })
    assert.deepEqual(opacity(), [alpha, alpha])
    b.props.transparent = false
    await nextTick()
    assert.deepEqual(opacity(), [1 - (1 - alpha) ** 2, alpha])
    // 页面栈还没变更，隐藏的页面也不能继续遮住新页面。
    b.hide()
    a.hide()
    assert.equal(layers.size, 0)
    assert.ok(top.disposed && bottom.disposed)
    b.show()
    a.show()
    top.data.tap()
    bottom.data.tap()
    assert.deepEqual([a.events, b.events], [[], []])
    const [newTop, newBottom] = layers
    newTop.data.tap()
    newBottom.data.tap()
    assert.deepEqual([a.events, b.events], [[['click']], [['click']]])
    a.unmount()
    assert.deepEqual(regions(), [[0, 80]])
    b.unmount()
    assert.equal(layers.size, 0)
})

test('鸿蒙按最上层弹窗页查找原生页，未登记时等待，不能沿用底下页面的玻璃栏', t => {
    const dialog = { __nativePageId: 'dialog' }
    t.mock.method(page, 'getDialogPages', () => [dialog])
    assert.equal(getMaskBarInset('page'), -1)
    assert.equal(getMaskBarInset(null), -1)
    t.mock.method(pageManager, 'findPageById', id => id === dialog.__nativePageId ? { parentPage: null } : null)
    assert.equal(getMaskBarInset('dialog'), 0)
    assert.equal(getMaskBarInset(null), 0)
})

test('鸿蒙占位栏、隐藏栏和分屏按实际窗口裁剪，过期页面不挂条带', () => {
    const showBar = (id, y) => {
        let ready
        showMaskRegionsChecked(id, 0, [{ top: y, bottom: 1200 }], 0, 0.35, value => { ready = value })
        return ready
    }
    bar.style.glassEffect = false
    assert.equal(getMaskBarInset('page'), 0)
    assert.equal(showBar('page', 724), true)
    assert.equal(layers.size, 1)
    assert.equal([...layers][0].data.height, 78)
    assert.equal(showBar('page', 802), true)
    assert.equal(layers.size, 0)
    bar.style.glassEffect = true
    bar.isVisible = false
    assert.equal(getMaskBarInset('page'), 0)
    assert.equal(showBar('other', 724), false)
    assert.equal(layers.size, 0)
    bar.isVisible = true
})
