import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, nextTick, reactive } from 'vue'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { createRefreshRequest } = await import(mioSource('components/mio-refresh-scroll/core/refresh-scroll-request.ts'))
const { createScrollEdges } = await import(mioSource('components/shared/mio/scroll-edges.ts'))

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
    const state = scope.run(() => createRefreshRequest(props, () => 80, measure))
    t.after(() => {
        scope.stop()
        state.disposeRequest()
    })
    return { state, props, measure }
}

test('普通滚动与仅分页都忽略原生下拉事件，不触发反馈也不阻塞分页', async t => {
    const vibrate = t.mock.method(uni, 'vibrateShort', () => {})
    const { state, props, measure } = requests(t)
    assert.equal(state.canRefresh.value, false)
    assert.equal(state.canLoad.value, false)
    state.onPulling({ detail: { dy: 100 } })
    await state.onRefresh()
    assert.equal(state.refreshing.value, false)
    assert.equal(state.progress.value, 0)
    assert.equal(vibrate.mock.callCount(), 0)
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
