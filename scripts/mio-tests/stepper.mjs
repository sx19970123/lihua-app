import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

// 松手的触点只出现在 changedTouches 中，保留负数标识和屏幕坐标。
function touch(identifier = -1, dx = 0, dy = 0, ended = false) {
    const point = { identifier, screenX: 50 + dx, screenY: 100 + dy }
    return { touches: ended ? [] : [point], changedTouches: [point] }
}

// 让长按计时和按压回弹使用同一时钟，记录来自实际组件的触感和事件。
async function setup(t, props = {}, targets, accept = value => value) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    let hide, show
    const { state, events, unmount, props: input } = await mount(t, 'stepper', props, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    }, {}, targets)
    // 模拟 v-model 的父级监听器，受控值由父级在下一轮渲染回传。
    const record = events.push.bind(events)
    Object.defineProperty(events, 'push', { value(event) {
        const [name, value] = event
        if (name === 'update:modelValue' && input.modelValue != null) input.modelValue = accept(value, input.modelValue)
        return record(event)
    } })
    return {
        ...state, events, unmount, hide, show, pulses,
        tick: ms => t.mock.timers.tick(ms),
        set: async values => { Object.assign(input, values); await nextTick() },
        start: (direction = 1) => state.touchStart(touch(), direction),
        end: (cancel = false) => state.touchEnd(touch(-1, 0, 0, true), cancel),
        input: value => state.model.onInput({ detail: { value } }),
    }
}

test('Stepper 默认不能直接输入，点按松手才增加一步并轻震一次', async t => {
    const { model, start, end, tick, active, events, pulses, instant } = await setup(t, { min: 1, step: 2 })
    assert.equal(model.value.value, 1)
    model.beginEdit()
    assert.equal(model.editing.value, false)
    start(-1)
    assert.equal(active.value, 0)
    end()
    start()
    tick(349)
    assert.equal(active.value, 1)
    assert.deepEqual(events, [])
    end()
    end()
    tick(500)
    assert.equal(active.value, 0)
    assert.equal(model.value.value, 3)
    assert.equal(instant.value, false)
    assert.deepEqual(events, [['update:modelValue', 3], ['change', 3]])
    assert.deepEqual(pulses, ['light'])
})

test('Stepper 默认双键挤压向按下侧让位，长按不回弹，换向后反向移动，离页回中', async t => {
    const { start, end, tick, offset, capsule, hide } = await setup(t, { modelValue: 2 })
    const bounds = { ...capsule.value }
    start()
    await nextTick()
    tick(350)
    const pressed = offset.value
    assert.ok(pressed < 0)
    tick(150)
    assert.equal(offset.value, pressed)
    assert.deepEqual(capsule.value, bounds)
    end()
    await nextTick()
    tick(16)
    const returning = offset.value
    assert.ok(returning > pressed && returning < 0)
    start(-1)
    await nextTick()
    assert.ok(Math.abs(offset.value - returning) < 1e-9)
    tick(200)
    assert.equal(offset.value, -pressed)
    hide()
    tick(500)
    assert.equal(offset.value, 0)
})

test('Stepper 一体式默认三段，切换胶囊保留数值，两种形状按压只高亮当前一端', async t => {
    const { start, end, tick, set, segmented, round, offset, plus, minus, events } = await setup(t, { variant: 'pill', modelValue: 9 })
    assert.equal(segmented.value, true)
    for (const shape of ['default', 'round']) {
        await set({ shape })
        assert.equal(round.value, shape === 'round')
        assert.equal(segmented.value, shape !== 'round')
        const resting = plus.value
        const other = minus.value
        start()
        await nextTick()
        tick(120)
        assert.equal(offset.value, 0)
        if (round.value) assert.notEqual(plus.value.style.backgroundColor, resting.style.backgroundColor)
        else assert.ok(plus.value.highlight)
        assert.deepEqual(minus.value, other)
        end()
        await nextTick()
        assert.deepEqual(plus.value, resting)
    }
    assert.deepEqual(events, [
        ['update:modelValue', 10], ['change', 10], ['update:modelValue', 11], ['change', 11],
    ])
})

test('Stepper 胶囊三档圆钮与端弧同心，四周留白 4px，触区至少 44px', async t => {
    const { set, capsule, hitStyle, fieldStyle, minus, plus, unitStyle } =
        await setup(t, { variant: 'pill', shape: 'round', modelValue: 100, unit: '%' })
    for (const [size, height] of [['small', 40], ['default', 44], ['large', 48]]) {
        await set({ size })
        const hit = parseFloat(hitStyle.value.width)
        const inset = (hit - height) / 2 + 'px'
        assert.ok(hit >= 44)
        assert.equal(hitStyle.value.height, hitStyle.value.width)
        assert.equal(fieldStyle.value.height, hitStyle.value.height)
        assert.equal(capsule.value.height, height + 'px')
        for (const edge of ['left', 'right', 'top']) assert.equal(capsule.value[edge], inset)
        assert.equal(minus.value.style.width, height - 8 + 'px')
        assert.equal(minus.value.style.height, minus.value.style.width)
        assert.deepEqual(minus.value.style, plus.value.style)
        assert.notEqual(minus.value.style.backgroundColor, capsule.value.backgroundColor)
        assert.equal(fieldStyle.value.minWidth, '44px')
    }
    assert.equal(unitStyle.value.marginLeft, '0px')
    await set({ variant: 'split' })
    assert.equal(hitStyle.value.width, '44px')
    assert.equal(capsule.value.width, '88px')
    assert.equal(capsule.value.height, '36px')
    assert.equal(unitStyle.value.marginLeft, '4px')
})

test('Stepper 后缀由文字自然撑宽，iOS 单字符使用零宽空格，切换单位不残留', async t => {
    const { set, unitText, unitStyle, fieldStyle } = await setup(t, { variant: 'pill', shape: 'round', modelValue: 100 })
    assert.equal(fieldStyle.value.minWidth, '64px')
    for (const unit of ['%', '千瓦时／平方米', 'W', 's', 'Mbps', '']) {
        await set({ unit })
        assert.equal(unitText.value, unit.length === 1 ? unit + '\u200b' : unit)
        assert.equal(unitStyle.value.width, undefined)
        assert.equal(unitStyle.value.minWidth, undefined)
    }
})

test('Stepper 胶囊默认图标与数字同色，自定义色只影响可用端，达到边界保留圆钮', async t => {
    const { set, minus, plus, textStyle, start, active } =
        await setup(t, { variant: 'pill', shape: 'round', modelValue: 1, max: 2 })
    assert.equal(minus.value.color, textStyle.value.color)
    assert.equal(plus.value.color, textStyle.value.color)
    const fill = plus.value.style.backgroundColor
    await set({ color: 'primary', modelValue: 2 })
    assert.notEqual(minus.value.color, textStyle.value.color)
    assert.notEqual(plus.value.color, minus.value.color)
    assert.equal(plus.value.style.backgroundColor, fill)
    start()
    assert.equal(active.value, 0)
    await set({ disabled: true })
    assert.equal(minus.value.color, textStyle.value.color)
    assert.deepEqual(minus.value, plus.value)
})

test('Stepper 零值只留加号，按住只变色，收展中可折返，最小值非零时不收起', async t => {
    const { start, end, tick, set, visible, reveal, offset, plus, atMin } = await setup(t, { variant: 'collapsible' })
    const idle = plus.value.style
    assert.equal(visible.value, false)
    start()
    await nextTick()
    tick(100)
    assert.notEqual(plus.value.style.backgroundColor, idle.backgroundColor)
    assert.equal(plus.value.style.width, idle.width)
    assert.equal(plus.value.style.height, idle.height)
    assert.equal(offset.value, 0)
    end()
    await nextTick()
    tick(32)
    assert.ok(reveal.value > 0 && reveal.value < 1)
    assert.equal(visible.value, true)
    start(-1)
    end()
    await nextTick()
    tick(300)
    assert.equal(visible.value, false)
    await set({ min: 1 })
    tick(300)
    assert.equal(atMin.value, true)
    assert.equal(visible.value, true)
})

test('Stepper 归零立即同步，收起时保留数字和精度，中途展开或切换外观不闪回旧值', async t => {
    const { model, readout, reveal, start, end, tick, set, events } =
        await setup(t, { variant: 'collapsible', modelValue: 0.25, max: 0.25, step: 1 })
    const before = readout.value
    assert.equal(before.value, 0.25)
    assert.equal(before.precision, 2)
    start(-1)
    end()
    await nextTick()
    assert.equal(model.value.value, 0)
    assert.deepEqual(events, [['update:modelValue', 0], ['change', 0]])
    tick(48)
    assert.ok(reveal.value > 0 && reveal.value < 1)
    assert.deepEqual(readout.value, before)
    start()
    end()
    await nextTick()
    tick(300)
    assert.equal(reveal.value, 1)
    assert.deepEqual(readout.value, before)
    assert.deepEqual(events.slice(2), [['update:modelValue', 0.25], ['change', 0.25]])
    await set({ modelValue: 0 })
    tick(48)
    assert.deepEqual(readout.value, before)
    await set({ variant: 'split' })
    assert.equal(readout.value.value, 0)
    assert.equal(readout.value.precision, 0)
    assert.equal(events.length, 4)
})

test('Stepper 长按减到零，收起动画结束后保留触摸节点至松手，下一次加号正常展开', async t => {
    const { start, tick, end, visible, active, events, readout, reveal } = await setup(t, { variant: 'collapsible', modelValue: 1 })
    assert.equal(readout.value.value, 1)
    start(-1)
    tick(350)
    await nextTick()
    tick(60)
    assert.ok(reveal.value > 0 && reveal.value < 1)
    assert.equal(readout.value.value, 1)
    tick(600)
    assert.equal(reveal.value, 0)
    assert.equal(readout.value.value, 0)
    assert.equal(visible.value, true)
    assert.deepEqual(events, [['update:modelValue', 0]])
    end()
    await nextTick()
    tick(300)
    assert.equal(visible.value, false)
    assert.equal(active.value, 0)
    start()
    end()
    await nextTick()
    tick(300)
    assert.equal(visible.value, true)
    assert.deepEqual(events.slice(1), [['change', 0], ['update:modelValue', 1], ['change', 1]])
})

test('Stepper 手输 0 后直接带着 0 收起，再展开按减号时仍保留原数字', async t => {
    const { model, start, end, readout, tick, reveal, visible } =
        await setup(t, { variant: 'collapsible', modelValue: 5, editable: true })
    assert.equal(readout.value.value, 5)
    model.beginEdit()
    model.finishEdit(true, '0')
    await nextTick()
    tick(48)
    assert.ok(reveal.value > 0 && reveal.value < 1)
    assert.equal(readout.value.value, 0)
    tick(200)
    assert.equal(visible.value, false)
    start()
    end()
    await nextTick()
    tick(250)
    assert.equal(readout.value.value, 1)
    start(-1)
    end()
    await nextTick()
    tick(48)
    assert.equal(readout.value.value, 1)
})

test('Stepper 仅一体式使用 shape，其他外观下更改形状不会打断已有操作', async t => {
    const { start, end, tick, set, active, offset, events } = await setup(t)
    for (const [variant, shape] of [['split', 'round'], ['collapsible', 'default']]) {
        await set({ variant })
        start()
        await nextTick()
        tick(350)
        const held = offset.value
        await set({ shape })
        assert.equal(active.value, 1)
        assert.equal(offset.value, held)
        tick(150)
        end()
    }
    assert.deepEqual(events, [
        ['update:modelValue', 1], ['update:modelValue', 2], ['change', 2],
        ['update:modelValue', 3], ['update:modelValue', 4], ['change', 4],
    ])
})

test('Stepper 长按满 350ms 生效，之后每 150ms 一步，父级逐次回写不中断，松手只提交一次', async t => {
    const { model, start, end, tick, set, events, pulses, instant } = await setup(t, { modelValue: 10, step: 0.25 })
    start(-1)
    tick(349)
    assert.deepEqual(events, [])
    tick(1)
    assert.deepEqual(events, [['update:modelValue', 9.75]])
    assert.equal(instant.value, false)
    await set({ modelValue: 9.75 })
    tick(149)
    assert.equal(model.value.value, 9.75)
    tick(1)
    await set({ modelValue: 9.5 })
    tick(150)
    await nextTick()
    assert.equal(model.value.value, 9.25)
    assert.equal(events.length, 3)
    end()
    tick(500)
    assert.deepEqual(events, [
        ['update:modelValue', 9.75], ['update:modelValue', 9.5], ['update:modelValue', 9.25], ['change', 9.25],
    ])
    assert.deepEqual(pulses, [])
})

test('Stepper 从零长按到上限停住，释放后可立即反向，关闭数字动画仍能步进', async t => {
    const { start, tick, model, end, events, instant } = await setup(t, { variant: 'collapsible', animated: false, max: 3, step: 2 })
    start()
    tick(350)
    tick(150)
    tick(600)
    assert.equal(model.atMax.value, true)
    assert.equal(instant.value, true)
    assert.deepEqual(events, [['update:modelValue', 2], ['update:modelValue', 3]])
    end()
    start()
    end()
    start(-1)
    end()
    assert.deepEqual(events.slice(2), [['change', 3], ['update:modelValue', 2], ['change', 2]])
})

test('Stepper 忽略第二指的移动、取消和抬起，负标识的首指仍可松手提交', async t => {
    const { touchStart, touchMove, touchEnd, start, end, active, events } = await setup(t, { modelValue: 5 })
    const first = touch().touches[0]
    const second = touch(0, 60).touches[0]
    const both = { touches: [first, second], changedTouches: [second] }
    touchStart(both, -1)
    assert.equal(active.value, 0)
    start()
    for (const cancel of [true, false]) {
        touchStart(both, -1)
        touchMove(both)
        touchEnd({ touches: [first], changedTouches: [second] }, cancel)
        assert.equal(active.value, 1)
        assert.deepEqual(events, [])
    }
    end()
    await nextTick()
    assert.deepEqual(events, [['update:modelValue', 6], ['change', 6]])
})

test('Stepper 系统取消、滚动及松手才越过阈值均不误触，下一次轻微移动仍可点按', async t => {
    const { start, end, touchMove, touchEnd, tick, events, pulses } = await setup(t)
    start()
    end(true)
    start()
    touchMove(touch(-1, 0, -6))
    tick(500)
    end()
    start()
    touchEnd(touch(-1, 6, 0, true), false)
    tick(500)
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
    start()
    touchMove(touch(-1, 5, -5))
    end()
    assert.deepEqual(events, [['update:modelValue', 1], ['change', 1]])
})

test('Stepper 小程序长按中途滚动或取消，只结算已同步的值', async t => {
    const { start, tick, touchMove, end, events } = await setup(t, {}, new Set(['MP-WEIXIN']))
    start()
    tick(350)
    touchMove(touch(-1, 0, 20))
    tick(600)
    end()
    start()
    tick(350)
    end(true)
    tick(600)
    assert.deepEqual(events, [
        ['update:modelValue', 1], ['change', 1], ['update:modelValue', 2], ['change', 2],
    ])
})

test('Stepper 聚焦保留原值，再次点入不重置草稿，确认和失焦只提交一次', async t => {
    const { model, input, events, instant } = await setup(t, { editable: true, modelValue: 12.25, step: 0.25, unit: 'kg' })
    model.beginEdit()
    model.onFocus()
    model.onFocus()
    assert.equal(model.draft.value, '12.25')
    input('13.14')
    model.beginEdit()
    assert.equal(model.draft.value, '13.14')
    assert.equal(model.value.value, 12.25)
    assert.deepEqual(events, [['focus']])
    model.finishEdit(true)
    model.finishEdit(true)
    await nextTick()
    assert.equal(model.editing.value, false)
    assert.equal(instant.value, true)
    assert.deepEqual(events, [['focus'], ['update:modelValue', 13.25], ['change', 13.25], ['blur']])
})

test('Stepper 按输入草稿预览上下限和末档，空值仍沿用已确认值，输入不提前提交', async t => {
    const { model, input, events, atMin, atMax, start, end } =
        await setup(t, { modelValue: 0, max: 10, step: 3, editable: true })
    model.beginEdit()
    for (const [text, low, high] of [['6', false, false], ['1', true, false], ['9.5', false, true],
        ['99', false, true], ['-', true, false], ['', true, false]]) {
        input(text)
        assert.deepEqual([atMin.value, atMax.value], [low, high])
        assert.equal(model.value.value, 0)
    }
    assert.deepEqual(events, [])
    input('6')
    start(-1)
    await nextTick()
    end()
    await nextTick()
    assert.equal(model.value.value, 3)
    assert.deepEqual(events, [['update:modelValue', 6], ['change', 6], ['update:modelValue', 3], ['change', 3]])
})

test('Stepper 拒绝的按键和输入均保留父值，允许下一次反向调整，拒绝时不轻震', async t => {
    const { model, start, end, events, pulses } =
        await setup(t, { modelValue: 2, editable: true }, undefined, (next, current) => next <= 2 ? next : current)
    start()
    end()
    await nextTick()
    assert.equal(model.value.value, 2)
    assert.deepEqual(events.splice(0), [['update:modelValue', 3]])
    assert.deepEqual(pulses, [])
    model.beginEdit()
    model.onFocus()
    model.finishEdit(true, '8')
    await nextTick()
    assert.equal(model.value.value, 2)
    assert.deepEqual(events.splice(0), [['focus'], ['update:modelValue', 8], ['blur']])
    start(-1)
    end()
    await nextTick()
    assert.equal(model.value.value, 1)
    assert.deepEqual(events, [['update:modelValue', 1], ['change', 1]])
    assert.deepEqual(pulses, ['light'])
})

test('Stepper 受控长按遇到拒绝停止请求，只提交最后被接收的一档', async t => {
    const { model, start, end, tick, events } =
        await setup(t, { modelValue: 1 }, undefined, (next, current) => next <= 2 ? next : current)
    start()
    tick(350)
    await nextTick()
    tick(150)
    await nextTick()
    tick(600)
    end()
    await nextTick()
    assert.equal(model.value.value, 2)
    assert.deepEqual(events, [['update:modelValue', 2], ['update:modelValue', 3], ['change', 2]])
})

test('Stepper 受控输入以父级修正后的结果提交，卸载不会补交旧请求', async t => {
    const { model, events, unmount } = await setup(t, { modelValue: 2, editable: true }, undefined, next => Math.min(8, next))
    model.beginEdit()
    model.finishEdit(true, '10')
    await nextTick()
    assert.equal(model.value.value, 8)
    assert.deepEqual(events.splice(0), [['update:modelValue', 10], ['change', 8]])
    model.beginEdit()
    model.finishEdit(true, '5')
    unmount()
    await nextTick()
    assert.deepEqual(events, [['update:modelValue', 5]])
})

test('Stepper 两种一体式平分数字和单位两侧留白，转为只读或禁用时保留原宽', async t => {
    const { digitStyle, unitStyle, set, model, input } =
        await setup(t, { variant: 'pill', modelValue: 8.5, min: 0.5, step: 0.25, max: 23, unit: 'kg', editable: true })
    const widths = () => [parseFloat(digitStyle.value.width), parseFloat(unitStyle.value.marginRight)]
    for (const shape of ['default', 'round']) {
        await set({ shape })
        const before = widths()
        assert.equal(before[0] - before[1], Math.ceil(3.5 * 0.64 * 15))
        model.beginEdit()
        assert.deepEqual(widths(), before)
        input('10.25')
        const after = widths()
        assert.equal(after[0] - after[1], Math.ceil(4.5 * 0.64 * 15))
        assert.equal(after[0] + after[1], before[0] + before[1])
        model.finishEdit(false)
        for (const key of ['readonly', 'disabled']) {
            await set({ [key]: true })
            assert.deepEqual(widths(), before)
            await set({ [key]: false })
        }
    }
    await set({ min: -23, modelValue: -8.5 })
    const [number, inset] = widths()
    assert.equal(number - inset, Math.ceil((0.45 + 3 * 0.64 + 0.32) * 15))
})

test('Stepper 只有可编辑的 split 为笔形提示留位，聚焦后数字仍靠右，下划线与数字同色且不随按钮换色', async t => {
    const { inlineEdit, numberStyle, digitStyle, inputStyle, focusStyle, hintColor, model, set, events } =
        await setup(t, { max: 10, unit: '位' })
    assert.equal(inlineEdit.value, false)
    assert.deepEqual(numberStyle.value, {})
    await set({ editable: true })
    assert.equal(inlineEdit.value, true)
    const width = numberStyle.value.width
    assert.ok(parseFloat(width) > parseFloat(digitStyle.value.width))
    const hint = hintColor.value
    assert.ok(hint)
    model.beginEdit()
    assert.equal(numberStyle.value.width, width)
    assert.equal(inputStyle.value.textAlign, 'right')
    assert.equal(focusStyle.value.width, inputStyle.value.width)
    const text = inputStyle.value.color
    assert.notEqual(text, hint)
    assert.equal(focusStyle.value.backgroundColor, text)
    await set({ color: 'purple' })
    assert.equal(focusStyle.value.backgroundColor, text)
    assert.equal(hintColor.value, hint)
    await set({ readonly: true })
    assert.equal(inlineEdit.value, false)
    assert.equal(numberStyle.value.width, width)
    await set({ readonly: false, disabled: true })
    assert.equal(inlineEdit.value, false)
    assert.equal(numberStyle.value.width, width)
    for (const variant of ['pill', 'collapsible']) {
        await set({ disabled: false, variant })
        assert.equal(inlineEdit.value, false)
        assert.deepEqual(numberStyle.value, {})
    }
    assert.deepEqual(events, [])
})

test('Stepper 两位上限仍可看清五位草稿，长输入有界扩展，提交后才限制数值', async t => {
    const { inputStyle, digitStyle, model, input, set, events } = await setup(t, { editable: true, max: 10, modelValue: 2 })
    for (const [size, font] of [['small', 13], ['default', 15], ['large', 17]]) {
        await set({ size })
        const width = digitStyle.value.width
        assert.ok(parseFloat(width) > font * 0.64 * 5)
        model.beginEdit()
        input('12345')
        assert.equal(inputStyle.value.width, width)
        assert.equal(model.value.value, 2)
        input('12345678')
        const expanded = parseFloat(inputStyle.value.width)
        assert.ok(expanded > parseFloat(width))
        input('9'.repeat(80))
        assert.equal(parseFloat(inputStyle.value.width), expanded)
        model.finishEdit(false)
        assert.equal(digitStyle.value.width, width)
    }
    model.beginEdit()
    input('12345')
    model.finishEdit(true)
    await nextTick()
    assert.deepEqual(events, [['update:modelValue', 10], ['change', 10]])
})

test('Stepper 可编辑的三种布局都能提交五位数，已确认的长数值不受草稿扩展上限限制', async t => {
    const { inputStyle, digitStyle, model, input, set, events } = await setup(t, { editable: true, max: 99999 })
    for (const variant of ['split', 'pill', 'collapsible']) {
        await set({ variant, modelValue: 1 })
        const width = digitStyle.value.width
        model.beginEdit()
        input('12345')
        assert.equal(inputStyle.value.width, width)
        model.finishEdit(true)
        await nextTick()
        assert.equal(digitStyle.value.width, width)
        assert.deepEqual(events.splice(0), [['update:modelValue', 12345], ['change', 12345]])
        await set({ modelValue: 12345 })
    }
    await set({ max: 9999999999, modelValue: 1234567890 })
    assert.ok(parseFloat(digitStyle.value.width) >= 10 * 0.64 * 15)
})

test('Stepper 快速确认采用事件终值，输入节流和迟到的失焦不会截断或覆盖小数', async t => {
    const { model, input, events, digitStyle } = await setup(t, { variant: 'pill', editable: true, max: 23, step: 0.25, modelValue: 8.5 })
    const before = digitStyle.value.width
    model.beginEdit()
    assert.equal(model.draft.value, '8.50')
    input('8')
    model.finishEdit(true, '8.72')
    input('8.7')
    model.finishEdit(true, '8')
    await nextTick()
    assert.equal(digitStyle.value.width, before)
    assert.deepEqual(events, [['update:modelValue', 8.75], ['change', 8.75]])
})

test('Stepper Web 快速输入后直接点加号，使用焦点框中的完整小数再步进', async t => {
    const previous = { window: globalThis.window, document: globalThis.document, HTMLInputElement: globalThis.HTMLInputElement }
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete globalThis[key]
            else globalThis[key] = value
        }
    })
    globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) }
    globalThis.HTMLInputElement = class { value = '12.25' }
    globalThis.document = { activeElement: new HTMLInputElement() }
    const { start, end, model, input, events } = await setup(t, {
        editable: true, modelValue: 8.5, step: 0.25, variant: 'pill'
    }, new Set(['WEB']))
    model.beginEdit()
    model.onFocus()
    input('1')
    start()
    await nextTick()
    end()
    await nextTick()
    assert.deepEqual(events, [
        ['focus'], ['update:modelValue', 12.25], ['change', 12.25], ['blur'], ['update:modelValue', 12.5], ['change', 12.5]
    ])
})

test('Stepper 极小步长在编辑时展开为十进制，空值终态仍恢复原值', async t => {
    const { model, input, events } = await setup(t, { editable: true, min: -1e-7, step: 1e-8 })
    model.beginEdit()
    assert.equal(model.draft.value, '-0.00000010')
    input('1')
    model.finishEdit(true, '')
    assert.equal(model.value.value, -1e-7)
    assert.deepEqual(events, [])
})

test('Stepper 清空、无效值和同值只通知焦点变化，越界输入提交到边界', async t => {
    const { model, input, events } = await setup(t, { modelValue: 5, max: 8, editable: true })
    for (const text of ['', '-', '5.0', '99']) {
        model.beginEdit()
        assert.equal(model.draft.value, '5')
        model.onFocus()
        input(text)
        model.finishEdit(true)
        await nextTick()
        const changed = text === '99' ? [['update:modelValue', 8], ['change', 8]] : []
        assert.deepEqual(events.splice(0), [['focus'], ...changed, ['blur']])
    }
    assert.equal(model.value.value, 8)
})

test('Stepper 编辑时点加号先提交草稿，迟到的失焦不会覆盖步进结果', async t => {
    const { model, start, end, input, events } = await setup(t, { modelValue: 2, editable: true })
    model.beginEdit()
    model.onFocus()
    input('9')
    start()
    await nextTick()
    model.finishEdit(true)
    end()
    await nextTick()
    assert.deepEqual(events, [
        ['focus'], ['update:modelValue', 9], ['change', 9], ['blur'], ['update:modelValue', 10], ['change', 10],
    ])
})

test('Stepper 关闭编辑或外部改值取消草稿，禁用与只读同时阻止加减和输入', async t => {
    const { model, start, tick, end, input, set, events } = await setup(t, { editable: true, modelValue: 2 })
    for (const change of [{ editable: false }, { modelValue: 7 }, { disabled: true }, { readonly: true }]) {
        await set({ editable: true, disabled: false, readonly: false, modelValue: 2 })
        model.beginEdit()
        model.onFocus()
        input('4')
        await set(change)
        assert.equal(model.editing.value, false)
        model.finishEdit(true)
        if (change.disabled || change.readonly) {
            model.beginEdit()
            assert.equal(model.editing.value, false)
            start()
            tick(500)
            end()
        }
        assert.equal(model.value.value, change.modelValue ?? 2)
        assert.deepEqual(events.splice(0), [['focus'], ['blur']])
    }
})

test('Stepper 切换外观、形状或锁定状态停止连按，外部新值与范围优先，松手不重复通知', async t => {
    const { model, start, tick, end, set, active, events } = await setup(t)
    for (const change of [{ variant: 'pill' }, { shape: 'round' }, { disabled: true }, { readonly: true }, { modelValue: 20 }, { max: 3 }]) {
        await set({ disabled: false, readonly: false })
        const next = model.value.value + 1
        start()
        tick(350)
        await set(change)
        assert.equal(active.value, 0)
        tick(500)
        end()
        assert.equal(model.value.value, change.max ?? change.modelValue ?? next)
        assert.deepEqual(events.splice(0), [['update:modelValue', next]])
    }
})

test('Stepper 同页重挂共用显隐回调，挤压与收展共用一帧，单独卸载不打断另一项', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const frames = new Map(), hides = [], shows = []
    const { requestAnimationFrame, cancelAnimationFrame } = globalThis
    let id = 0
    globalThis.requestAnimationFrame = fn => { frames.set(++id, fn); return id }
    globalThis.cancelAnimationFrame = key => frames.delete(key)
    t.after(() => Object.assign(globalThis, { requestAnimationFrame, cancelAnimationFrame }))
    const Stepper = await loadComponent(mioSource('components/mio-stepper/mio-stepper.uvue'), {
        onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) }
    })
    const split = configNode(Stepper)
    const row = configNode(Stepper, { variant: 'collapsible', modelValue: 0 })
    const mounted = ref(true)
    mountConfigTree(t, () => h('view', [mounted.value && split.render(), row.render()]))
    split.state.touchStart(touch(), 1)
    row.props.modelValue = 1
    await nextTick()
    assert.equal(frames.size, 1)
    const [key, draw] = frames.entries().next().value
    frames.delete(key)
    t.mock.timers.tick(40)
    draw()
    assert.ok(split.state.offset.value < 0)
    assert.equal(row.state.reveal.value, 1 - (1 - 40 / 200) ** 3)
    mounted.value = false
    await nextTick()
    assert.equal(frames.size, 1)
    mounted.value = true
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [1, 1])
    split.state.touchStart(touch(), 1)
    await nextTick()
    const stale = frames.values().next().value
    hides[0]()
    assert.equal(frames.size, 0)
    assert.equal(split.state.active.value, 0)
    assert.equal(row.state.reveal.value, 1)
    row.props.modelValue = 0
    await nextTick()
    stale()
    assert.equal(frames.size, 0)
    assert.equal(row.state.visible.value, false)
    shows[0]()
    await nextTick()
    assert.equal(frames.size, 0)
})

test('Stepper 微信离页后数量跨零直接落位，返回不补播，下一次操作照常收展', async t => {
    const { set, hide, show, tick, visible, reveal, readout, events } =
        await setup(t, { variant: 'collapsible', modelValue: 2 }, new Set(['MP-WEIXIN']))
    hide()
    await set({ modelValue: 0 })
    assert.equal(visible.value, false)
    await set({ modelValue: 3 })
    assert.equal(reveal.value, 1)
    assert.equal(readout.value.value, 3)
    show()
    await nextTick()
    tick(48)
    assert.equal(reveal.value, 1)
    await set({ modelValue: 0 })
    tick(48)
    assert.ok(reveal.value > 0 && reveal.value < 1)
    tick(200)
    assert.equal(visible.value, false)
    assert.deepEqual(events, [])
})

test('Stepper 离页与卸载清理在途手势和计时器，迟到的松手不改值', async t => {
    const { start, end, tick, hide, show, unmount, events } = await setup(t)
    start()
    tick(349)
    hide()
    tick(500)
    end()
    assert.deepEqual(events, [])
    show()
    start()
    tick(350)
    unmount()
    tick(500)
    end()
    assert.deepEqual(events, [['update:modelValue', 1]])
})

test('Stepper Web 主键连按、拖离、滚动、失焦和卸载均回收监听，触摸合成的鼠标事件不再加一次', async t => {
    const previous = globalThis.window
    const host = globalThis.window = new EventTarget()
    const listen = t.mock.method(host, 'addEventListener')
    host.matchMedia = () => ({ matches: false, addEventListener() {} })
    t.after(() => {
        if (previous === undefined) delete globalThis.window
        else globalThis.window = previous
    })
    const { start, end, tick, mouseDown, unmount, events } = await setup(t, {}, new Set(['WEB']))
    const scroller = new EventTarget()
    const left = { clientX: 20, clientY: 80, button: 0, composedPath: () => [scroller, host] }
    // 松手、拖动与失焦从浏览器窗口派发。
    function dispatch(name, overrides = {}) {
        host.dispatchEvent(Object.assign(new Event(name), left, overrides))
    }
    // 未结束的鼠标操作才能保留窗口级监听。
    function checkReleased() {
        for (const name of ['mouseup', 'mousemove', 'blur', 'scroll']) assert.equal(getEventListeners(host, name).length, 0)
    }
    mouseDown({ ...left, button: 2 }, 1)
    checkReleased()
    start()
    end()
    mouseDown(left, 1)
    dispatch('mouseup')
    assert.deepEqual(events.splice(0), [['update:modelValue', 1], ['change', 1]])
    tick(700)
    mouseDown(left, 1)
    tick(350)
    tick(150)
    dispatch('mouseup')
    assert.deepEqual(events.splice(0), [['update:modelValue', 2], ['update:modelValue', 3], ['change', 3]])
    checkReleased()
    mouseDown(left, 1)
    dispatch('mousemove', { clientX: 26 })
    checkReleased()
    mouseDown(left, 1)
    dispatch('blur')
    checkReleased()
    mouseDown(left, 1)
    tick(100)
    dispatch('scroll')
    checkReleased()
    dispatch('mouseup')
    tick(500)
    assert.deepEqual(events, [])
    mouseDown(left, 1)
    tick(350)
    // Node 的 EventTarget 没有祖先链，核对捕获选项后模拟嵌套容器的非冒泡滚动。
    const registration = listen.mock.calls.findLast(call => call.arguments[0] === 'scroll')
    const [, scroll, options] = registration.arguments
    assert.ok(options === true || options?.capture)
    scroll({ target: new EventTarget() })
    tick(150)
    scroll({ target: scroller })
    checkReleased()
    dispatch('mouseup')
    tick(500)
    assert.deepEqual(events.splice(0), [['update:modelValue', 4], ['update:modelValue', 5], ['change', 5]])
    mouseDown(left, 1)
    unmount()
    checkReleased()
    tick(500)
    dispatch('mouseup')
    assert.deepEqual(events, [])
})
