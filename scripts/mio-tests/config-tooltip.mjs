import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock } from './motion-view.mjs'
import { loadComponent, mioSource } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))

/** 只模拟宿主和时钟，保留组件配置、定位以及 Motion 的实际提交路径。 */
async function fixture(t, config = {}, props = {}, bridge) {
    const time = frameClock()
    const original = uni.getWindowInfo
    uni.getWindowInfo = () => ({ windowWidth: 360, windowHeight: 750, screenHeight: 750 })
    t.after(() => { uni.getWindowInfo = original })
    const hooks = { scroll: 0, resize: 0 }
    const Tooltip = await loadComponent(mioSource('components/mio-tooltip/mio-tooltip.uvue'), {
        createMotion: () => createMotionEngine({}, bridge, time.clock),
        onPageHide() {}, onPageShow() {}, onPageScroll() { hooks.scroll++ }, onResize() { hooks.resize++ }
    })
    const app = ref(config)
    const local = ref()
    const item = configNode(Tooltip, { content: '提示', duration: 0, ...props })
    const sibling = configNode(Tooltip)
    mountConfigTree(t, () => [h(Provider, { config: local.value }, item.render), sibling.render()], app)
    assert.deepEqual(hooks, { scroll: 1, resize: 1 }, '同页提示共用一组页面监听')
    const { state } = item
    const node = { style: { setProperty(key, value) { this[key] = value } } }
    state.bubble.value = node
    state.anchor.value = { getBoundingClientRectAsync: () => ({ left: 120, top: 360, width: 40, height: 40 }) }
    state.frame.value = { getBoundingClientRectAsync() {
        const width = Math.min(120, parseFloat(state.position.value.maxWidth))
        return { left: 0, top: 0, width, height: width < 120 ? 48 : 30 }
    } }
    await flush()
    return { ...time, ...item, app, local, node, sibling: sibling.state }
}

test('Tooltip 打开时依次撤销实例、局部、平台和应用外观，不改兄弟也不重播', async t => {
    const { state, app, local, props, sibling, frames, events } = await fixture(t, {
        motion: 'essential', tooltip: { placement: 'bottom', offset: 16, maxWidth: 172, color: 'primary' }
    }, { visible: true })
    const primary = state.surfaceStyle.value.backgroundColor
    assert.equal(state.plan.value.rect.top, 416)
    assert.equal(state.tipStyle.value.color, primary)
    local.value = { tooltip: { placement: 'right', color: 'success', maxWidth: 96, platform: {
        'app-ios': { placement: 'top', offset: 4 }, web: { placement: 'left' }
    } } }
    await flush()
    assert.equal(state.plan.value.placement, 'top')
    assert.equal(state.plan.value.rect.top, 360 - 4 - 6 - 48)
    assert.equal(state.plan.value.body.width, 96)
    const success = state.tipStyle.value.color
    assert.notEqual(success, primary)
    assert.equal(sibling.position.value.maxWidth, '172px')
    assert.equal(sibling.surfaceStyle.value.backgroundColor, primary)
    Object.assign(props, { placement: 'bottom', arrow: false, offset: 0, color: '', maxWidth: 0 })
    await flush()
    assert.equal(state.tipStyle.value, null)
    assert.equal(state.plan.value.rect.top, 400)
    assert.equal(state.plan.value.body.height, 30)
    assert.equal(state.position.value.maxWidth, '240px')
    const contrast = state.surfaceStyle.value.backgroundColor
    assert.notEqual(contrast, primary)
    assert.notEqual(contrast, success)
    for (const key of ['placement', 'arrow', 'offset', 'color', 'maxWidth']) delete props[key]
    await flush()
    assert.equal(state.tipStyle.value.color, success)
    assert.equal(state.plan.value.rect.top, 302)
    delete local.value.tooltip.platform
    await flush()
    assert.equal(state.plan.value.placement, 'right')
    assert.equal(state.plan.value.rect.left, 176)
    local.value = undefined
    await flush()
    assert.equal(state.plan.value.rect.top, 416)
    assert.equal(state.tipStyle.value.color, primary)
    app.value = {}
    await flush()
    assert.equal(state.plan.value.rect.top, 316)
    assert.equal(state.tipStyle.value.color, contrast)
    assert.equal(state.position.value.maxWidth, '240px')
    assert.equal(frames.size, 0)
    assert.deepEqual(events.filter(([name]) => name !== 'layout'), [['show']])
})

test('Tooltip 局部和实例可以解除全局禁用，撤销后清掉本地意图与关闭计时', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { app, local, props, state, sibling, events, frames } = await fixture(t, { disabled: true }, { duration: 300 })
    state.click()
    assert.deepEqual(events, [])
    local.value = { tooltip: { disabled: false } }
    await flush()
    assert.equal(sibling.disabled.value, true)
    state.click()
    await flush()
    assert.equal(frames.size, 1)
    local.value = undefined
    await flush()
    assert.equal(state.rendered.value, false)
    assert.equal(frames.size, 0)
    props.disabled = false
    await flush()
    assert.equal(state.shown.value, false)
    state.click()
    await flush()
    assert.equal(state.shown.value, true)
    delete props.disabled
    await flush()
    app.value = {}
    await flush()
    t.mock.timers.tick(500)
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events.map(([name]) => name), ['update:visible', 'show', 'layout', 'hide',
        'update:visible', 'show', 'layout', 'hide'])
})

test('Tooltip 必要动效在显隐途中即时生效，animated=false 始终优先', async t => {
    const { app, local, props, node, state, frames, events } = await fixture(t, { motion: 'essential' }, { visible: true })
    assert.equal(state.shown.value, true)
    assert.equal(frames.size, 0)
    local.value = { motion: 'full' }
    await flush()
    assert.equal(frames.size, 0)
    props.visible = false
    await flush()
    assert.equal(frames.size, 1)
    local.value = undefined
    await flush()
    assert.equal(state.rendered.value, false)
    assert.equal(frames.size, 0)
    app.value.tooltip = { motion: 'full' }
    props.visible = true
    await flush()
    assert.equal(frames.size, 1)
    delete app.value.tooltip
    await flush()
    assert.equal(node.style.opacity, '1')
    assert.equal(frames.size, 0)
    Object.assign(props, { motion: 'full', animated: false, visible: false })
    await flush()
    assert.equal(state.rendered.value, false)
    assert.equal(frames.size, 0)
    assert.deepEqual(events.map(([name]) => name), ['show', 'layout', 'hide', 'show', 'layout', 'hide'])
})

for (const path of ['ios', 'android', 'harmony']) {
    test('Tooltip ' + path + ' 只提交气泡节点，刷新率在下次起播生效，忽略中断和卸载后的原生通知', async t => {
        const nodes = [], plans = [], stopped = []
        const bridge = createBridge({
            prepareMotionNode(_, node) { nodes.push(node); return true },
            playMotion(id, json, done) { plans.push({ id, ...JSON.parse(json), done }); return true },
            stopMotion(id) { stopped.push(id) }
        }, path)
        const { props, events, app, frames, node, advance } = await fixture(t, {
            frameRate: 'system', tooltip: { frameRate: 'maximum' }
        }, { visible: true }, bridge)
        assert.equal(plans[0].duration, 240)
        assert.equal(plans[0].preferHighFrameRate, true)
        assert.equal(frames.size, 0)
        advance(80)
        delete app.value.tooltip.frameRate
        props.color = 'primary'
        await flush()
        assert.equal(plans.length, 1)
        props.visible = false
        await flush()
        assert.equal(plans[1].duration, 120)
        assert.equal(plans[1].preferHighFrameRate, false)
        advance(65)
        props.frameRate = 'maximum'
        props.visible = true
        await flush()
        assert.equal(plans[2].preferHighFrameRate, true)
        assert.deepEqual(nodes, [node, node, node])
        assert.deepEqual(stopped, [plans[0].id, plans[1].id])
        plans[0].done('')
        plans[1].done('')
        plans[2].done('')
        assert.equal(node.style.opacity, '1')
        props.visible = false
        await flush()
        t.after(() => {
            assert.equal(stopped.at(-1), plans[3].id)
            plans[3].done('')
            assert.deepEqual(events.map(([name]) => name), ['show', 'layout'])
            assert.equal(frames.size, 0)
        })
    })
}
