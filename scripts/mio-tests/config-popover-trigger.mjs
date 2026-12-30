import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock } from './motion-view.mjs'
import { loadComponent, mioSource } from './runtime.mjs'

const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
const { registerContext } = await import(mioSource('shared/mio/context-press.ts'))
const Trigger = await loadComponent(mioSource('components/mio-popover-trigger/mio-popover-trigger.uvue'), {
    onPageHide() {}, onPageShow() {}
})
const finger = { identifier: 1, screenX: 30, screenY: 100 }
const touch = { touches: [finger], changedTouches: [finger] }
const end = { touches: [], changedTouches: [finger] }

/** 两张卡共享同一宿主。模拟时钟独立于长按计时，降级时仍需按满 500ms。 */
function fixture(t, options = {}) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const { clock: fake, advance, frames } = frameClock()
    t.mock.method(clock, 'now', fake.now)
    t.mock.method(clock, 'subscribe', fake.subscribe)
    const pulses = [], opened = [], cancelled = [], prepared = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const popover = usePopover()
    popover.attach({
        prepare(request) { prepared.push(request); return true },
        open(request) { opened.push(request); request.setHidden(true); return true },
        cancel(request) { cancelled.push(request); request.setHidden(false) },
        close() {}
    })
    const app = ref(options), local = ref()
    const card = configNode(Trigger, { value: 'first', popover })
    const sibling = configNode(Trigger, { value: 'second', popover })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, card.render), sibling.render()], app)
    for (const node of [card, sibling]) {
        node.state.anchor.value = {
            async getBoundingClientRectAsync() { return { left: 8, top: 70, width: 200, height: 148 } }
        }
    }
    function tick(ms) {
        advance(ms)
        t.mock.timers.tick(ms)
    }
    return { card, sibling, app, local, popover, tick, frames, pulses, prepared, opened, cancelled }
}

test('PopoverTrigger 逐层继承平台、局部、应用配置，显式布尔值和撤销覆盖只影响当前卡', async t => {
    const { card, sibling, local, app, tick, frames, pulses, prepared, opened } =
        fixture(t, { disabled: true, motion: 'essential', haptic: false })
    const { state, props } = card
    local.value = { popoverTrigger: { disabled: true, motion: 'full', platform: { 'app-ios': { disabled: false } } } }
    await nextTick()
    sibling.state.onTouchStart(touch)
    tick(100)
    assert.equal(frames.size, 0)
    tick(400)
    await flush()
    sibling.state.onTouchEnd(end)
    sibling.state.onClick()
    assert.deepEqual(sibling.events, [['click', 'second']])
    assert.equal(prepared.length, 0)
    assert.equal(opened.length, 0)
    state.onTouchStart(touch)
    tick(100)
    assert.equal(frames.size, 1)
    tick(400)
    await flush()
    assert.equal(opened[0].scale, 1.07)
    assert.deepEqual(pulses, [])
    opened[0].setHidden(false)
    local.value = undefined
    Object.assign(props, { disabled: false, haptic: true })
    await nextTick()
    state.onTouchStart(touch)
    tick(100)
    assert.equal(frames.size, 0)
    tick(399)
    await flush()
    assert.equal(opened.length, 1)
    tick(1)
    await flush()
    assert.equal(opened[1].scale, 1)
    assert.deepEqual(pulses, ['light'])
    opened[1].setHidden(false)
    delete props.disabled
    delete props.haptic
    await nextTick()
    state.onTouchStart(touch)
    tick(500)
    await flush()
    state.onTouchEnd(end)
    state.onClick()
    assert.deepEqual(card.events, [['click', 'first']])
    assert.equal(opened.length, 2)
    app.value = { popoverTrigger: { motion: 'essential', haptic: true } }
    props.haptic = false
    await nextTick()
    state.onTouchStart(touch)
    tick(500)
    await flush()
    assert.equal(opened[2].scale, 1)
    assert.deepEqual(pulses, ['light'])
})

test('预排版中关闭动效和触感保持本次长按，禁用后只撤回自己的请求', async t => {
    const { card, local, tick, frames, pulses, prepared, opened, cancelled } = fixture(t)
    const { state } = card
    state.onTouchStart(touch)
    tick(100)
    tick(260)
    await flush()
    assert.ok(prepared[0].scale > 1)
    local.value = { popoverTrigger: { motion: 'essential', haptic: false } }
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(prepared[0].scale, 1)
    tick(140)
    await flush()
    assert.equal(opened[0], prepared[0])
    assert.equal(state.hidden.value, true)
    assert.deepEqual(pulses, [])
    local.value = { disabled: true }
    await nextTick()
    assert.equal(state.hidden.value, false)
    assert.deepEqual(cancelled, [opened[0]])
    local.value = {}
    await nextTick()
    state.onTouchStart(touch)
    tick(100)
    tick(260)
    await flush()
    local.value = { popoverTrigger: { disabled: true } }
    await nextTick()
    assert.equal(frames.size, 0)
    tick(140)
    await flush()
    state.onTouchEnd(end)
    state.onClick()
    assert.deepEqual(cancelled, prepared)
    assert.equal(opened.length, 1)
    assert.deepEqual(card.events, [])
    assert.deepEqual(pulses, [])
})

test('系统减少动态效果优先于实例 full，按住和回落均释放帧，恢复偏好不重播', async t => {
    const original = globalThis.matchMedia
    const listeners = new Set()
    const media = { matches: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) }
    globalThis.matchMedia = () => media
    t.after(() => {
        if (original) globalThis.matchMedia = original
        else delete globalThis.matchMedia
    })
    const { card, tick, frames, opened, pulses } = fixture(t, { motion: 'essential' })
    t.after(() => assert.equal(listeners.size, 0))
    assert.equal(listeners.size, 1)
    card.props.motion = 'full'
    await nextTick()
    const { state } = card
    for (const returning of [false, true]) {
        state.onTouchStart(touch)
        tick(100)
        tick(200)
        if (returning) state.onTouchEnd(end)
        assert.equal(frames.size, 1)
        media.matches = true
        listeners.forEach(fn => fn())
        assert.equal(frames.size, 0)
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
        media.matches = false
        listeners.forEach(fn => fn())
        assert.equal(frames.size, 0)
        tick(400)
        await flush()
        if (!returning) opened[0].setHidden(false)
    }
    assert.equal(opened.length, 1)
    assert.equal(opened[0].scale, 1)
    assert.deepEqual(pulses, ['light'])
})

test('iOS 原生手势只按最终 disabled 解绑和恢复，普通点击与自绘反馈互不干扰', async t => {
    const { card, local, popover, tick, frames, pulses, opened } = fixture(t)
    const attached = new Set(), starts = []
    t.after(registerContext(popover, element => {
        attached.add(element)
        return {
            start(item) { starts.push(item); return true },
            end() {},
            detach() { attached.delete(element) }
        }
    }))
    await nextTick()
    assert.equal(attached.size, 2)
    local.value = { popoverTrigger: { disabled: true } }
    await nextTick()
    assert.equal(attached.size, 1)
    for (const disabled of [undefined, false, undefined]) {
        card.props.disabled = disabled
        await nextTick()
        assert.equal(attached.has(card.state.anchor.value), disabled === false)
        card.state.onTouchStart(touch)
        tick(100)
        assert.equal(frames.size, 0)
        tick(400)
        await flush()
        card.state.onTouchEnd(end)
        card.state.onClick()
    }
    assert.equal(card.events.length, 3)
    assert.deepEqual(starts, ['first'])
    assert.deepEqual(pulses, [])
    assert.deepEqual(opened, [])
})

test('长按时长逐层覆盖和撤销，按下后改值只影响下一次，预排版与确认共用截止时刻', async t => {
    const { card, app, local, tick, prepared, opened, pulses } = fixture(t, { popoverTrigger: { holdDuration: 600 } })
    const { state, props } = card
    local.value = { popoverTrigger: { platform: { 'app-ios': { holdDuration: 700 } } } }
    props.holdDuration = 550
    for (const ms of [550, 700, 600, 500]) {
        await nextTick()
        const count = opened.length
        state.onTouchStart(touch)
        tick(100)
        if (ms === 550) delete props.holdDuration
        if (ms === 700) local.value = undefined
        if (ms === 600) app.value = {}
        await nextTick()
        tick(ms - 100 - 141)
        await flush()
        assert.equal(prepared.length, count)
        tick(1)
        await flush()
        assert.equal(prepared.length, count + 1)
        tick(139)
        await flush()
        assert.equal(opened.length, count)
        tick(1)
        await flush()
        assert.equal(opened.length, count + 1)
        assert.equal(opened[count], prepared[count])
        assert.equal(opened[count].scale, 1.07)
        assert.equal(pulses.length, opened.length)
        opened[count].setHidden(false)
    }
})
