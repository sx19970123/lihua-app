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
const load = Function('UTSHarmony', 'getCurrentPages', 'ComponentContent', 'wrapBuilder', source +
    '\nreturn { hasNativeMask, onMaskTap, getMaskBarInset, showMaskRegionsChecked, setMaskRegionAlphas, hideMask }')

const layers = new Set()
let barPixels = 282
const bar = { isVisible: true, style: { glassEffect: true }, tabBar: { getUniqueId: () => 15 } }
const page = {
    __nativePageId: 'page', pageBody: { top: 80, bottom: 802 }, safeAreaInsets: { bottom: 28 },
    getDialogPages: () => [],
    getNativePage: () => ({ parentPage: { page: { tabBarController: bar } } })
}
const ui = {
    px2vp: px => px / 3,
    getFrameNodeByUniqueId: id => id === 15 ? { getMeasuredSize: () => ({ height: barPixels }) } : null,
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
    load({ getCurrentWindow: () => win }, () => [page], Content, fn => fn)

test('鸿蒙玻璃栏未就绪时重试，按实测高度分界，遮罩离页立即摘除并按原层序恢复', async t => {
    const hooks = registerHooks({
        resolve(id, context, next) {
            if (id === '@/uni_modules/mio-native-mask' && context.parentURL?.includes('/components/mio-mask/')) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        }
    })
    const pages = globalThis.getCurrentPages
    t.after(() => {
        hooks.deregister()
        if (pages) globalThis.getCurrentPages = pages
        else delete globalThis.getCurrentPages
    })
    globalThis.getCurrentPages = () => [page]
    t.mock.timers.enable({ apis: ['setTimeout'] })
    async function open(props) {
        const events = {}
        const mask = await mount(t, 'mask', { duration: 0, ...props }, {
            getCurrentInstance: () => ({ proxy: { $page: page } }),
            useFormFactor: () => ({ width: ref(360), height: ref(802) }),
            onPageShow(fn) { events.show = fn }, onPageHide(fn) { events.hide = fn }
        }, {}, harmony)
        const style = {}
        mask.state.rootEl.value = { style: { setProperty(key, value) { style[key] = value } } }
        mask.state.setProgress(1)
        await nextTick()
        return { ...mask, ...events, style }
    }
    const regions = () => [...layers].map(({ data }) => [data.y, data.height])
    const opacity = () => [...layers].map(({ data }) => data.alpha)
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
