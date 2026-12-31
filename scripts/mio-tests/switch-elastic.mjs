import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { mount } from './runtime.mjs'

async function fixture(t, props = {}) {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const result = await mount(t, 'switch', { haptic: false, ...props }, { onPageHide() {}, onPageShow() {} })
    const { state } = result
    function point(x, ended = false) {
        const p = { identifier: 0, clientX: x, clientY: 10 }
        return { touches: ended ? [] : [p], changedTouches: [p], preventDefault() {} }
    }
    const start = () => state.touchStart(point(0))
    const move = x => { t.mock.timers.tick(16); state.touchMove(point(x)) }
    const end = (x, cancel = false) => state.touchEnd(point(x, true), cancel)
    return { ...result, start, move, end }
}

for (const checked of [false, true]) {
    test('开关向' + (checked ? '右' : '左') + '越界，轨道与滑钮同步，回弹可接管', async t => {
        const { state, start, move, end, events } = await fixture(t, { modelValue: checked, thumbShape: checked ? 'circle' : 'capsule' })
        const sign = checked ? 1 : -1
        start()
        move(sign * 12)
        const first = Math.abs(state.pull.value)
        move(sign * 80)
        const pull = state.pull.value
        assert.ok(sign * pull > first && Math.abs(pull) < 6)
        assert.equal(state.contentStyle.value.transform, `translateX(${pull / 4}px)`)
        const track = state.trackStyle.value
        assert.equal(parseFloat(track.left), checked ? pull / 4 : pull)
        assert.equal(parseFloat(track.right), checked ? -pull : -pull / 4)
        const thumb = state.thumbStyle.value
        const x = parseFloat(thumb.transform.slice(11))
        const edge = checked ? x + parseFloat(thumb.width) - state.thumbWidth.value : x
        assert.ok(Math.abs(edge - pull) < 1e-8)
        assert.ok(parseFloat(thumb.height) < state.thumbHeight.value)
        end(sign * 80)
        t.mock.timers.tick(32)
        const returning = sign * state.pull.value
        assert.ok(returning > 0 && returning < Math.abs(pull))
        start()
        move(sign * 7)
        assert.ok(sign * state.pull.value > returning)
        move(-sign * 10)
        assert.equal(state.pull.value, 0)
        end(-sign * 10, true)
        t.mock.timers.tick(500)
        assert.equal(state.progress.value, Number(checked))
        assert.deepEqual(events, [])
    })
}

test('开关越过对端只提交一次，父值确认不打断回弹', async t => {
    const { state, props, events, start, move, end } = await fixture(t, { modelValue: false })
    start()
    move(60)
    assert.equal(state.collision.value, null)
    assert.ok(state.pull.value > 0)
    end(60)
    props.modelValue = true
    await flush()
    assert.ok(state.pull.value > 0)
    t.mock.timers.tick(300)
    assert.equal(state.pull.value, 0)
    assert.equal(state.progress.value, 1)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
})

test('开关关闭弹性保留撞边，禁用中断后清除拉伸', async t => {
    const { state, props, start, move, end } = await fixture(t, { elastic: false })
    start()
    move(60)
    assert.equal(state.pull.value, 0)
    assert.ok(state.collision.value)
    end(60)
    t.mock.timers.tick(500)
    props.elastic = true
    await flush()
    start()
    move(24)
    assert.ok(state.pull.value > 0)
    props.disabled = true
    await flush()
    assert.equal(state.pull.value, 0)
})

test('开关等待确认时不预览对端，拒绝后保持原值', async t => {
    let resolve
    const { state, events, start, move, end } = await fixture(t, { beforeChange: () => new Promise(done => { resolve = done }) })
    start()
    move(-60)
    assert.ok(state.pull.value < 0)
    move(60)
    assert.equal(state.pull.value, 0)
    end(60)
    assert.equal(state.busy.value, true)
    resolve(false)
    await flush()
    assert.equal(state.progress.value, 0)
    assert.deepEqual(events, [])
})

test('滑钮拉长上限为零时只跟随轨道移动，宽度保持不变', async t => {
    const { state, start, move, end } = await fixture(t, { maxStretch: 0 })
    start()
    move(80)
    assert.ok(state.pull.value > 0)
    assert.equal(parseFloat(state.thumbStyle.value.width), state.thumbWidth.value)
    assert.equal(state.thumbStyle.value.transform, `translateX(${state.pull.value}px)`)
    end(80)
    t.mock.timers.tick(300)
    assert.equal(state.pull.value, 0)
})

test('开关回弹时重新拖动，上一轮的视觉位移不改变切换阈值', async t => {
    const { start, move, end, state, events } = await fixture(t)
    start()
    move(-100)
    end(-100)
    start()
    move(12)
    assert.ok(state.progress.value > 0.5)
    t.mock.timers.tick(100)
    end(12)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
})

test('开关回弹末帧的极小偏移不生成 App 无法解析的科学计数法长度', async t => {
    const { state } = await fixture(t)
    for (const pull of [3.1e-7, -3.1e-7]) {
        state.pull.value = pull
        for (const style of [state.trackStyle, state.contentStyle, state.thumbStyle, state.viewTrack, state.viewThumb]) {
            assert.doesNotMatch(JSON.stringify(style.value), /e-\d+px/)
        }
    }
})
