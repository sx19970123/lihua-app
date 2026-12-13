import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { ref } from 'vue'
import { mount } from './runtime.mjs'

const rect = { left: 40, top: 120, width: 208, height: 4 * 52 }

// 在菜单所在页面的坐标系内模拟一次触点变更。
function touch(row, offset = 0, x = 80, identifier = -1) {
    const point = { identifier, clientX: x, clientY: rect.top + row * 52 + 26 + offset }
    return { touches: [point], changedTouches: [point], preventDefault() {}, stopPropagation() {} }
}

// 松手时最后的位置只保存在 changedTouches。
function lift(...args) {
    return { ...touch(...args), touches: [] }
}

// 只替换外部滚动状态、几何读数和震动设备。
async function fixture(t, scrollable = false) {
    const options = [
        { key: 0, label: '第一项', checked: true },
        { key: 'second', label: '第二项' },
        { key: 'disabled', label: '禁用', disabled: true },
        { key: 'last', label: '最后一项' }
    ]
    const pulses = []
    const interactive = ref(true)
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const { state, props, events } = await mount(t, 'menu', { options }, {
        onPageHide() {}, usePopoverScrollable: () => ref(scrollable), usePopoverInteractive: () => interactive
    })
    state.list.value = { getBoundingClientRectAsync: async () => rect }
    return { state, props, events, options, pulses, interactive }
}

test('菜单滑选超过 5px 仍高亮，跨项才轻震，松手后只提交最终项一次', async t => {
    const { state, events, options, pulses } = await fixture(t)
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchMove(touch(0, 16))
    assert.equal(state.activeIndex.value, 0)
    assert.deepEqual(pulses, [])
    state.onTouchMove(touch(1))
    state.onTouchMove(touch(1, 12))
    assert.equal(state.activeIndex.value, 1)
    assert.deepEqual(pulses, ['light'])
    state.onTouchMove(touch(0))
    state.onTouchMove(touch(1))
    assert.deepEqual(events, [])
    state.onTouchEnd(lift(1))
    await flush()
    state.onClick(0)
    assert.equal(state.activeIndex.value, -1)
    assert.deepEqual(pulses, ['light', 'light', 'light'])
    assert.deepEqual(events, [['select', options[1]]])
})

test('滑到禁用项或移出菜单后松手不选择，也不触发原行的合成点击', async t => {
    const { state, events, pulses } = await fixture(t)
    for (const target of [[2], [1, 0, rect.left - 1], [4]]) {
        state.onTouchStart(touch(1), 1)
        await flush()
        state.onTouchMove(touch(...target))
        assert.equal(state.activeIndex.value, -1)
        state.onTouchEnd(lift(...target))
        await flush()
        state.onClick(1)
    }
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
})

test('其他触点抬起不提交，系统取消后清除滑选', async t => {
    const { state, events } = await fixture(t)
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchMove(touch(1))
    state.onTouchEnd({ ...lift(3, 0, 80, 0), touches: touch(1).touches })
    assert.deepEqual(events, [])
    assert.equal(state.activeIndex.value, 1)
    state.onTouchCancel(lift(1))
    state.onClick(0)
    assert.equal(state.activeIndex.value, -1)
    assert.deepEqual(events, [])
})

test('量测晚回时忽略已取消的手势，快速松手仍按末点选择', async t => {
    const { state, events, options, pulses } = await fixture(t)
    const stale = Promise.withResolvers()
    const latest = Promise.withResolvers()
    state.list.value.getBoundingClientRectAsync = () => stale.promise
    state.onTouchStart(touch(0), 0)
    state.onTouchMove(touch(1))
    state.onTouchCancel(lift(1))
    state.list.value.getBoundingClientRectAsync = () => latest.promise
    state.onTouchStart(touch(1), 1)
    state.onTouchMove(touch(2))
    state.onTouchEnd(lift(3))
    stale.resolve(rect)
    await flush()
    assert.deepEqual(events, [])
    latest.resolve(rect)
    await flush()
    assert.deepEqual(events, [['select', options[3]]])
    assert.deepEqual(pulses, ['light'])
})

test('可滚动菜单滑动不高亮、不轻震，普通点击仍可选择', async t => {
    const { state, events, options, pulses } = await fixture(t, true)
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchMove(touch(3))
    assert.equal(state.activeIndex.value, -1)
    state.onTouchEnd(lift(3))
    await flush()
    state.onClick(0)
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
    state.onTouchStart(touch(1), 1)
    state.onTouchEnd(lift(1))
    state.onClick(1)
    assert.deepEqual(events, [['select', options[1]]])
})

test('菜单量测失败时仍可轻点，滑动无法确定目标时不提交', async t => {
    const { state, events, options, pulses } = await fixture(t)
    state.list.value.getBoundingClientRectAsync = async () => null
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchEnd(lift(0))
    state.onClick(0)
    state.onTouchStart(touch(1), 1)
    await flush()
    state.onTouchMove(touch(3))
    state.onTouchEnd(lift(3))
    state.onClick(1)
    assert.deepEqual(events, [['select', options[0]]])
    assert.deepEqual(pulses, [])
})

test('菜单等待超时或选项重排会作废旧触点', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const { state, events, pulses } = await fixture(t)
    const late = Promise.withResolvers()
    state.list.value.getBoundingClientRectAsync = () => late.promise
    state.onTouchStart(touch(0), 0)
    state.onTouchEnd(lift(3))
    t.mock.timers.tick(300)
    late.resolve(rect)
    await flush()
    assert.equal(state.activeIndex.value, -1)
    state.list.value.getBoundingClientRectAsync = async () => rect
    state.onTouchStart(touch(0), 0)
    await flush()
    state.props.options.reverse()
    state.onTouchEnd(lift(3))
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
})

test('弹层开合时屏蔽菜单，收起立即取消滑选和等待量测的提交', async t => {
    const { state, events, options, pulses, interactive } = await fixture(t)
    interactive.value = false
    state.onClick(1)
    state.onTouchStart(touch(0), 0)
    assert.equal(state.activeIndex.value, -1)
    interactive.value = true
    state.onTouchEnd(lift(0))
    state.onClick(0)
    state.onTouchStart(touch(1), 1)
    assert.equal(state.activeIndex.value, 1)
    interactive.value = false
    assert.equal(state.activeIndex.value, -1)
    interactive.value = true
    state.onTouchEnd(lift(1))
    state.onClick(1)
    const late = Promise.withResolvers()
    state.list.value.getBoundingClientRectAsync = () => late.promise
    state.onTouchStart(touch(0), 0)
    state.onTouchEnd(lift(3))
    interactive.value = false
    interactive.value = true
    late.resolve(rect)
    await flush()
    state.onClick(0)
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
    state.onTouchStart(touch(1), 1)
    state.onTouchEnd(lift(1))
    assert.deepEqual(events, [['select', options[1]]])
})

test('只有量测失败或超时才容忍 5px 内的抖动，有矩形时轻微跨行仍按末点提交', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const { state, events, options, pulses } = await fixture(t)
    state.onTouchStart(touch(0, 25), 0)
    state.onTouchEnd(lift(1, -25))
    await flush()
    state.list.value.getBoundingClientRectAsync = async () => null
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchEnd(lift(0, 5))
    state.onTouchStart(touch(1), 1)
    state.onTouchEnd(lift(1, 1))
    await flush()
    state.list.value.getBoundingClientRectAsync = () => new Promise(() => {})
    state.onTouchStart(touch(3), 3)
    state.onTouchEnd(lift(3, -2))
    t.mock.timers.tick(180)
    state.onTouchStart(touch(1), 1)
    state.onTouchMove(touch(1, 6))
    state.onTouchEnd(lift(1, 1))
    t.mock.timers.tick(180)
    assert.deepEqual(events, [1, 0, 1, 3].map(index => ['select', options[index]]))
    assert.deepEqual(pulses, ['light'])
})

test('手势期间同步处理重排和禁用，修改勾选等显示属性不打断滑选', async t => {
    const { state, events, options } = await fixture(t)
    state.onTouchStart(touch(0), 0)
    state.props.options[0].checked = false
    state.onTouchEnd(lift(0))
    state.onTouchStart(touch(1), 1)
    state.props.options[1].disabled = true
    assert.equal(state.activeIndex.value, -1)
    state.props.options[1].disabled = false
    state.onTouchEnd(lift(1))
    state.onClick(1)
    assert.deepEqual(events, [['select', options[0]]])
})

test('手势期间重建等价选项保留滑选，松手交付最新文案，键或禁用状态改变则取消', async t => {
    const { state, props, events, pulses } = await fixture(t)
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchMove(touch(1))
    props.options = props.options.map(item => ({ ...item, disabled: !!item.disabled, label: item.label + '！' }))
    await flush()
    assert.equal(state.activeIndex.value, 1)
    state.onTouchEnd(lift(1))
    assert.deepEqual(events, [['select', props.options[1]]])
    assert.deepEqual(pulses, ['light'])
    for (const patch of [{ key: 'changed' }, { disabled: true }]) {
        state.onTouchStart(touch(1), 1)
        props.options = props.options.map((item, i) => i === 1 ? { ...item, ...patch } : item)
        await flush()
        assert.equal(state.activeIndex.value, -1)
        state.onTouchEnd(lift(1))
        state.onClick(1)
        assert.equal(events.length, 1)
    }
})

test('第二指落在菜单外，滑动或松手检测到多指时不提交原选项', async t => {
    const { state, events } = await fixture(t)
    const other = touch(3, 0, 300, 18).touches
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchMove({ ...touch(1), touches: [...touch(1).touches, ...other] })
    assert.equal(state.activeIndex.value, -1)
    state.onTouchEnd(lift(1))
    state.onClick(0)
    state.onTouchStart(touch(1), 1)
    state.onTouchEnd({ ...lift(1), touches: other })
    state.onClick(1)
    assert.deepEqual(events, [])
})
