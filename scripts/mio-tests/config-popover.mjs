import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, ref, shallowRef } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock } from './motion-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
const Popover = await loadComponent(mioSource('components/mio-popover/mio-popover.uvue'), {
    onPageHide() {}, onPageShow() {}, useBackManager() {}, useFormFactor: () => ({ events: ref(0) })
})

/** 每个用例只替换 Motion 时钟，轨道、完成、撤销与响应式监听保留真实实现。 */
function popoverClock(t) {
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return time
}

/** 内容宽度来自实际样式。320px 窗口两侧各留 8px，外壳两侧各有 2px 描边。 */
function geometry(t, state) {
    const original = uni.getWindowInfo
    uni.getWindowInfo = () => ({ screenHeight: 640 })
    t.after(() => { uni.getWindowInfo = original })
    const anchor = { left: 24, top: 80, width: 44, height: 44 }
    const layer = { left: 0, top: 0, width: 320, height: 640 }
    const style = {}
    for (const key of ['anchor', 'layer', 'frame', 'viewport', 'body', 'preview', 'dragEl']) {
        state[key].value = {
            async getBoundingClientRectAsync() {
                if (key === 'anchor' || key === 'preview') return anchor
                if (key === 'viewport') return { ...layer, width: 316 }
                if (key === 'body') return { ...layer, width: parseFloat(state.contentBounds.value.width ?? '152'), height: 104 }
                return layer
            },
            style: { setProperty(name, value) { style[key + '.' + name] = value } }
        }
    }
    return { anchor, style }
}

test('Popover 同次打开逐层覆盖和撤销宽度，显式零恢复自适应，兄弟保持应用偏好', async t => {
    const { frames, advance } = popoverClock(t)
    const app = ref({ popover: { contentWidth: 232, motion: 'essential' } })
    const local = ref()
    const panel = configNode(Popover)
    const sibling = configNode(Popover)
    mountConfigTree(t, () => [h(Provider, { config: local.value }, panel.render), sibling.render()], app)
    const { state, props } = panel
    geometry(t, state)
    state.open()
    await flush()
    assert.equal(state.phase.value, 'open')
    assert.equal(frames.size, 0)
    async function width(expected) {
        await flush()
        assert.equal(state.ctx.placement.value.width, expected + 4)
    }
    await width(232)
    local.value = { popover: { contentWidth: 270, platform: { 'app-ios': { contentWidth: 256 } } }, motion: 'full' }
    await width(256)
    assert.equal(sibling.state.contentBounds.value.width, '232px')
    props.contentWidth = 390
    await width(300)
    for (const value of [0, -1, Infinity, NaN]) {
        props.contentWidth = value
        await width(152)
    }
    delete props.contentWidth
    await width(256)
    state.close()
    assert.equal(frames.size, 1)
    advance(40)
    local.value = undefined
    await nextTick()
    assert.equal(state.phase.value, 'hidden')
    assert.equal(frames.size, 0)
    state.open()
    await width(232)
    app.value = {}
    await width(152)
    assert.equal(state.phase.value, 'open')
    state.close()
    assert.equal(frames.size, 1)
    advance(110)
    assert.equal(frames.size, 0)
})

test('Popover 逐层继承和撤销入场时长与回弹，显式 false 和 0 生效，退场时长不变', async t => {
    const { advance, frames } = popoverClock(t)
    const app = ref({})
    const local = ref()
    const panel = configNode(Popover)
    mountConfigTree(t, () => h(Provider, { config: local.value }, panel.render), app)
    const { state, props } = panel
    const { style } = geometry(t, state)

    async function check(duration, elastic) {
        await nextTick()
        state.open()
        await flush()
        if (duration > 0) {
            // 以默认回弹峰值的相对时间取样。关闭回弹后应持续展开，避免到顶后停等。
            const sample = duration * 160 / 250
            advance(sample)
            const scale = Number(style['frame.transform'].slice(6, -1))
            if (elastic) assert.equal(scale, 1.027)
            else assert.ok(scale > 0.37 && scale < 1)
            advance(duration - sample - 1)
            assert.equal(state.phase.value, 'entering')
            advance(1)
        }
        assert.equal(state.phase.value, 'open')
        assert.equal(style['frame.transform'], 'scale(1)')
        assert.equal(style['body.opacity'], '1')
        assert.equal(frames.size, 0)
        state.close()
        advance(109)
        assert.equal(state.phase.value, 'leaving')
        advance(1)
        assert.equal(state.phase.value, 'hidden')
    }

    await check(250, true)
    app.value = { popover: { elastic: false, duration: 300 } }
    await check(300, false)
    local.value = { popover: { duration: 200, platform: { 'app-ios': { elastic: true } } } }
    await check(200, true)
    props.elastic = false
    props.duration = 125
    await check(125, false)
    props.duration = 0
    await check(0)
    delete props.duration
    delete props.elastic
    await check(200, true)
    local.value = { popover: { duration: 0 } }
    await check(0)
    local.value = undefined
    await check(300, false)
    app.value = {}
    await check(250, true)
})

test('普通锚点公开 refresh 跟随位置变化，关闭后调用不重开', async t => {
    const handle = shallowRef(null)
    let state
    const host = { ...Popover, setup(props, context) {
        state = Popover.setup(props, context)
        return () => null
    } }
    mountConfigTree(t, () => h(host, { ref: handle, motion: 'essential' }))
    const { anchor } = geometry(t, state)
    state.open()
    await flush()
    assert.equal(state.ctx.placement.value.top, 132)
    anchor.top += 84
    handle.value.refresh()
    await flush()
    assert.equal(state.ctx.placement.value.top, 216)
    state.close()
    handle.value.refresh()
    await flush()
    assert.equal(state.phase.value, 'hidden')
})

test('Popover 实例覆盖应用，切换系统减少动态效果时入场立即落定，恢复后只播放下一次', async t => {
    const { advance, frames } = popoverClock(t)
    const original = globalThis.matchMedia
    const listeners = new Set()
    const media = { matches: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) }
    globalThis.matchMedia = () => media
    t.after(() => {
        if (original) globalThis.matchMedia = original
        else delete globalThis.matchMedia
    })
    const panel = configNode(Popover, { motion: 'full' })
    mountConfigTree(t, panel.render, { motion: 'essential' })
    t.after(() => assert.equal(listeners.size, 0))
    const { state, props } = panel
    const { style } = geometry(t, state)
    state.open()
    await flush()
    assert.equal(frames.size, 1)
    advance(48)
    assert.equal(state.phase.value, 'entering')
    assert.ok(Number(style['frame.opacity']) > 0 && Number(style['frame.opacity']) < 1)
    media.matches = true
    listeners.forEach(listener => listener())
    assert.equal(frames.size, 0)
    assert.equal(state.phase.value, 'open')
    assert.equal(style['frame.transform'], 'scale(1)')
    assert.equal(style['body.opacity'], '1')
    media.matches = false
    listeners.forEach(listener => listener())
    assert.equal(frames.size, 0)
    state.close()
    assert.equal(frames.size, 1)
    delete props.motion
    await nextTick()
    assert.equal(state.phase.value, 'hidden')
    assert.equal(frames.size, 0)
})

test('子面板开合途中切换必要动效，父层压暗同步落定且返回只上报一次', async t => {
    const { advance, frames } = popoverClock(t)
    const panel = { option: { key: 'item' }, opacity: ref(0), plan: { height: 104, originY: 0 } }
    const { state, props, events } = await mount(t, 'components/mio-popover/parts/popover-submenu.uvue',
        { panelId: 1, order: 1001, childId: null, leaving: false, motionOptions: { instant: false, elastic: true } },
        { inject: key => key === 'mio-submenu-panels' ? () => panel : null })
    advance(48)
    assert.ok(panel.opacity.value > 0 && panel.opacity.value < 1)
    props.motionOptions = { instant: true, elastic: true }
    await nextTick()
    assert.equal(panel.opacity.value, 1)
    assert.equal(state.interactive.value, true)
    assert.equal(frames.size, 0)
    props.motionOptions = { instant: false, elastic: true }
    props.leaving = true
    await nextTick()
    advance(48)
    assert.ok(panel.opacity.value > 0 && panel.opacity.value < 1)
    props.motionOptions = { instant: true, elastic: true }
    await nextTick()
    advance(200)
    assert.equal(panel.opacity.value, 0)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [['returned', 1]])
})

test('预览立即显隐仍按打开、点击、释放通知，拖动回弹途中切换必要动效释放时钟', async t => {
    const { advance, frames } = popoverClock(t)
    const controller = usePopover()
    const panel = configNode(Popover, { controller, motion: 'essential' }, { preview: () => h('view') })
    mountConfigTree(t, panel.render)
    const { state, props } = panel
    const { anchor, style } = geometry(t, state)
    const events = []
    const request = { value: 1, rect: anchor, scale: 1, readRect: async () => anchor,
        setHidden: hidden => events.push(hidden), onPreview: event => events.push(event) }
    assert.ok(controller.open(request))
    await flush()
    assert.equal(state.interactive.value, true)
    state.drag.pan.move(60, 0)
    state.drag.pan.release()
    assert.equal(frames.size, 0)
    state.onPreviewClick()
    assert.deepEqual(events, [true, 'open', 'click', false, 'release'])
    assert.equal(state.blocking.value, false)
    props.motion = 'full'
    await nextTick()
    assert.ok(controller.open(request))
    await flush()
    advance(320)
    state.drag.pan.move(60, 0)
    state.drag.pan.release()
    advance(48)
    assert.equal(state.drag.moving(), true)
    assert.equal(frames.size, 1)
    props.motion = 'essential'
    await nextTick()
    assert.equal(state.drag.moving(), false)
    assert.equal(style['dragEl.transform'], 'translate(0px, 0px)')
    assert.equal(frames.size, 0)
    controller.close()
    assert.equal(state.phase.value, 'hidden')
})

test('必要动效下选项回调同步关旧开新，菜单自动收起只属于原面板', async t => {
    const controller = usePopover()
    const panel = configNode(Popover, { controller, motion: 'essential' })
    mountConfigTree(t, panel.render)
    const { state } = panel
    const { anchor } = geometry(t, state)
    const readRect = async () => anchor
    assert.ok(controller.openAt({ value: 'old', readRect }))
    await flush()
    state.submenus.host.choose({ key: 'next', label: '下一项' }, () => {
        controller.close()
        assert.ok(controller.openAt({ value: 'new', readRect }))
    })
    await flush()
    assert.equal(state.phase.value, 'open')
    assert.equal(state.slotValue.value, 'new')
})

test('预览恢复原卡时同步取消，旧面板只释放一次，保留释放回调新开的面板', async t => {
    const controller = usePopover()
    const panel = configNode(Popover, { controller, motion: 'essential' }, { preview: () => h('view') })
    mountConfigTree(t, panel.render)
    const { state } = panel
    const { anchor } = geometry(t, state)
    const readRect = async () => anchor
    const events = []
    let cancelled = false
    const request = { value: 'preview', rect: anchor, scale: 1, readRect,
        setHidden(hidden) {
            events.push(hidden)
            if (!hidden && !cancelled) {
                cancelled = true
                controller.cancel(request)
            }
        },
        onPreview(event) {
            events.push(event)
            if (event === 'release') events.push(controller.openAt({ value: 'new', readRect }))
        } }
    assert.ok(controller.open(request))
    await flush()
    controller.close()
    await flush()
    assert.deepEqual(events, [true, 'open', false, 'release', true])
    assert.equal(state.phase.value, 'open')
    assert.equal(state.slotValue.value, 'new')
})

test('反复打开、反向、隐藏和卸载都释放 Motion 订阅和尺寸监听', async t => {
    const { advance, frames } = popoverClock(t)
    const observers = new Set()
    const previous = globalThis.UniResizeObserver
    globalThis.UniResizeObserver = class {
        observe() { observers.add(this) }
        disconnect() { observers.delete(this) }
    }
    t.after(() => {
        if (previous) globalThis.UniResizeObserver = previous
        else delete globalThis.UniResizeObserver
    })
    let hide, show
    const { state, unmount } = await mount(t, 'popover', {}, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn },
        useBackManager() {}, useFormFactor: () => ({ events: ref(0) })
    })
    geometry(t, state)
    for (let i = 0; i < 20; i++) {
        state.open()
        await flush()
        assert.equal(observers.size, 3)
        assert.equal(frames.size, 1)
        advance(48)
        state.close()
        assert.equal(observers.size, 0)
        advance(32)
        state.open()
        advance(250)
        await flush()
        assert.equal(frames.size, 0)
        assert.equal(observers.size, 3)
        state.close()
        if (i === 19) unmount()
        else if (i % 2) hide()
        else advance(120)
        assert.equal(state.blocking.value, false)
        assert.equal(frames.size, 0)
        assert.equal(observers.size, 0)
        if (i % 2 && i < 19) show()
    }
})
