import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, shallowRef } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const Circle = await loadComponent(mioSource('components/mio-progress-circle/mio-progress-circle.uvue'), {
    createMotion: () => assert.fail('静态配置不需要播放器'), useMioTheme: () => ({ isDark: false }), onPageShow() {}, onPageHide() {}
})
const { lightPalette, resolveColors } = await import(mioSource('utils/mio/components/color.ts'))
const { MIO_ON_COLOR } = await import(mioSource('utils/mio/tokens.ts'))

test('圆环逐层撤销实例、局部、平台和应用设置，公共尺寸不接管自适应外径', async t => {
    const app = shallowRef({
        size: 'large', motion: 'essential',
        progressCircle: { variant: 'sector', color: 'danger', showValue: true,
            platform: { app: { color: 'purple' }, 'app-ios': { color: 'success' } } }
    })
    const local = shallowRef({ motion: 'full', progressCircle: { variant: 'ring', showValue: false, trackColor: '#123456' } })
    const item = configNode(Circle, { value: 26, max: 200 })
    const sibling = configNode(Circle, { value: 55 })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, item.render), sibling.render()], app)
    const state = item.state
    assert.equal(state.metrics.value.diameter, 48)
    assert.equal(state.ring.value, true)
    assert.equal(state.full.value, true)
    assert.equal(state.label.value, '')
    assert.equal(state.colors.value.color, lightPalette.success)
    assert.equal(state.colors.value.trackColor, resolveColors('#123456', false).base)
    assert.equal(sibling.state.ring.value, false)
    assert.equal(sibling.state.full.value, false)
    Object.assign(item.props, { color: '', trackColor: '', motion: 'essential', showValue: true })
    await nextTick()
    assert.equal(state.label.value, '13%')
    assert.equal(state.full.value, false)
    assert.equal(state.colors.value.color, lightPalette.primary)
    assert.equal(state.colors.value.trackColor, lightPalette.secondaryActiveBg)
    for (const name of ['color', 'trackColor', 'motion', 'showValue']) delete item.props[name]
    await nextTick()
    assert.equal(state.full.value, true)
    assert.equal(state.label.value, '')
    assert.equal(state.colors.value.trackColor, resolveColors('#123456', false).base)
    local.value = undefined
    await nextTick()
    assert.equal(state.ring.value, false)
    assert.equal(state.full.value, false)
    assert.equal(state.colors.value.trackColor, lightPalette.success)
    app.value = undefined
    await nextTick()
    assert.equal(state.full.value, true)
    assert.equal(state.ring.value, true)
    assert.equal(state.label.value, '13%')
    assert.equal(state.colors.value.color, lightPalette.primary)
    assert.equal(sibling.state.label.value, '55%')
})

test('图上遮罩保留白色，显式颜色和失败状态优先。切换形态同步短边、线宽与环心', async t => {
    const app = shallowRef({ progressCircle: { variant: 'sector', color: 'purple', trackColor: 'warning', showValue: true } })
    const image = configNode(Circle, { mask: true, value: 75 }, { default: () => [] })
    const center = configNode(Circle, { value: 10 }, { center: () => [] })
    mountConfigTree(t, () => [image.render(), center.render()], app)
    const state = image.state
    state.root.value = { getBoundingClientRectAsync: async () => ({ width: 160, height: 100, left: 0, top: 0 }) }
    await flush()
    assert.equal(state.metrics.value.diameter, 40)
    assert.equal(state.metrics.value.stroke, 2)
    assert.equal(state.colors.value.color, MIO_ON_COLOR)
    assert.equal(state.colors.value.trackColor, MIO_ON_COLOR)
    assert.equal(center.state.ring.value, true)
    center.props.variant = 'sector'
    Object.assign(image.props, { color: 'success', variant: 'ring' })
    await nextTick()
    assert.equal(center.state.ring.value, false)
    assert.equal(state.colors.value.color, lightPalette.success)
    assert.equal(state.metrics.value.diameter, 50)
    assert.equal(state.metrics.value.stroke, 4.5)
    assert.equal(state.label.value, '75%')
    image.props.showValue = false
    await nextTick()
    assert.equal(state.label.value, '')
    Object.assign(image.props, { phase: 'failed', status: 'success' })
    await nextTick()
    assert.equal(state.colors.value.icon, 'close')
    assert.equal(state.colors.value.color, lightPalette.danger)
    for (const key of ['phase', 'status', 'color', 'variant', 'showValue']) delete image.props[key]
    delete center.props.variant
    await nextTick()
    assert.equal(state.metrics.value.diameter, 40)
    assert.equal(state.colors.value.color, MIO_ON_COLOR)
    assert.equal(center.state.ring.value, true)
    app.value = undefined
    await nextTick()
    assert.equal(state.metrics.value.diameter, 50)
    assert.equal(state.label.value, '')
})

test('上传示例支持暂停续传、点图换源、失败重试、退场中换图和离页恢复', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const page = {}
    const { state, unmount } = await mount(t, 'pages/component/progress-circle.uvue', {}, {
        onShow(fn) { page.show = fn }, onHide(fn) { page.hide = fn }
    })
    const { toggleUpload, replaceImage, changePreview, images, uploaded, phase, action, motion, uploadConfig } = state
    const tick = ms => t.mock.timers.tick(ms)
    const initial = images.value.slice()
    assert.equal(uploadConfig.value.progressCircle.variant, 'sector')
    motion.value = 'essential'
    assert.equal(uploadConfig.value.progressCircle.motion, 'essential')
    toggleUpload()
    assert.equal(phase.value, 'preparing')
    tick(1500 + 1030)
    assert.equal(action.value, '暂停上传')
    toggleUpload()
    assert.equal(phase.value, 'paused')
    assert.equal(uploaded.value, 25)
    tick(8000)
    assert.equal(action.value, '继续上传')
    toggleUpload()
    tick(2969)
    assert.equal(phase.value, 'running')
    tick(1)
    assert.equal(phase.value, 'finishing')
    changePreview()
    assert.equal(phase.value, 'failed')
    assert.equal(uploaded.value, 100)
    toggleUpload()
    tick(3500)
    assert.equal(uploaded.value, 50)
    replaceImage(1)
    assert.notEqual(images.value[1], initial[1])
    assert.equal(images.value[2], initial[2])
    assert.equal(phase.value, 'preparing')
    assert.equal(uploaded.value, 0)
    tick(7000)
    assert.equal(phase.value, 'completed')
    tick(100)
    replaceImage(2)
    assert.notEqual(images.value[2], initial[2])
    assert.equal(phase.value, 'preparing')
    page.hide()
    tick(5600)
    assert.equal(phase.value, 'preparing')
    page.show()
    assert.equal(phase.value, 'finishing')
    unmount()
    tick(9000)
    assert.equal(phase.value, 'finishing')
})
