// 将 uni 的页面事件登记到模拟页面，组件挂卸、监听和优先级使用实际实现。
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { getCurrentInstance, h, nextTick, ref } from 'vue'
import { mountConfigTree } from './config-fixture.mjs'
import { mioSource } from './runtime.mjs'

/** 每一页独立收集 resize，保留已卸载组件注册到页面的回调。 */
export function onResize(callback) {
    getCurrentInstance().proxy.$page.resize.push(callback)
}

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
    const original = { uni: globalThis.uni, onBackPress: globalThis.onBackPress }
    t.after(() => {
        bridge.deregister()
        globalThis.uni = original.uni
        if (original.onBackPress) globalThis.onBackPress = original.onBackPress
        else delete globalThis.onBackPress
    })
    const read = t.mock.fn(() => ({ screenHeight: 844, windowWidth: 390, windowHeight: 750 }))
    globalThis.uni = { getWindowInfo: read, getSystemInfoSync: () => ({}), onKeyboardHeightChange() {} }
    globalThis.onBackPress = callback => getCurrentInstance().proxy.$page.back.push(callback)
    const platforms = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
    // Sheet 的 onResize 是空函数。同一进程运行时，这里的页面事件需要独立的模块缓存。
    const formFactor = mioSource('utils/mio/form-factor.ts', platforms)
    formFactor.searchParams.set('fixture', 'overlay-page')
    const { useFormFactor } = await import(formFactor)
    const { useBackManager } = await import(mioSource('utils/mio/components/back-manager.ts', platforms))
    return { read, useFormFactor, useBackManager }
}

for (const target of ['WEB', 'APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN']) {
    test(target + ' 同页重挂浮层只登记一次窗口和返回回调，换页独立响应', async t => {
        const { read, useFormFactor, useBackManager } = await hooks(t, target)
        function host() {
            const back = [], resize = [], closed = [], styles = []
            const page = { back, resize, getPageStyle: () => ({ getBoolean: () => false }),
                setPageStyle: style => styles.push(style) }
            const layers = ref([])
            let form
            const component = {
                props: ['id', 'priority'],
                setup(props) {
                    getCurrentInstance().appContext.config.globalProperties.$page = page
                    form = useFormFactor()
                    useBackManager(() => true, () => 'close', () => closed.push(props.id), props.priority)
                    return () => null
                }
            }
            mountConfigTree(t, () => layers.value.map(([id, priority]) => h(component, { id, priority, key: id })))
            return { back, resize, closed, styles, get form() { return form },
                async show(...items) { layers.value = items; await nextTick() } }
        }
        const a = host(), b = host()
        for (let i = 0; i < 30; i++) {
            await a.show([i, 1])
            await a.show()
        }
        await b.show(['second', 1])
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
