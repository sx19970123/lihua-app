import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, shallowRef } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { mountMotionView, view } from './motion-view.mjs'

const file = mioSource('components/mio-loading/mio-loading.uvue')
const tokens = await import(mioSource('utils/mio/tokens.ts'))

test('Loading 把暂停直接交给系统雪花，暂停期间换色和调整尺寸不重建控件', async t => {
    const props = reactive({ paused: true, rootClass: 'outlined' })
    const { find, frames } = await mountMotionView(t, async () => {
        const Loading = await view('mio-loading/mio-loading')
        return { render: () => h(Loading, { ...props }) }
    })
    const spinner = find('loading')
    assert.equal(find('outlined'), find('mio-loading'))
    assert.equal(spinner['ios-spinner'], true)
    assert.equal(spinner.paused, true)
    Object.assign(props, { size: 32, color: '#123456', rootClass: undefined })
    await nextTick()
    assert.equal(find('outlined'), null)
    assert.equal(spinner.paused, true)
    for (let i = 0; i < 20; i++) {
        props.paused = !props.paused
        await nextTick()
        assert.equal(find('loading'), spinner)
        assert.equal(spinner.paused, props.paused)
    }
    assert.equal(frames.size, 0)
})

test('Loading 非 iOS 使用弧线，异常尺寸回到 16px，外壳样式可撤销', async t => {
    for (const platform of ['APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN']) {
        const targets = new Set(platform.startsWith('APP') ? ['APP', platform] : [platform])
        const { state, props } = await mount(t, 'loading', {}, { useMioTheme: () => ({ isDark: false }) }, {}, targets)
        assert.equal(state.iosSpinner, false)
        assert.equal(state.isPaused.value, false)
        for (const size of [undefined, NaN, Infinity, 0, -1, 24]) {
            props.size = size
            await nextTick()
            const px = size === 24 ? '24px' : '16px'
            assert.deepEqual(state.sizeStyle.value, { width: px, height: px })
            assert.deepEqual(state.iconStyle.value, { width: px, height: px, color: tokens.MIO_EMPHASIS, borderColor: tokens.MIO_EMPHASIS })
        }
        props.rootStyle = ['opacity:0.5', { opacity: 0 }]
        await nextTick()
        assert.deepEqual(state.resolvedRootStyle.value, { opacity: 0 })
        props.rootStyle = undefined
        await nextTick()
        assert.deepEqual(state.resolvedRootStyle.value, {})
    }
})

test('Loading 颜色按实例、主色、局部、应用逐层撤销，空串跳过继承，显式颜色不跟随主题重算', async t => {
    const theme = reactive({ isDark: false })
    const Loading = await loadComponent(file, { useMioTheme: () => theme })
    const local = shallowRef(), app = shallowRef()
    const child = configNode(Loading), sibling = configNode(Loading, { color: '#fff' })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, child.render), sibling.render()], app)
    const fixed = sibling.state.iconStyle.value
    async function check(expected) {
        await nextTick()
        assert.equal(child.state.iconStyle.value.color, expected)
        assert.equal(child.state.iconStyle.value.borderColor, expected)
        assert.equal(sibling.state.iconStyle.value, fixed)
    }
    await check(tokens.MIO_EMPHASIS)
    app.value = { loading: { color: '#111111' } }
    await check('#111111')
    local.value = { loading: { color: '#222222', platform: { 'app-ios': { color: '#333333' } } } }
    await check('#333333')
    child.props.primary = true
    await check(tokens.MIO_PRIMARY)
    child.props.color = ' #abcdef '
    await check('#abcdef')
    theme.isDark = true
    await check('#abcdef')
    child.props.color = ''
    await check(tokens.MIO_PRIMARY_DARK)
    child.props.primary = false
    await check(tokens.MIO_EMPHASIS_DARK)
    child.props.color = '  '
    await check(tokens.MIO_EMPHASIS_DARK)
    child.props.color = undefined
    await check('#333333')
    local.value = { loading: { color: '' } }
    await check(tokens.MIO_EMPHASIS_DARK)
    local.value = undefined
    await check('#111111')
    app.value = undefined
    await check(tokens.MIO_EMPHASIS_DARK)
})

/** 给 Web 分支提供可控的视口通知，保留实际 Vue 监听和清理。 */
async function webLoading(t, input = {}) {
    return mount(t, 'loading', input, { useMioTheme: () => ({ isDark: false }) }, {}, new Set(['WEB']))
}

test('Web Loading 只观察播放中的实例，离屏暂停，恢复和卸载后忽略旧通知', async t => {
    const observers = []
    class Element {}
    class Observer {
        constructor(report) { this.report = isIntersecting => report([{ isIntersecting }]) }
        observe() { observers.push(this) }
        disconnect() { this.closed = true }
    }
    for (const [name, value] of Object.entries({ Element, IntersectionObserver: Observer })) {
        const old = Object.getOwnPropertyDescriptor(globalThis, name)
        globalThis[name] = value
        t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name])
    }
    const { state, props, unmount } = await webLoading(t, { paused: true })
    state.element.value = new Element()
    await nextTick()
    assert.equal(observers.length, 0)
    assert.equal(state.isPaused.value, true)
    props.paused = false
    await nextTick()
    const first = observers[0]
    first.report(false)
    assert.equal(state.isPaused.value, true)
    first.report(true)
    assert.equal(state.isPaused.value, false)
    props.paused = true
    await nextTick()
    assert.equal(first.closed, true)
    props.paused = false
    await nextTick()
    observers[1].report(true)
    first.report(false)
    assert.equal(state.isPaused.value, false)
    unmount()
    assert.equal(observers.length, 2)
    assert.equal(observers[1].closed, true)
})

test('Web Loading 缺少相交接口仍可播放，无效颜色不能残留上一次的红色', async t => {
    const old = Object.getOwnPropertyDescriptor(globalThis, 'CSS')
    globalThis.CSS = { supports: (key, value) => key === 'color' && value === '#ff0000' }
    t.after(() => old ? Object.defineProperty(globalThis, 'CSS', old) : delete globalThis.CSS)
    const { state, props } = await webLoading(t, { color: '#ff0000' })
    state.element.value = {}
    await nextTick()
    assert.equal(state.isPaused.value, false)
    assert.equal(state.iconStyle.value.color, '#ff0000')
    props.color = 'not-a-color'
    await nextTick()
    assert.equal(state.iconStyle.value.color, tokens.MIO_EMPHASIS)
})
