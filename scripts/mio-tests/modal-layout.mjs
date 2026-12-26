import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { mount } from './runtime.mjs'

/** 模拟切页后窗口尺寸已经变化，共享尺寸仍是初始值。 */
async function mounted(t, props = {}) {
    const win = { windowWidth: 390, windowHeight: 844, screenHeight: 844 }
    const events = ref(0)
    const config = ref({})
    const component = await view('mio-modal/mio-modal', {
        uni: { getWindowInfo: () => ({ ...win }) }, WIDE_MIN: 600,
        useFormFactor: () => ({ width: ref(390), height: ref(844), events }),
        useBackManager() {}, useMioTheme: () => ({ isDark: false })
    })
    const item = configNode(component, { visible: true, ...props })
    mountConfigTree(t, () => h(Provider, { config: config.value }, item.render))
    return { ...item, config, resize(info) { Object.assign(win, info); events.value++ } }
}

test('自动排布按当前面板、安全区和 Button 的实际字号预留内距', async t => {
    const { state, props, config, resize } = await mounted(t, { confirmText: '确认并提交' })
    assert.deepEqual(state.actions.value, ['cancel', 'confirm'])
    resize({ windowWidth: 320 })
    assert.match(state.panelStyle.value, /^width:272px/)
    assert.equal(state.verticalButtons.value, true)
    resize({ windowWidth: 390, safeAreaInsets: { left: 35, right: 35 } })
    assert.equal(state.verticalButtons.value, true)
    resize({ safeAreaInsets: {} })
    assert.equal(state.verticalButtons.value, false)
    props.width = 296
    await nextTick()
    assert.equal(state.verticalButtons.value, true)
    config.value = { button: { size: 'small' } }
    await nextTick()
    assert.equal(state.verticalButtons.value, false)
    props.width = undefined
    props.confirmText = '确认并且提交'
    await nextTick()
    assert.equal(state.verticalButtons.value, false)
    config.value = { size: 'large' }
    await nextTick()
    assert.equal(state.verticalButtons.value, true)
    assert.deepEqual(state.actions.value, ['confirm', 'cancel'])
})

test('横屏只有一侧有刘海时，面板仍对齐屏幕横向中点且不进入安全区外', async t => {
    const { state, resize } = await mounted(t, { width: 844 })
    for (const safeAreaInsets of [{ left: 44, right: 0 }, { left: 0, right: 44 }]) {
        resize({ windowWidth: 844, windowHeight: 390, screenHeight: 390, safeAreaInsets })
        assert.match(state.layerStyle.value, /padding-left:68px;padding-right:68px/)
        assert.equal(state.panelWidth.value, 708)
    }
})

test('自动排布识别长文案、宽字母和换行，强制横排、竖排和单按钮仍可控', async t => {
    const { state, props } = await mounted(t)
    for (const label of ['确认并继续编辑', 'WWWWWWWW', '确定\n提交']) {
        props.cancelText = label
        await nextTick()
        assert.equal(state.verticalButtons.value, true, label)
    }
    props.buttonLayout = 'horizontal'
    await nextTick()
    assert.equal(state.verticalButtons.value, false)
    props.buttonLayout = 'vertical'
    props.reverseButtons = true
    await nextTick()
    assert.deepEqual(state.actions.value, ['cancel', 'confirm'])
    props.buttonLayout = 'auto'
    props.showCancel = false
    await nextTick()
    assert.deepEqual(state.actions.value, ['confirm'])
    assert.equal(state.verticalButtons.value, false)
})

test('Modal 局部配置、平台覆盖、显式 false 和撤销均更新实际按钮与动效', async t => {
    const { state, props, config } = await mounted(t)
    const snapshot = () => [state.actions.value, state.verticalButtons.value, state.resolvedVariant.value, state.resolvedMotion.value]
    const defaults = [['cancel', 'confirm'], false, 'primary', undefined]
    assert.deepEqual(snapshot(), defaults)
    config.value = {
        motion: 'essential',
        modal: { buttonLayout: 'vertical', reverseButtons: true, platform: { 'app-ios': { confirmVariant: 'danger' } } }
    }
    await nextTick()
    const inherited = [['cancel', 'confirm'], true, 'danger', 'essential']
    assert.deepEqual(snapshot(), inherited)
    Object.assign(props, { reverseButtons: false, confirmVariant: 'primary', motion: 'full' })
    await nextTick()
    assert.deepEqual(snapshot(), [['confirm', 'cancel'], true, 'primary', 'full'])
    Object.assign(props, { buttonLayout: 'horizontal', reverseButtons: true })
    await nextTick()
    assert.deepEqual(snapshot(), [['confirm', 'cancel'], false, 'primary', 'full'])
    for (const key of ['buttonLayout', 'reverseButtons', 'confirmVariant', 'motion']) delete props[key]
    await nextTick()
    assert.deepEqual(snapshot(), inherited)
    config.value = {}
    await nextTick()
    assert.deepEqual(snapshot(), defaults)
})

test('自动双按钮只在自定义外壳上读布局宽度，撤销内距后恢复横排', async t => {
    const { state, props } = await mounted(t, { confirmText: '确认并且提交' })
    const width = t.mock.fn(() => 270)
    state.actionsEl.value = { get offsetWidth() { return width() } }
    await nextTick()
    assert.equal(width.mock.callCount(), 0)
    assert.equal(state.verticalButtons.value, false)
    props.rootClass = 'padded'
    await nextTick()
    assert.equal(width.mock.callCount(), 1)
    assert.equal(state.verticalButtons.value, true)
    props.rootClass = undefined
    await nextTick()
    assert.equal(state.verticalButtons.value, false)
    props.rootStyle = { padding: '16px' }
    props.buttonLayout = 'horizontal'
    await nextTick()
    assert.equal(width.mock.callCount(), 1)
    assert.equal(state.verticalButtons.value, false)
    props.buttonLayout = 'auto'
    await nextTick()
    assert.equal(state.verticalButtons.value, true)
    width.mock.mockImplementation(() => 302)
    props.rootStyle.padding = '0px'
    await nextTick()
    assert.equal(state.verticalButtons.value, false)
})

test('标题和正文在同一滚动区，操作栏固定。插槽与默认按钮共用确认色和加载保护', async t => {
    const config = ref({ modal: { confirmVariant: 'danger', motion: 'essential' } })
    const loading = ref(false), visible = ref(true), custom = ref(true)
    const confirm = t.mock.fn(), closed = t.mock.fn()
    const { find, frames, advance } = await mountMotionView(t, async transition => {
        const Modal = await view('mio-modal/mio-modal', {
            uni: { getWindowInfo: () => ({ windowHeight: 320, windowWidth: 320, screenHeight: 320 }) },
            useFormFactor: () => ({ events: ref(0) }), WIDE_MIN: 600,
            useBackManager() {}, useMioTheme: () => ({ isDark: false })
        }, { 'mio-motion-transition': transition })
        return { render: () => h(Provider, { config: config.value }, () => h(Modal, {
            visible: visible.value, title: '较长的标题'.repeat(20), content: '正文'.repeat(50),
            showCancel: false, confirmLoading: loading.value, onConfirm: confirm, onClosed: closed
        }, custom.value ? { footer: props => h('custom-footer', props) } : {})) }
    })
    await advance(1)
    const scroll = find('mio-modal-scroll')
    assert.equal(scroll.tag, 'scroll-view')
    assert.equal(find('mio-modal-heading').parent, scroll)
    assert.equal(find('mio-modal-body').parent, scroll)
    assert.equal(find('mio-modal-footer').parent, scroll.parent)
    assert.equal(find('mio-mask').motion, 'essential')
    assert.equal(frames.size, 0)
    const footer = find('custom-footer')
    assert.equal(footer.confirmVariant, 'danger')
    footer.confirm()
    loading.value = true
    await nextTick()
    assert.equal(footer.confirmLoading, true)
    footer.confirm()
    assert.equal(confirm.mock.callCount(), 1)
    custom.value = false
    await nextTick()
    assert.equal(find('mio-button').color, 'danger')
    assert.equal(find('mio-button').loading, true)
    config.value = { modal: { motion: 'full' } }
    await nextTick()
    assert.equal(find('mio-button').color, 'primary')
    visible.value = false
    await advance(1)
    assert.equal(frames.size, 1)
    config.value = { motion: 'essential' }
    await advance(1)
    assert.equal(find('mio-modal-layer'), null)
    assert.equal(closed.mock.callCount(), 1)
    assert.equal(frames.size, 0)
})

test('微信只在入场落位后量自定义操作栏，旧的异步宽度不会覆盖新布局', async t => {
    const first = Promise.withResolvers(), last = Promise.withResolvers()
    const read = t.mock.fn(() => first.promise)
    const { state, props } = await mount(t, 'modal', {
        visible: true, rootClass: 'padded', confirmText: '确认并且提交'
    }, {
        uni: { getWindowInfo: () => ({ windowHeight: 844, windowWidth: 390, screenHeight: 844 }) },
        useFormFactor: () => ({ events: ref(0) }), WIDE_MIN: 600,
        useBackManager() {}, useMioTheme: () => ({ isDark: false })
    }, {}, new Set(['MP-WEIXIN']))
    state.actionsEl.value = { getBoundingClientRectAsync: read }
    state.onEnter()
    await nextTick()
    assert.equal(read.mock.callCount(), 0)
    state.finishEnter()
    await nextTick()
    assert.equal(read.mock.callCount(), 1)
    read.mock.mockImplementation(() => last.promise)
    props.rootClass = 'wider-padding'
    await nextTick()
    assert.equal(read.mock.callCount(), 2)
    last.resolve({ width: 270 })
    await last.promise
    await nextTick()
    assert.equal(state.verticalButtons.value, true)
    first.resolve({ width: 302 })
    await first.promise
    await nextTick()
    assert.equal(state.verticalButtons.value, true)
})
