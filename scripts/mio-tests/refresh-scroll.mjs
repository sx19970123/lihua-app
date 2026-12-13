import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { onUnmounted, ref } from 'vue'
import { mioSource, mount } from './runtime.mjs'

async function sheetList(t, props = {}, targets) {
    const { provideSheetScroll } = await import(mioSource('components/shared/mio/sheet-scroll.ts', targets))
    let panel
    const list = await mount(t, 'refresh-scroll', props, {
        useSheetScrollHost(source) {
            panel = provideSheetScroll({}, { lift: ref(0), cancel() {}, canPull: () => true, lock: 8, drag() {} })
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
