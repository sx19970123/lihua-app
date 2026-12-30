import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { ref } from 'vue'
import { mount } from './runtime.mjs'

for (const vertical of [false, true]) {
    test((vertical ? '纵向' : '横向') + '分段器平移四分之一并拉伸，回弹可接管，关闭后保留压缩', async t => {
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
        t.mock.method(performance, 'now', () => Date.now())
        const { state, props, events } = await mount(t, 'segmented', { options: ['a', 'b', 'c'], vertical }, {
            onPageHide() {}, onPageShow() {}, useFormFactor: () => ({ events: ref(0) })
        }, {}, new Set(['MP-WEIXIN']))
        const { ctx, trackStyle, contentStyle } = state
        const translate = x => `translate${vertical ? 'Y' : 'X'}(${x}px)`
        const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`)
        state.groupEl.value = { getBoundingClientRectAsync: async () =>
            ({ left: 0, top: 0, width: vertical ? 80 : 240, height: vertical ? 96 : 32 }) }
        await flush()
        const length = vertical ? 32 : 80
        const first = vertical ? 'top' : 'left'
        const last = vertical ? 'bottom' : 'right'
        const point = x => {
            const p = { identifier: 1, clientX: vertical ? 10 : x, clientY: vertical ? x : 10 }
            return { touches: [p], changedTouches: [p], preventDefault() {} }
        }
        state.onTouchStart(point(12))
        await flush()
        state.onTouchMove(point(-200))
        const extra = -parseFloat(trackStyle.value[first])
        assert.ok(extra > 4 && extra < Math.min(14, length / 4))
        close(parseFloat(trackStyle.value[last]), extra / 4)
        assert.equal(contentStyle.value.transform, translate(-extra / 4))
        assert.equal(ctx.thumbBounds.value.start, -extra)
        close(ctx.thumbBounds.value.end, length - extra / 4)
        const release = point(-200)
        release.touches = []
        await state.onTouchEnd(release)
        assert.equal(ctx.thumbBounds.value.start, -extra)
        t.mock.timers.tick(32)
        assert.ok(ctx.thumbBounds.value.start > -extra && ctx.thumbBounds.value.start < -4)
        state.onTouchStart(point(-5))
        await flush()
        // 重新抓住后反向划过可见拉伸量，就应回到正常行程。
        const caught = ctx.thumbBounds.value.start
        t.mock.timers.tick(16)
        const current = ctx.thumbBounds.value.start
        state.onTouchMove(point(2))
        close(ctx.thumbBounds.value.start, current + 2)
        assert.ok(current > caught)
        state.onTouchMove(point(24))
        assert.ok(ctx.dragOffset.value > 0 && ctx.dragOffset.value < length)
        const track = trackStyle.value
        const content = contentStyle.value
        state.onTouchMove(point(28))
        assert.equal(trackStyle.value, track)
        assert.equal(contentStyle.value, content)
        state.onTouchMove(point(500))
        const right = -parseFloat(trackStyle.value[last])
        assert.ok(right > 0)
        close(parseFloat(trackStyle.value[first]), right / 4)
        assert.equal(contentStyle.value.transform, translate(right / 4))
        close(ctx.thumbBounds.value.start, 2 * length + right / 4)
        close(ctx.thumbBounds.value.end, 3 * length + right)
        props.elastic = false
        await flush()
        assert.equal(trackStyle.value[last], '0px')
        assert.equal(contentStyle.value.transform, translate(0))
        assert.ok(ctx.thumbBounds.value.start > 2 * length)
        props.elastic = true
        await flush()
        state.onTouchCancel()
        t.mock.timers.tick(1200)
        assert.equal(ctx.animatedFrame.value, null)
        assert.equal(contentStyle.value.transform, translate(0))
        assert.equal(ctx.thumbBounds.value.start, 0)
        assert.equal(ctx.segmentLength.value, length)
        assert.deepEqual(events, [])
    })
}
