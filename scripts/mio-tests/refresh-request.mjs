import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, h, nextTick, reactive, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { createRefreshRequest } = await import(mioSource('components/mio-refresh-scroll/core/refresh-scroll-request.ts'))
const { createScrollEdges } = await import(mioSource('shared/mio/scroll-edges.ts'))
const file = mioSource('components/mio-refresh-scroll/mio-refresh-scroll.uvue')
const RefreshScroll = await loadComponent(file, {})

test('下拉期间改变阈值时，松手提示和箭头立即跟随新进度，同一手势只轻震一次', async t => {
    const vibrate = t.mock.method(uni, 'vibrateShort', () => {})
    const { props, state } = await mount(t, 'refresh-scroll', { refresh: async () => {} })
    const pull = dy => state.onPulling({ detail: { dy } })
    pull(40)
    assert.equal(state.phase.value, 'pulling')
    assert.equal(state.arrowStyle.value.transform, 'rotate(90deg)')
    pull(80)
    assert.equal(state.phase.value, 'ready')
    assert.equal(state.arrowStyle.value.transform, 'rotate(180deg)')
    props.refreshThreshold = 160
    await nextTick()
    assert.equal(state.progress.value, 0.5)
    assert.equal(state.phase.value, 'pulling')
    assert.equal(state.arrowStyle.value.transform, 'rotate(90deg)')
    props.refreshThreshold = 40
    await nextTick()
    assert.equal(state.phase.value, 'ready')
    pull(20)
    pull(90)
    assert.equal(vibrate.mock.callCount(), 1)
    state.resetPull()
    pull(60)
    assert.equal(vibrate.mock.callCount(), 2)
    await state.onRefresh()
    props.refreshThreshold = 200
    await nextTick()
    assert.equal(state.phase.value, 'result')
})

test('Web 的刷新位移从首次移动算起，换手后重新计算，普通滚动不跟踪触点', async t => {
    const web = new Set(['WEB'])
    const { state } = await mount(t, 'refresh-scroll', { refresh: async () => {} }, {}, {}, web)
    const root = new EventTarget()
    const start = y => state.activateList({ currentTarget: root, touches: [{ pageY: y, identifier: 0 }] })
    const move = y => root.dispatchEvent(Object.assign(new Event('touchmove'), { touches: [{ pageY: y, identifier: 0 }] }))
    start(65)
    move(101)
    assert.notEqual(state.triggered.value, false)
    state.cancelPull()
    assert.equal(state.triggered.value, false)
    assert.equal(state.distance.value, 0)
    start(100)
    move(120)
    move(160)
    state.onPulling({ detail: { dy: 84 } })
    assert.equal(state.distance.value, 64)
    assert.equal(state.phase.value, 'pulling')
    state.onPulling({ detail: { dy: 100 } })
    assert.equal(state.phase.value, 'ready')
    state.cancelPull()
    start(200)
    root.dispatchEvent(new Event('touchend'))
    move(322)
    assert.equal(state.triggered.value, false)
    start(300)
    move(310)
    state.onPulling({ detail: { dy: 50 } })
    assert.equal(state.progress.value, 0.5)
    state.cancelPull()
    state.handleScroll({ detail: { scrollTop: 200, scrollHeight: 1000 } })
    const listen = t.mock.method(root, 'addEventListener')
    start(100)
    assert.equal(listen.mock.callCount(), 0)
})

test('Web 未移动就松手、取消或卸载时，移除起手监听，不影响其他实例', async t => {
    const web = new Set(['WEB'])
    const props = { refresh: async () => {} }
    const a = await mount(t, 'refresh-scroll', props, {}, {}, web)
    const b = await mount(t, 'refresh-scroll', { ...props }, {}, {}, web)
    const root = new EventTarget()
    const start = () => a.state.activateList({ currentTarget: root, touches: [{ identifier: -1, pageY: 20 }] })
    const counts = () => ['touchmove', 'touchend'].map(type => getEventListeners(root, type).length)
    b.state.onPulling({ detail: { dy: 90 } })
    for (const end of [() => root.dispatchEvent(new Event('touchend')), a.state.cancelPull, a.unmount]) {
        start()
        assert.deepEqual(counts(), [1, 1])
        end()
        assert.deepEqual(counts(), [0, 0])
        assert.equal(b.state.phase.value, 'ready')
    }
})

test('Web 换源或禁用打断下拉，旧手指继续拖动不能刷新新列表', async t => {
    const { state, props } = await mount(t, 'refresh-scroll', { sourceKey: 1, refresh: async () => {} },
        {}, {}, new Set(['WEB']))
    const root = new EventTarget()
    for (const action of ['source', 'disable']) {
        state.activateList({ currentTarget: root, touches: [{ pageY: 15, identifier: 0 }] })
        root.dispatchEvent(Object.assign(new Event('touchmove'), { touches: [{ pageY: 35, identifier: 0 }] }))
        state.onPulling({ detail: { dy: 160 } })
        if (action === 'source') props.sourceKey++
        else props.refresherEnabled = false
        await nextTick()
        props.refresherEnabled = true
        await nextTick()
        assert.equal(state.distance.value, 0)
        assert.equal(state.refreshEnabled.value, false)
        root.dispatchEvent(new Event('touchend'))
        assert.equal(state.refreshEnabled.value, true)
        assert.equal(state.triggered.value, false)
    }
})

test('Web 小阈值仍按原距离触发，刷新停留时至少能显示一行，结束后恢复阈值', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const props = { refreshThreshold: 8, refreshHeaderHeight: 8, refresh: async () => {} }
    const { state } = await mount(t, 'refresh-scroll', props, {}, {}, new Set(['WEB']))
    assert.equal(state.nativeThreshold.value, 8)
    assert.equal(state.headerHeight.value, 17)
    state.onPulling({ detail: { dy: 8 } })
    assert.equal(state.phase.value, 'ready')
    const pending = state.onRefresh()
    assert.equal(state.nativeThreshold.value, 17)
    await pending
    assert.equal(state.nativeThreshold.value, 17)
    t.mock.timers.tick(300)
    assert.equal(state.nativeThreshold.value, 8)
})

test('Web 下拉被取消后复位滚动容器，不刷新也不阻塞分页，刷新期间的取消保留原请求', async t => {
    const page = Promise.withResolvers()
    const refresh = t.mock.fn(() => page.promise)
    const loadMore = t.mock.fn(async () => {})
    const { state } = await mount(t, 'refresh-scroll', { refresh, loadMore }, {}, {}, new Set(['WEB']))
    for (const dy of [30, 160]) {
        state.onPulling({ detail: { dy } })
        const trigger = state.triggered.value
        state.onReachBottom()
        state.cancelPull()
        await nextTick()
        assert.notEqual(trigger, state.triggered.value)
        assert.equal(state.triggered.value, false)
        assert.equal(state.distance.value, 0)
        assert.equal(state.phase.value, 'pulling')
        state.onReachBottom()
        await flush()
    }
    assert.equal(refresh.mock.callCount(), 0)
    assert.equal(loadMore.mock.callCount(), 2)
    const pending = state.onRefresh()
    state.cancelPull()
    assert.equal(state.triggered.value, true)
    assert.equal(state.phase.value, 'loading')
    page.resolve()
    await pending
    assert.equal(state.phase.value, 'result')
    assert.equal(refresh.mock.callCount(), 1)
})

test('滚动条、跟手箭头和轻震支持应用、局部与实例逐层覆盖和撤销', async t => {
    const vibrate = t.mock.method(uni, 'vibrateShort', () => {})
    const item = configNode(RefreshScroll, { refresh: async () => {} })
    const local = ref()
    const app = ref()
    mountConfigTree(t, () => h(Provider, { config: local.value }, item.render), app)
    const { state, props } = item
    const quiet = { motion: 'essential', haptic: false, showScrollbar: false }
    const full = { motion: 'full', haptic: true, showScrollbar: true }
    async function check(enabled) {
        await nextTick()
        const count = vibrate.mock.callCount()
        assert.equal(state.showScrollbar.value, enabled)
        state.onPulling({ detail: { dy: 40 } })
        assert.equal(state.arrowStyle.value.transform, enabled ? 'rotate(90deg)' : 'rotate(0deg)')
        state.onPulling({ detail: { dy: 90 } })
        assert.equal(state.arrowStyle.value.transform, 'rotate(180deg)')
        assert.equal(vibrate.mock.callCount(), count + Number(enabled))
        state.resetPull()
    }
    await check(true)
    app.value = { refreshScroll: { ...full, platform: { 'app-ios': quiet } } }
    await check(false)
    local.value = { motion: 'full', haptic: true, refreshScroll: { showScrollbar: true } }
    await check(true)
    Object.assign(props, quiet)
    await check(false)
    for (const key of Object.keys(quiet)) delete props[key]
    await check(true)
    local.value = undefined
    await check(false)
    app.value = undefined
    await check(true)
    state.onPulling({ detail: { dy: 40 } })
    local.value = { motion: 'essential' }
    await nextTick()
    assert.equal(state.arrowStyle.value.transform, 'rotate(0deg)')
    state.onPulling({ detail: { dy: 80 } })
    assert.equal(vibrate.mock.calls.at(-1).arguments[0].type, 'light')
})

test('Android 滚动容器始终向原生层传有限的 scroll-top，滚动事件不回写位置', async t => {
    const android = new Set(['APP', 'APP-ANDROID'])
    const source = preprocess(mioSource('components/mio-refresh-scroll/mio-refresh-scroll.uvue'), android)
    assert.match(source, /:scroll-top="resolvedScrollTop"/)
    const { state, props } = await mount(t, 'refresh-scroll', {}, {}, {}, android)
    assert.equal(state.resolvedScrollTop.value, 0)
    state.handleScroll({ detail: { scrollTop: 240, scrollHeight: 800 } })
    assert.equal(state.atTop.value, false)
    assert.equal(state.resolvedScrollTop.value, 0)
    for (const value of [120.5, NaN, Infinity, -Infinity, 80, undefined]) {
        props.scrollTop = value
        await nextTick()
        assert.equal(state.resolvedScrollTop.value, Number.isFinite(value) ? value : 0)
    }
})

test('视口和正文同轮变高只读一组尺寸，主动重测立即执行，换源和卸载取消排队的读取', async t => {
    const observers = []
    const previous = globalThis.UniResizeObserver
    globalThis.UniResizeObserver = class {
        constructor(callback) { observers.push(callback) }
        observe() {}
        disconnect() {}
    }
    t.after(() => {
        if (previous) globalThis.UniResizeObserver = previous
        else delete globalThis.UniResizeObserver
    })
    const edges = createScrollEdges()
    const read = t.mock.fn(async () => ({ height: 400 }))
    edges.scrollElement.value = { getBoundingClientRectAsync: read }
    edges.contentElement.value = { getBoundingClientRectAsync: read }
    edges.observeBottom()
    assert.equal(read.mock.callCount(), 2)
    await flush()
    const resize = () => observers.forEach(notify => notify())
    resize()
    edges.onScroll({ detail: { scrollTop: 20, scrollHeight: 950 } })
    await flush()
    assert.equal(read.mock.callCount(), 4)
    assert.equal(edges.atBottom.value, false)
    resize()
    const pending = edges.measureBottom()
    assert.equal(read.mock.callCount(), 6)
    await pending
    assert.equal(edges.atBottom.value, true)
    resize()
    edges.invalidateBottom()
    await flush()
    resize()
    edges.disposeBottom()
    await flush()
    assert.equal(read.mock.callCount(), 6)
})

test('末页切换 hasMore 和分页完成只读一组尺寸，独立修改 hasMore 仍可重测', async t => {
    const { state, props } = await mount(t, 'refresh-scroll', {
        hasMore: true, loadMore: async () => { props.hasMore = false }
    })
    const read = t.mock.fn(async () => ({ height: 380 }))
    state.scrollElement.value = { getBoundingClientRectAsync: read }
    state.contentElement.value = { getBoundingClientRectAsync: read }
    await state.loadNext()
    await flush()
    assert.equal(read.mock.callCount(), 2)
    assert.equal(state.atBottom.value, true)
    props.hasMore = true
    await flush()
    assert.equal(read.mock.callCount(), 4)
})

test('滚动组件按回调独立启用刷新、分页，旧用法传 refresh 即可下拉', async t => {
    const action = t.mock.fn(async () => {})
    for (const [values, refresh, load] of [
        [{}, false, false],
        [{ loadMore: action }, false, true],
        [{ refresh: action }, true, false],
        [{ refresh: action, loadMore: action }, true, true]
    ]) {
        const { state, events } = await mount(t, 'refresh-scroll', values)
        assert.equal(state.canRefresh.value, refresh)
        assert.equal(state.refreshEnabled.value, refresh)
        assert.equal(state.canLoad.value, load)
        const before = action.mock.callCount()
        state.onReachBottom()
        assert.equal(action.mock.callCount() - before, load ? 1 : 0)
        assert.equal(events.some(([name]) => name === 'scrolltolower'), false)
    }
})

test('微信运行时切换下拉开关，清掉未完成的下拉并允许再次开启', async t => {
    const refresh = t.mock.fn(async () => {})
    const { state, props } = await mount(t, 'refresh-scroll', { refresh }, {}, {}, new Set(['MP-WEIXIN']))
    assert.equal(state.refreshEnabled.value, true)
    state.onPulling({ detail: { dy: 40 } })
    assert.equal(state.distance.value, 40)
    props.refresherEnabled = false
    await nextTick()
    assert.equal(state.canRefresh.value, false)
    assert.equal(state.refreshEnabled.value, false)
    assert.equal(state.distance.value, 0)
    await state.onRefresh()
    assert.equal(refresh.mock.callCount(), 0)
    props.refresherEnabled = true
    await nextTick()
    assert.equal(state.refreshEnabled.value, true)
    await state.onRefresh()
    assert.equal(refresh.mock.callCount(), 1)
})

test('滚动与预加载事件原样透传，进入加载阈值不会提前把列表判为到底', async t => {
    const page = Promise.withResolvers()
    const loadMore = t.mock.fn(() => page.promise)
    const { state, events } = await mount(t, 'refresh-scroll', {
        refresh: async () => {}, loadMore, lowerThreshold: 50
    })
    state.scrollElement.value = { getBoundingClientRectAsync: async () => ({ height: 300 }) }
    state.contentElement.value = { getBoundingClientRectAsync: async () => ({ height: 900 }) }
    await state.measureBottom()
    assert.equal(state.atTop.value, true)
    const near = { detail: { scrollTop: 560, scrollHeight: 900 } }
    const lower = { detail: { direction: 'bottom' } }
    state.handleScroll(near)
    assert.equal(state.atTop.value, false)
    state.handleLower(lower)
    assert.equal(state.atBottom.value, false)
    assert.equal(loadMore.mock.callCount(), 1)
    assert.equal(state.canRefresh.value, true)
    assert.equal(state.refreshEnabled.value, false)
    state.onReachBottom()
    assert.equal(loadMore.mock.callCount(), 1)
    state.handleScroll({ detail: { scrollTop: 600, scrollHeight: 900 } })
    assert.equal(state.atBottom.value, true)
    state.handleScroll({ detail: { scrollTop: 0, scrollHeight: 900 } })
    assert.equal(state.atTop.value, true)
    assert.equal(state.atBottom.value, false)
    assert.equal(events.find(([name]) => name === 'scroll')[1], near)
    const lowerEvents = events.filter(([name]) => name === 'scrolltolower')
    assert.equal(lowerEvents.length, 1)
    assert.equal(lowerEvents[0][1], lower)
    assert.deepEqual(events.filter(([name]) => name === 'bottom-change'),
        [['bottom-change', true], ['bottom-change', false]])
    page.resolve()
    await flush()
    assert.equal(state.refreshEnabled.value, true)
})

function requests(t, values = {}) {
    const props = reactive({ hasMore: true, refresherEnabled: true, ...values })
    const scope = effectScope()
    const measure = t.mock.fn()
    const ready = t.mock.fn()
    const state = scope.run(() => createRefreshRequest(props, () => 80, measure, ready))
    t.after(() => {
        scope.stop()
        state.disposeRequest()
    })
    return { state, props, measure, ready }
}

test('普通滚动与仅分页都忽略原生下拉事件，不触发反馈也不阻塞分页', async t => {
    const { state, props, measure, ready } = requests(t)
    assert.equal(state.canRefresh.value, false)
    assert.equal(state.canLoad.value, false)
    state.onPulling({ detail: { dy: 100 } })
    await state.onRefresh()
    assert.equal(state.refreshing.value, false)
    assert.equal(state.progress.value, 0)
    assert.equal(ready.mock.callCount(), 0)
    assert.equal(measure.mock.callCount(), 0)
    props.loadMore = t.mock.fn(async () => {})
    state.onPulling({ detail: { dy: 100 } })
    await state.loadNext()
    assert.equal(props.loadMore.mock.callCount(), 1)
    assert.equal(state.footerStatus.value, 'idle')
})

test('关闭下拉刷新释放拖动占用，开关变化不打断正在进行的分页', async t => {
    const page = Promise.withResolvers()
    const { state, props } = requests(t, { refresh: t.mock.fn(), loadMore: () => page.promise })
    state.onPulling({ detail: { dy: 50 } })
    props.refresherEnabled = false
    assert.equal(state.distance.value, 0)
    await state.onRefresh()
    assert.equal(props.refresh.mock.callCount(), 0)
    const pending = state.loadNext()
    props.refresherEnabled = true
    assert.equal(state.canRefresh.value, true)
    await state.onRefresh()
    assert.equal(props.refresh.mock.callCount(), 0)
    props.refresherEnabled = false
    assert.equal(state.footerStatus.value, 'loading')
    page.reject(new Error('分页请求失败'))
    await pending
    assert.equal(state.footerStatus.value, 'error')
})

test('移除刷新回调后，旧请求迟到的成功不能重置失败页脚或触发重测', async t => {
    const old = Promise.withResolvers()
    const { state, props, measure } = requests(t, {
        refresh: () => old.promise,
        loadMore: async () => { throw new Error('分页失败') }
    })
    await state.loadNext()
    const pending = state.onRefresh()
    assert.equal(state.phase.value, 'loading')
    props.refresh = undefined
    assert.equal(state.refreshing.value, false)
    assert.equal(state.phase.value, 'pulling')
    old.resolve()
    await pending
    assert.equal(state.footerStatus.value, 'error')
    assert.equal(measure.mock.callCount(), 1)
})

test('刷新结果展示中禁用再开启，旧定时器不能收起下一次刷新', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { state, props } = requests(t, { refresh: async () => {} })
    await state.onRefresh()
    assert.equal(state.phase.value, 'result')
    props.refresherEnabled = false
    assert.equal(state.refreshing.value, false)
    assert.equal(state.phase.value, 'pulling')
    const current = Promise.withResolvers()
    props.refresh = () => current.promise
    props.refresherEnabled = true
    const pending = state.onRefresh()
    t.mock.timers.tick(1000)
    assert.equal(state.refreshing.value, true)
    assert.equal(state.phase.value, 'loading')
    current.resolve()
    await pending
    t.mock.timers.tick(1000)
    assert.equal(state.refreshing.value, false)
})
