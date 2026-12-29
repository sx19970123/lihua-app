import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { onUnmounted, ref, watch } from 'vue'
import { mioSource, mount } from './runtime.mjs'

async function sheetList(t, props = {}, targets) {
    const { provideSheetScroll } = await import(mioSource('shared/mio/sheet/scroll.ts', targets))
    let panel
    const list = await mount(t, 'refresh-scroll', props, {
        useSheetScrollHost(source) {
            panel = provideSheetScroll({}, {
                lift: ref(0), liftLimit: ref(40), pinBottom: ref(true), cancel() {}, canPull: () => true, lock: 8, drag() {}
            })
            onUnmounted(panel.host.attach(source))
            return panel.host
        }
    }, {}, targets)
    const { state } = list
    const size = { viewport: 300, body: 900 }
    const read = t.mock.fn(async () => ({ height: size.viewport }))
    state.scrollElement.value = { getBoundingClientRectAsync: read }
    state.contentElement.value = { getBoundingClientRectAsync: async () => ({ height: size.body }) }
    const move = top => state.handleScroll({ detail: { scrollTop: top, scrollHeight: size.body } })
    await state.measureBottom()
    return { ...list, panel, size, move, read }
}

test('相同长度换源也会从中部和底部回顶，普通追加保留阅读位置', async t => {
    const { state, props, move, events, size } = await sheetList(t, { sourceKey: 'A' })
    const positions = []
    const stop = watch(state.resolvedScrollTop, value => positions.push(value), { flush: 'sync' })
    t.after(stop)
    move(400)
    size.body += 300
    await state.measureBottom()
    assert.deepEqual(positions, [])
    assert.equal(state.atTop.value, false)
    props.sourceKey = 'B'
    await flush()
    assert.equal(state.atTop.value, true)
    assert.equal(state.resolvedScrollTop.value, 0)
    move(900)
    assert.equal(state.atBottom.value, true)
    props.sourceKey = 'C'
    await flush()
    assert.equal(state.atTop.value, true)
    assert.equal(state.atBottom.value, false)
    assert.deepEqual(positions, [400, 0, 900, 0])
    assert.deepEqual(events.filter(([name]) => name === 'bottom-change'),
        [['bottom-change', true], ['bottom-change', false]])
})

test('换源与外部定位同时更新，零值也能送达，锚点不被回顶覆盖', async t => {
    for (const input of [{ scrollTop: 0 }, { scrollTop: 100 }, { scrollIntoView: 'row' }]) {
        const { state, props, move } = await sheetList(t, { sourceKey: 'A' })
        const positions = []
        const stop = watch(state.resolvedScrollTop, value => positions.push(value), { flush: 'sync' })
        move(220)
        Object.assign(props, { sourceKey: 'B', ...input })
        await flush()
        stop()
        assert.equal(state.resolvedScrollTop.value, input.scrollTop ?? 0)
        if (input.scrollIntoView) assert.deepEqual(positions, [])
        else assert.equal(positions.at(-1), input.scrollTop)
    }
})

test('长列表换成短列表，位置和锚点不会借用旧偏移误报到底', async t => {
    for (const [input, actual] of [
        [{ scrollTop: 0 }, 0], [{ scrollTop: 40 }, 40],
        [{ scrollIntoView: 'row-3' }, 88], [{ scrollIntoView: 'end' }, 200]
    ]) {
        const { state, props, move, size, events } = await sheetList(t, { sourceKey: 'A' })
        move(520)
        size.body = 500
        if (input.scrollIntoView) state.scrollElement.value.scrollTop = actual
        Object.assign(props, { sourceKey: 'B', ...input })
        await flush()
        move(actual)
        assert.deepEqual(events.filter(([name]) => name === 'bottom-change'),
            actual === 200 ? [['bottom-change', true]] : [])
    }
})

test('多段抽屉只在落位后重测，原先到底的长列表贴底，内容不足时贴头', async t => {
    for (const flags of [['APP', 'APP-ANDROID'], ['APP', 'APP-IOS'], ['WEB'], ['MP-WEIXIN']]) {
        const { state, size, move, panel, read } = await sheetList(t, {}, new Set(flags))
        move(600)
        panel.beginResize()
        size.viewport = 710
        move(190)
        panel.beginResize()
        await state.scheduleBottom()
        assert.equal(read.mock.callCount(), 1)
        size.viewport = 450
        panel.endResize()
        panel.endResize()
        await flush()
        assert.equal(read.mock.callCount(), 2)
        assert.equal(state.resolvedScrollTop.value, 450)
        assert.equal(state.atBottom.value, true)
        panel.beginResize()
        size.viewport = 950
        panel.endResize()
        await flush()
        assert.equal(state.resolvedScrollTop.value, 0)
        assert.equal(state.atTop.value, true)
        assert.equal(state.atBottom.value, true)
        panel.beginResize()
        size.viewport = 320
        panel.endResize()
        await flush()
        assert.equal(state.resolvedScrollTop.value, 0)
        assert.equal(state.atBottom.value, false)
    }
})

test('列表在中部保留阅读位置，仅在临时放大的视口挤走原位置时恢复', async t => {
    const { state, move, size, panel } = await sheetList(t)
    move(400)
    panel.beginResize()
    size.viewport = 360
    panel.endResize()
    await flush()
    assert.equal(state.resolvedScrollTop.value, 0)
    assert.equal(state.atBottom.value, false)
    panel.beginResize()
    move(200)
    size.viewport = 300
    panel.endResize()
    await flush()
    assert.equal(state.resolvedScrollTop.value, 400)
    assert.equal(state.atBottom.value, false)
})

test('反复切换相同两档时，原生已夹取的位置不会让下一次贴底指令失效', async t => {
    const { state, move, size, panel } = await sheetList(t)
    move(600)
    for (let round = 0; round < 2; round++) {
        panel.beginResize()
        size.viewport = 180
        panel.endResize()
        await flush()
        assert.equal(state.resolvedScrollTop.value, 720)
        panel.beginResize()
        size.viewport = 300
        move(600)
        panel.endResize()
        await flush()
        assert.equal(state.resolvedScrollTop.value, 600)
    }
})

test('切档保留外部滚动控制，取消、换源和卸载放弃待恢复的位置', async t => {
    for (const props of [{ scrollTop: 30 }, { scrollIntoView: 'row' }, {}]) {
        const { state, props: input, move, size, panel, unmount } = await sheetList(t, props)
        move(600)
        panel.beginResize()
        size.viewport = 200
        panel.endResize()
        if (props.scrollTop == null && !props.scrollIntoView) {
            panel.cancelResize()
        }
        await flush()
        assert.equal(state.resolvedScrollTop.value, props.scrollTop ?? 0)
        move(700)
        panel.beginResize()
        size.viewport = 400
        panel.endResize()
        input.sourceKey = 'new'
        await flush()
        assert.equal(state.resolvedScrollTop.value, props.scrollTop ?? 0)
        move(500)
        panel.beginResize()
        size.viewport = 300
        panel.endResize()
        unmount()
        await flush()
        assert.equal(state.resolvedScrollTop.value, props.scrollTop ?? 0)
    }
})
