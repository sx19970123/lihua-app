import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const Button = await view('mio-button/mio-button', {
    onPageHide() {}, onPageShow() {}, useMioTheme: () => ({ isDark: false })
})

function button(input = {}) {
    return configNode(Button, { text: '确认', ...input })
}

/** 读取样式、布局及交互实际使用的值，避免只验证配置读取器。 */
function snapshot({ state }) {
    return [state.buttonClass.value[0], state.buttonClass.value.includes('mio-button-round'),
        state.blocked.value, state.opticalLayout.value, state.color.value]
}

test('Button 无配置保留中档尺度、预设配色和光学内距，显式尺寸同步图标与倒计时', async t => {
    const item = button({ type: 'default', icon: 'star' })
    mountConfigTree(t, item.render)
    const { state, props } = item
    assert.deepEqual(snapshot(item), ['mio-button-medium', false, false, true, 'secondary'])
    assert.notEqual(state.pillStyle.value, '')
    props.type = 'primary'
    for (const [size, icon, font, line, suffix] of [
        ['small', 16, '13px', '17px', '-small'], ['large', 20, '17px', '22px', '-large'],
        ['medium', 18, '15px', '20px', '']
    ]) {
        props.size = size
        await nextTick()
        assert.equal(state.iconSize.value, icon)
        assert.equal(state.iconOnlyClass.value, 'mio-button-icon-only mio-button-icon-' + size)
        assert.equal(state.iconLineClass.value, 'mio-button-icon-line' + suffix)
        assert.equal(state.countStyle.value.fontSize, font)
        assert.equal(state.countStyle.value.lineHeight, line)
        assert.equal(state.color.value, 'primary')
    }
})

test('Button 应用、组件平台覆盖、两层 Provider 与兄弟按钮按字段独立更新', async t => {
    const app = ref({ size: 'small', round: false, button: { color: 'success', opticalAlignment: false,
        platform: { app: { size: 'medium' }, 'app-ios': { size: 'large', round: true } } } })
    const outer = reactive({ size: 'small', disabled: true })
    const inner = ref({ button: { size: 'medium', round: false, disabled: false, color: '', opticalAlignment: true } })
    const a = button(), b = button()
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: outer }, () => h(Provider, { config: inner.value }, a.render)), b.render()
    ]), app)
    assert.deepEqual(snapshot(a), ['mio-button-medium', false, false, true, ''])
    assert.deepEqual(snapshot(b), ['mio-button-large', true, false, false, 'success'])
    assert.equal(b.state.pillStyle.value, '')
    inner.value.button.size = undefined
    delete inner.value.button.round
    assert.deepEqual(snapshot(a), ['mio-button-small', true, false, true, ''])
    inner.value = { button: { color: 'danger' } }
    await nextTick()
    assert.deepEqual(snapshot(a), ['mio-button-small', true, true, false, 'danger'])
    inner.value = undefined
    await nextTick()
    assert.deepEqual(snapshot(a), ['mio-button-small', true, true, false, 'success'])
    assert.deepEqual(snapshot(b), ['mio-button-large', true, false, false, 'success'])
    app.value = undefined
    assert.deepEqual(snapshot(a), ['mio-button-small', false, true, true, 'primary'])
    assert.deepEqual(snapshot(b), ['mio-button-medium', false, false, true, 'primary'])
})

test('Button 显式 false、空色及旧尺寸短路配置读取，撤销后恢复继承和按字段缓存', async t => {
    let reads = 0
    const defaults = reactive({ size: 'large', round: true, disabled: true, opticalAlignment: true, color: 'success' })
    const item = button({ size: 'default', round: false, disabled: false, color: '', opticalAlignment: false })
    mountConfigTree(t, item.render, { get button() { reads++; return defaults } })
    assert.deepEqual(snapshot(item), ['mio-button-medium', false, false, false, ''])
    item.props.size = 'other'
    await nextTick()
    assert.equal(item.state.iconSize.value, 18)
    assert.equal(reads, 0)
    for (const field of Object.keys(defaults)) delete item.props[field]
    await nextTick()
    assert.deepEqual(snapshot(item), ['mio-button-large', true, true, true, 'success'])
    const count = reads
    defaults.color = 'warning'
    assert.deepEqual(snapshot(item), ['mio-button-large', true, true, true, 'warning'])
    assert.equal(reads, count + 1)
})

test('Button 按压跟随外壳形状和配置底色，恢复预设时保留光学布局限制', async t => {
    const config = reactive({ round: true, button: { color: 'success', opticalAlignment: true } })
    const item = button({ type: 'default', variant: 'solid' })
    mountConfigTree(t, item.render, config)
    const { state, props } = item
    const round = () => state.buttonClass.value.includes('mio-button-round')
    assert.equal(round(), true)
    const success = state.fillStyle.value
    assert.equal('background-color:' + state.appearanceStyle.pressBackground(), success)
    props.color = 'danger'
    props.round = false
    props.block = true
    await nextTick()
    assert.equal(round(), false)
    assert.equal('background-color:' + state.appearanceStyle.pressBackground(), state.fillStyle.value)
    assert.notEqual(state.fillStyle.value, success)
    assert.equal(state.pillStyle.value, '')
    Object.assign(props, { color: undefined, round: undefined, block: false })
    await nextTick()
    assert.equal(round(), true)
    assert.equal(state.fillStyle.value, success)
    assert.notEqual(state.pillStyle.value, '')
    config.button.color = undefined
    assert.equal(state.color.value, 'secondary')
    props.variant = 'link'
    await nextTick()
    assert.equal(state.pillStyle.value, '')
})

test('Button 动态禁用取消按压，显式放行仍受 loading 和倒计时约束', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
    const app = reactive({ disabled: false })
    const item = button()
    mountConfigTree(t, item.render, app)
    const { state, props, events } = item
    const touch = { identifier: 1, screenX: 1, screenY: 1 }
    state.onTouchStart({ touches: [touch], changedTouches: [touch] })
    assert.equal(state.surfacePressed.value, true)
    app.disabled = true
    await nextTick()
    assert.equal(state.pressed.value, false)
    state.onClick('disabled')
    props.disabled = false
    await nextTick()
    state.onClick('allowed')
    props.loading = true
    await nextTick()
    state.onClick('loading')
    props.loading = false
    props.countdown = { deadline: 12000 }
    await nextTick()
    state.onClick('cooling')
    t.mock.timers.tick(1000)
    app.disabled = false
    app.disabled = true
    delete props.disabled
    await nextTick()
    t.mock.timers.tick(1000)
    state.onClick('still-disabled')
    app.disabled = false
    state.onClick('ready')
    assert.deepEqual(events, [['click', 'allowed'], ['countdown-finish'], ['click', 'ready']])
})

test('禁用普通按钮时保留 Modal 的唯一确认入口，加载期间仍拦截确认', async t => {
    const config = ref({ disabled: true })
    const loading = ref(false)
    const confirm = t.mock.fn()
    const { find, advance } = await mountMotionView(t, async transition => {
        const Modal = await view('mio-modal/mio-modal', {
            uni: { getWindowInfo: () => ({ screenHeight: 844 }) },
            WIDE_MIN: 600, useFormFactor: () => ({ width: ref(390), height: ref(844), events: ref(0) }),
            useBackManager() {}, useMioTheme: () => ({ isDark: false })
        }, { 'mio-motion-transition': transition, 'mio-button': Button })
        return { render: () => h(Provider, { config: config.value }, () => [
            h(Button, { text: '普通按钮' }),
            h(Modal, { visible: true, showCancel: false, confirmLoading: loading.value, onConfirm: confirm })
        ]) }
    })
    await advance(400)
    const ordinary = find('button')
    const action = find('button', find('mio-modal-actions'))
    for (const options of [{ disabled: true }, { button: { disabled: true } }]) {
        config.value = options
        await nextTick()
        assert.equal(ordinary.disabled, true)
        assert.equal(action.disabled, false)
        action.onClick({})
        loading.value = true
        await nextTick()
        assert.equal(action.disabled, true)
        action.onClick({})
        loading.value = false
    }
    await nextTick()
    assert.equal(action.disabled, false)
    assert.equal(confirm.mock.callCount(), 2)
})

test('Sheet 内置关闭按钮不继承禁用，仍遵守 closable', async t => {
    const close = t.mock.fn()
    const closable = ref(true)
    const config = ref({ disabled: true })
    // 固定为已挂载的标题栏，保留 Sheet 的插槽、关闭按钮显示条件和真实点击路径。
    const Sheet = await view('mio-sheet/mio-sheet', {
        useFormFactor() {}, useBackManager() {}, resolveForm() {}, watchSheetWindow: () => () => {},
        createSheetControls: () => ({}), createSheetSurface: () => ({ glassSurface: { enabled: false } }),
        createSheetVisibility: () => ({ mount() {}, dispose() {} }),
        supportsSheetCorner: () => false, createSheetCorner: () => ({ mainEl: ref(null), mainStyle: ref({}), clear() {} }),
        createSheetContext: props => ({
            props, formProps: props, stackEntry: { backBehavior() {} },
            mounted: ref(true), showHeader: ref(true), preparingPeek: ref(false), maskEl: ref(null),
            stackCovered: ref(false), stackTouchBlocked: ref(false), stackTop: ref(null),
            stackScale: ref(1), panelScaleY: ref(1), panelOffset: ref(0), canDrag: ref(false),
            autoFit: ref(false), shown: ref(true), panelTop: ref(0), panelH: ref(400),
            win: ref(null), form: ref(null), customCorners: ref(false), anchors: { values: ref([]) },
            gesture: { scroll: { contentStyle: ref({}) }, onTouchMove() {} },
            platform: { panelEl: ref(null) },
            layout: { refresh() {} }, content: { afterUpdate() {}, dispose() {} },
            motion: { close, dispose() {} }
        })
    }, { 'mio-button': Button })
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Provider, { config: config.value }, () =>
            h(Sheet, { visible: true, closable: closable.value, overlay: false, draggable: false }))
    }))
    for (const options of [{ disabled: true }, { button: { disabled: true } }]) {
        config.value = options
        await nextTick()
        assert.equal(find('button').disabled, false)
        find('button').onClick({})
    }
    assert.equal(close.mock.callCount(), 2)
    closable.value = false
    await nextTick()
    assert.equal(find('button'), null)
})
