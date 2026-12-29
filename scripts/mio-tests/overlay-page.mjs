// 将 uni 的页面事件登记到模拟页面，组件挂卸、监听和优先级使用实际实现。
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { effectScope, getCurrentInstance, h, nextTick, onScopeDispose, ref } from 'vue'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource } from './runtime.mjs'

/** Web Vapor 会随注册组件的作用域移除回调，显式绑定到页面的回调除外。 */
function register(name, callback, target) {
    const page = getCurrentInstance().proxy.$page
    const callbacks = page[name]
    callbacks.push(callback)
    if (page.vm && target !== page.vm.$) {
        onScopeDispose(() => callbacks.splice(callbacks.indexOf(callback), 1))
    }
}

export function onResize(callback, target) {
    register('resize', callback, target)
}

test('按钮菜单、长按菜单和普通预览同页重挂，离页只释放本页的按压和面板', async t => {
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
    const hides = [], shows = [], dismissed = []
    const bindings = new Map()
    let current
    const hooks = {
        onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn); fn() },
        useBackManager() {}, useFormFactor: () => ({ events: ref(0) }), useMioTheme: () => ({ isDark: false }),
        attachContextMenu(id, el, action) { bindings.set(id, action); return true },
        prepareContextMenu(id, token) { current = event => bindings.get(id)(token, event, '[]'); return true },
        dismissContextMenu(id) { dismissed.push(id) }, detachContextMenu(id) { bindings.delete(id) },
        updateContextMenu() { return true }, endContextMenuPress() {}
    }
    const [Button, Context, Trigger, Popover] = await Promise.all(
        ['button-menu', 'context-menu', 'popover-trigger', 'popover'].map(name =>
            loadComponent(mioSource(`components/mio-${name}/mio-${name}.uvue`), hooks)))
    const menuOptions = [{ key: 1, label: '收藏' }]
    const controller = usePopover(), plain = usePopover()
    const button = configNode(Button, { menuOptions, useNative: true })
    const context = configNode(Context, { controller, menuOptions, useNative: true })
    const card = configNode(Trigger, { popover: controller, value: '长按' })
    const trigger = configNode(Trigger, { popover: plain, value: '预览' })
    const panel = configNode(Popover, { controller: plain })
    const other = configNode(Popover)
    const mounted = ref(true)
    mountConfigTree(t, () => mounted.value ? [button, context, card, trigger, panel].map(node => node.render()) : [])
    mountConfigTree(t, other.render)
    for (let i = 0; i < 10; i++) {
        mounted.value = false
        await nextTick()
        mounted.value = true
        await nextTick()
    }
    assert.deepEqual([hides.length, shows.length], [2, 2])

    card.state.anchor.value = {}
    await nextTick()
    const finger = { identifier: 1, screenX: 40, screenY: 52 }
    const touch = { touches: [finger], changedTouches: [finger] }
    const end = { touches: [], changedTouches: [finger] }
    card.state.onTouchStart(touch)
    current('open')
    trigger.state.onTouchStart(touch)
    assert.equal(panel.state.open(), true)
    assert.equal(other.state.open(), true)
    hides[0]()
    current('close')
    trigger.state.onTouchEnd(end)
    trigger.state.onClick()
    assert.deepEqual(context.events, [['open', '长按'], ['close', '长按']])
    assert.equal(dismissed.length, 1)
    assert.deepEqual(trigger.events, [])
    assert.equal(panel.state.phase.value, 'hidden')
    assert.equal(other.state.phase.value, 'measuring')
    hides[1]()

    // 首次登记回调的组件早已卸载。隐藏中挂载的实例必须等到页面返回。
    mounted.value = false
    await nextTick()
    mounted.value = true
    await nextTick()
    assert.equal(panel.state.open(), false)
    trigger.state.onTouchStart(touch)
    trigger.state.onTouchEnd(end)
    trigger.state.onClick()
    assert.deepEqual(trigger.events, [])
    shows[0]()
    assert.equal(panel.state.open(), true)
    assert.equal(other.state.open(), false)
    trigger.state.onTouchStart(touch)
    trigger.state.onTouchEnd(end)
    trigger.state.onClick()
    assert.deepEqual(trigger.events, [['click', '预览']])
    hides[0]()
    assert.deepEqual([hides.length, shows.length], [2, 2])
})

/** 只替换页面事件和窗口读数，避免依赖 HBuilder 安装目录。 */
async function hooks(t, target) {
    const bridge = registerHooks({
        resolve(id, context, next) {
            if (id === '@dcloudio/uni-app' && context.parentURL?.includes('/utils/mio/form-factor.ts')) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        }
    })
    const original = { uni: globalThis.uni, onBackPress: globalThis.onBackPress, pages: globalThis.getCurrentPages }
    t.after(() => {
        bridge.deregister()
        globalThis.uni = original.uni
        if (original.onBackPress) globalThis.onBackPress = original.onBackPress
        else delete globalThis.onBackPress
        if (original.pages) globalThis.getCurrentPages = original.pages
        else delete globalThis.getCurrentPages
    })
    const read = t.mock.fn(() => ({ screenHeight: 844, windowWidth: 390, windowHeight: 750 }))
    globalThis.uni = { getWindowInfo: read, getSystemInfoSync: () => ({}), onKeyboardHeightChange() {} }
    globalThis.onBackPress = (fn, owner) => register('back', fn, owner)
    globalThis.getCurrentPages = () => []
    const platforms = new Set(target === 'WEB Vapor' ? ['WEB', 'VUE3-VAPOR'] :
        target.startsWith('APP-') ? ['APP', target] : [target])
    // Sheet 的 onResize 是空函数。同一进程运行时，这里的页面事件需要独立的模块缓存。
    const formFactor = mioSource('utils/mio/form-factor.ts', platforms)
    formFactor.searchParams.set('fixture', 'overlay-page')
    const { useFormFactor } = await import(formFactor)
    const { useBackManager } = await import(mioSource('utils/mio/components/back-manager.ts', platforms))
    const { usePageHidden } = await import(mioSource('shared/mio/page-hidden.ts', platforms))
    return { read, useFormFactor, useBackManager, usePageHidden }
}

test('页面仍在时销毁浮层作用域，返回立即放行且旧浮层不能重新接管', async t => {
    const { useBackManager } = await hooks(t, 'WEB Vapor')
    const page = { back: [] }
    const active = ref(true)
    const close = t.mock.fn()
    let scope
    const component = {
        setup() {
            const instance = getCurrentInstance()
            instance.appContext.config.globalProperties.$page = page
            page.vm = instance.root.proxy
            scope = effectScope()
            scope.run(() => useBackManager(() => active.value, () => 'close', close))
            return () => null
        }
    }
    mountConfigTree(t, () => h(component))
    assert.equal(page.back[0](), true)
    scope.stop()
    assert.equal(page.back[0](), false)
    active.value = false
    active.value = true
    assert.equal(page.back[0](), false)
    assert.equal(close.mock.callCount(), 1)
})

for (const target of ['WEB', 'WEB Vapor', 'APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN']) {
    test(target + ' 同页重挂浮层只登记一次显隐、窗口和返回回调，换页独立响应', async t => {
        const { read, useFormFactor, useBackManager, usePageHidden } = await hooks(t, target)
        function host() {
            const back = [], resize = [], closed = [], styles = []
            const page = { back, resize, hide: [], show: [], getPageStyle: () => ({ getBoolean: () => false }),
                setPageStyle: style => styles.push(style) }
            const layers = ref([])
            let form, hidden
            const component = {
                props: ['id', 'priority'],
                setup(props) {
                    const instance = getCurrentInstance()
                    instance.appContext.config.globalProperties.$page = page
                    if (target === 'WEB Vapor') page.vm = instance.root.proxy
                    hidden = usePageHidden((fn, owner) => register('hide', fn, owner),
                        (fn, owner) => register('show', fn, owner))
                    form = useFormFactor()
                    useBackManager(() => true, () => 'close', () => closed.push(props.id), props.priority)
                    return () => null
                }
            }
            mountConfigTree(t, () => layers.value.map(([id, priority]) => h(component, { id, priority, key: id })))
            return { page, back, resize, closed, styles, get form() { return form }, get hidden() { return hidden.value },
                async show(...items) { layers.value = items; await nextTick() } }
        }
        const a = host(), b = host()
        for (let i = 0; i < 30; i++) {
            await a.show([i, 1])
            await a.show()
        }
        await b.show(['second', 1])
        assert.deepEqual([a.page.hide.length, a.page.show.length], [1, 1])
        a.page.hide[0]()
        assert.equal(a.hidden, true)
        assert.equal(b.hidden, false)
        a.page.show[0]()
        assert.equal(a.hidden, false)
        assert.equal(a.resize.length, 1)
        assert.equal(b.resize.length, 1)
        const before = read.mock.callCount()
        a.resize[0]({ size: { windowWidth: 375, windowHeight: 660 } })
        assert.equal(read.mock.callCount(), before + 1)
        assert.deepEqual(a.form.eventSize, { width: 375, height: 660 })
        assert.equal(a.form.events.value, 1)
        b.resize[0]({ deviceOrientation: 'landscape' })
        assert.equal(b.form.events.value, 2)
        assert.equal(b.form.orientation.value, 'landscape')
        assert.equal(b.form.eventSize, null)
        if (target === 'MP-WEIXIN') return assert.equal(a.back.length, 0)
        assert.equal(a.back.length, 1)
        assert.equal(a.back[0](), false)
        assert.equal(b.back[0](), true)
        await a.show(['sheet', 1], ['modal', 1], ['low', 0])
        assert.equal(a.back[0](), true)
        await a.show(['sheet', 1])
        assert.equal(a.back[0](), true)
        await a.show()
        assert.equal(a.back[0](), false)
        assert.equal(a.back.length, 1)
        assert.deepEqual(a.closed, ['modal', 'sheet'])
        assert.deepEqual(b.closed, ['second'])
        if (target === 'APP-IOS') {
            assert.deepEqual(a.styles.at(-1), { disableSwipeBack: false, swipeBackAsBackPress: false })
            assert.deepEqual(b.styles.at(-1), { disableSwipeBack: false, swipeBackAsBackPress: true })
        }
    })
}
