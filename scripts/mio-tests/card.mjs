import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const path = 'components/mio-card/parts/card-surface.uvue'
const Card = await loadComponent(mioSource('components/mio-card/mio-card.uvue'), {})
const lifecycle = { onPageShow() {}, onPageHide() {} }
const base = {
    hover: true, disabled: false, essential: false, active: false, interactive: false,
    overflowVisible: true, tintColor: '', selectable: false, selected: false
}

/** 以实际读取结果检查每层默认值，区分 0 和回退到样式 Token。 */
function values({ state }) {
    return [state.hover, state.divider, state.overflowVisible, state.essential, state.radius, state.bodyPadding]
        .map(field => field.value)
}

test('Card 的应用、平台与局部配置逐层撤销，实例保留 false 与 0，兄弟卡片不联动', async t => {
    const child = configNode(Card)
    const sibling = configNode(Card)
    const app = ref({
        motion: 'essential', card: { radius: 16, hover: true, divider: false, bodyPadding: 8,
            platform: { app: { radius: 12 }, 'app-ios': { radius: 10, overflowVisible: false } } }
    })
    const local = ref()
    mountConfigTree(t, () => [h(Provider, { config: local.value }, child.render), sibling.render()], app)
    const inherited = [true, false, false, true, 10, 8]
    assert.deepEqual(values(child), inherited)
    local.value = { motion: 'full', card: { radius: 6, divider: true, overflowVisible: true } }
    await nextTick()
    const provided = [true, true, true, false, 6, 8]
    assert.deepEqual(values(child), provided)
    Object.assign(child.props, { hover: false, divider: false, overflowVisible: false, motion: 'essential', radius: 0, bodyPadding: 0 })
    await nextTick()
    assert.deepEqual(values(child), [false, false, false, true, 0, 0])
    assert.deepEqual(child.state.bodyStyle.value, { padding: '0px' })
    assert.deepEqual(values(sibling), inherited)
    for (const key of Object.keys(child.props)) delete child.props[key]
    await nextTick()
    assert.deepEqual(values(child), provided)
    local.value = undefined
    await nextTick()
    assert.deepEqual(values(child), inherited)
    app.value = {}
    await nextTick()
    assert.deepEqual(values(child), [false, true, true, false, undefined, undefined])
    for (const value of [-1, Infinity, NaN]) {
        Object.assign(child.props, { radius: value, bodyPadding: value })
        await nextTick()
        assert.deepEqual(child.state.bodyStyle.value, {})
        assert.equal(child.state.radius.value, undefined)
    }
})

/** 默认卡片与私有表面同时走真实模板，验证动态插槽和操作区事件。 */
async function scene(t, render) {
    const Surface = await view('mio-card/parts/card-surface', lifecycle)
    const Entry = await view('mio-card/mio-card', {}, { 'card-surface': Surface })
    return mountMotionView(t, () => ({ render: () => render(Entry) }))
}

test('Card 按实际段数保留分隔线，空正文没有占位，封面和操作区可以动态加入', async t => {
    const parts = reactive({})
    const props = reactive({})
    const { find } = await scene(t, Entry => h(Entry, { ...props }, { ...parts }))
    const lineCount = () => find('mio-card-shell').children.filter(el => el.class?.includes('mio-card-divider')).length
    assert.equal(find('mio-card-body'), null)
    assert.equal(lineCount(), 0)
    parts.cover = () => h('image')
    await nextTick()
    assert.ok(find('mio-card-cover'))
    assert.equal(find('mio-card-header'), null)
    parts.action = () => h('switch')
    await nextTick()
    assert.ok(find('mio-card-header'))
    assert.equal(lineCount(), 0)
    const action = find('mio-card-action')
    const stopPropagation = t.mock.fn()
    action.onTouchstart({ stopPropagation })
    action.onClick({ stopPropagation })
    assert.equal(stopPropagation.mock.callCount(), 2)
    props.footer = '页脚'
    await nextTick()
    assert.equal(lineCount(), 1)
    assert.equal(find('mio-card-body'), null)
    Object.assign(props, { title: '标题', extra: '说明', headerLayout: 'vertical', bodyPadding: 0 })
    parts.default = () => h('body')
    await nextTick()
    assert.ok(find('mio-card-column'))
    assert.ok(find('mio-card-edge'))
    assert.equal(lineCount(), 2)
    props.divider = false
    await nextTick()
    assert.equal(lineCount(), 0)
    delete parts.cover
    delete parts.action
    props.title = ''
    props.extra = ''
    delete props.divider
    await nextTick()
    assert.equal(find('mio-card-cover'), null)
    assert.equal(find('mio-card-header'), null)
    assert.equal(lineCount(), 1)
})

test('App 首次画线时按卡片读取一次屏幕倍率，无线和静态正文免读，切换标题不反复读取', async t => {
    const original = uni.getWindowInfo
    t.after(() => {
        if (original === undefined) delete uni.getWindowInfo
        else uni.getWindowInfo = original
    })
    uni.getWindowInfo = t.mock.fn(() => ({ pixelRatio: 3 }))
    const data = reactive({ title: '', divider: false })
    const { frames } = await scene(t, Entry => h(Entry, { ...data }, () => h('value')))
    data.title = '更新'
    await nextTick()
    assert.equal(uni.getWindowInfo.mock.callCount(), 0)
    data.divider = true
    await nextTick()
    for (let i = 0; i < 5; i++) {
        data.title = '更新' + i
        await nextTick()
    }
    assert.equal(uni.getWindowInfo.mock.callCount(), 1)
    assert.equal(frames.size, 0)
})

test('App 普通和玻璃卡片由外壳绘制描边，封面与反馈只复用圆角，撤销后恢复', async t => {
    const { state, props } = await mount(t, path, { ...base, active: true, radius: 12, coverMode: 'top' }, lifecycle)
    const line = { borderWidth: '2px', borderStyle: 'solid', borderColor: '#2682ff' }
    props.rootStyle = [line, { backgroundColor: '#fff', borderRadius: '17px' }]
    await nextTick()
    assert.deepEqual(state.resolvedRootStyle.value, { ...line, backgroundColor: '#fff', borderRadius: '17px' })
    assert.deepEqual(state.feedbackStyle.value, { borderRadius: '17px' })
    assert.deepEqual(state.coverStyle.value, { borderRadius: '17px', borderBottomLeftRadius: '0px', borderBottomRightRadius: '0px' })
    props.coverMode = 'full'
    props.rootStyle = undefined
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, { borderRadius: '12px' })
    assert.deepEqual(state.coverStyle.value, { borderRadius: '12px' })
    props.radius = 0
    await nextTick()
    assert.deepEqual(state.resolvedRootStyle.value, { borderRadius: '0px' })
    assert.deepEqual(state.coverStyle.value, { borderRadius: '0px' })
})

test('原生外壳只在封面或玻璃需要外部圆角时回读，显式尺寸与撤销跟随本次样式', async t => {
    const { state, props } = await mount(t, path, { ...base, rootClass: 'sm' }, lifecycle)
    const getPropertyValue = t.mock.fn(() => props.rootClass === 'sm' ? '6px' : '12px')
    state.shell.value = { style: { getPropertyValue } }
    async function update(values) {
        Object.assign(props, values)
        await nextTick()
        await nextTick()
        return state.feedbackStyle.value.borderRadius
    }
    assert.equal(await update({}), undefined)
    assert.equal(getPropertyValue.mock.callCount(), 0)
    assert.equal(await update({ coverMode: 'top' }), '6px')
    assert.equal(await update({ rootClass: 'lg' }), '12px')
    assert.equal(await update({ radius: 0 }), '0px')
    assert.equal(await update({ rootClass: 'sm' }), '0px')
    assert.equal(getPropertyValue.mock.callCount(), 2)
    assert.equal(await update({ radius: undefined }), '6px')
    assert.equal(await update({ rootClass: undefined }), undefined)
    assert.equal(await update({ coverMode: undefined, active: true, rootClass: 'lg' }), '12px')
    assert.equal(getPropertyValue.mock.callCount(), 4)
})

/** 模拟带负编号的触点，短滑可能只在松手时提供新坐标。 */
function touch(x = 0, end = false) {
    const sample = { identifier: -1, clientX: x, clientY: 10 }
    return { touches: end ? [] : [sample], changedTouches: [sample] }
}

test('整卡关闭反馈仍可点击，拖动、打断、离页、二指和中途禁用后不补发', async t => {
    let hide, show
    const { state, props, events } = await mount(t, path, { ...base }, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    for (const hover of [true, false]) {
        props.hover = hover
        await nextTick()
        for (const cancel of [
            () => state.end(touch(6, true)),
            () => state.move(touch(7)),
            () => state.cancelTouch(touch(0, true)),
            () => state.start({ ...touch(), touches: [...touch().touches, { identifier: 5 }] }),
            () => { hide(); show() },
            async () => { props.disabled = true; await nextTick(); props.disabled = false; await nextTick() }
        ]) {
            state.start(touch())
            assert.equal(!!state.pressedClass.value, hover)
            await cancel()
            assert.equal(state.pressedClass.value, '')
            state.end(touch(0, true))
            state.onClick()
            assert.deepEqual(events, [])
        }
        state.start(touch())
        state.end(touch(5, true))
        state.onClick()
        assert.deepEqual(events.splice(0), [['click']])
    }
    props.disabled = true
    await nextTick()
    state.onClick()
    state.start(touch())
    props.disabled = false
    await nextTick()
    state.end(touch(0, true))
    state.onClick()
    assert.deepEqual(events, [])
})

test('交互玻璃只显示一套反馈，必要动效退回底色，禁用或切换模式取消旧触点', async t => {
    const { state, props, events } = await mount(t, path, { ...base, active: true, interactive: true }, lifecycle)
    assert.equal(state.glassInteractive.value, true)
    state.start(touch())
    assert.equal(state.pressedClass.value, '')
    props.essential = true
    await nextTick()
    state.onClick()
    assert.deepEqual(events, [])
    assert.equal(state.glassInteractive.value, false)
    state.start(touch())
    assert.ok(state.pressedClass.value)
    props.disabled = true
    props.essential = false
    await nextTick()
    assert.equal(state.glassInteractive.value, false)
    assert.equal(state.pressedClass.value, '')
    props.disabled = false
    await nextTick()
    assert.equal(state.glassInteractive.value, true)
})

test('Web 卡片只跟踪主键鼠标和笔，离开、失焦和卸载时释放监听', async t => {
    const original = globalThis.window
    const blur = new Set()
    globalThis.window = {
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        addEventListener: (name, fn) => { if (name === 'blur') blur.add(fn) },
        removeEventListener: (name, fn) => { if (name === 'blur') blur.delete(fn) }
    }
    t.after(() => {
        if (original === undefined) delete globalThis.window
        else globalThis.window = original
    })
    const { state, props, events, unmount } = await mount(t, path, { ...base }, lifecycle, {}, new Set(['WEB', 'CARD_POINTER']))
    const { pointerDown, pointerChange } = state.press
    const p = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 18 }
    pointerDown({ ...p, pointerType: 'touch' })
    pointerDown({ ...p, button: 2 })
    pointerDown({ ...p, pointerType: 'pen', isPrimary: false })
    assert.equal(blur.size, 0)
    for (const cancel of [
        () => pointerChange({ ...p, type: 'pointermove', clientX: 18 }),
        () => pointerChange({ ...p, type: 'pointerup', clientY: 40 }),
        () => pointerChange({ ...p, type: 'pointerleave' }),
        () => pointerChange({ ...p, type: 'pointercancel' }),
        () => blur.forEach(fn => fn()),
        async () => { props.disabled = true; await nextTick(); props.disabled = false; await nextTick() }
    ]) {
        pointerDown(p)
        pointerChange({ ...p, type: 'pointerup', pointerId: 2 })
        assert.equal(blur.size, 1)
        assert.ok(state.pressedClass.value)
        await cancel()
        assert.equal(blur.size, 0)
        assert.equal(state.pressedClass.value, '')
        state.onClick(p)
        assert.deepEqual(events, [])
    }
    state.onClick({ detail: 0 })
    assert.deepEqual(events.splice(0), [['click']])
    pointerDown({ ...p, pointerType: 'pen' })
    pointerChange({ ...p, type: 'pointerup', pointerType: 'pen' })
    state.onClick({ ...p, pointerType: 'pen' })
    assert.deepEqual(events, [['click']])
    pointerDown(p)
    unmount()
    assert.equal(blur.size, 0)
})
