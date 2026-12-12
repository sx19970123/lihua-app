import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { normalizeTime } = await import(mioSource('utils/mio/time.ts'))

test('时间边界按起止方向补位，拒绝日期进位和非法分秒', () => {
    assert.equal(normalizeTime('07', 'second'), '07:00:00')
    assert.equal(normalizeTime('07:13', 'second', true), '07:13:59')
    assert.equal(normalizeTime('07:13:48', 'minute'), '07:13')
    for (const invalid of ['24:00:00', '12:60', '05:35:60', '00:00:00:00']) {
        assert.equal(normalizeTime(invalid, 'second'), '00:00:00')
        assert.equal(normalizeTime(invalid, 'minute', true), '23:59')
    }
})

test('时间滚轮默认启用系统模式，精度和外部赋值同步时不回发', async t => {
    const { state, props, events } = await mount(t, 'time-picker', { modelValue: '23:59:59' })
    assert.equal(state.props.useNative, true)
    assert.deepEqual(state.columns.value.map(c => [c.value, c.options.length]), [['23', 24], ['59', 60], ['59', 60]])
    Object.assign(props, { useNative: false, precision: 'minute', modelValue: '07:08' })
    await nextTick()
    assert.equal(state.props.useNative, false)
    assert.deepEqual(state.columns.value.map(c => c.value), ['07', '08'])
    state.onSelect(2, '35')
    assert.deepEqual(events, [])
    state.onSelect(1, '09')
    assert.deepEqual(events, [['update:modelValue', '07:09'], ['change', '07:09']])
    await nextTick()
    assert.equal(state.selected.value, '07:08')
})

test('时间滚轮限制同日端点，选小时后一起修正分钟和秒', async t => {
    const { props, state, events } = await mount(t, 'time-picker', {
        min: '09:45:13', max: '11:05:27', modelValue: '10:16:00'
    })
    assert.deepEqual(state.columns.value[0].options.map(row => row.value), ['09', '10', '11'])
    state.onSelect(0, '08')
    state.onSelect(0, '09')
    assert.deepEqual(events, [['update:modelValue', '09:45:13'], ['change', '09:45:13']])
    props.modelValue = events[0][1]
    await nextTick()
    assert.deepEqual(state.columns.value.map(c => c.options[0].value), ['09', '45', '13'])
    state.onSelect(2, '12')
    state.onSelect(0, '11')
    assert.deepEqual(events.slice(2), [['update:modelValue', '11:05:27'], ['change', '11:05:27']])
    props.modelValue = events[2][1]
    await nextTick()
    assert.deepEqual(state.columns.value.map(c => c.options.at(-1).value), ['11', '05', '27'])
    props.min = props.max
    await nextTick()
    assert.deepEqual(state.columns.value.map(c => c.options.length), [1, 1, 1])
    props.min = '12:00:00'
    await nextTick()
    assert.ok(state.columns.value.every(c => c.options.every(row => row.disabled)))
    state.onSelect(0, '10')
    assert.equal(events.length, 4)
})

test('时间滚轮支持同一次更新内多列停稳、单列小时和无绑定选择', async t => {
    const { state, props, events } = await mount(t, 'time-picker', { modelValue: '00:00:00' })
    state.onSelect(0, '08')
    state.onSelect(1, '15')
    state.onSelect(2, '30')
    assert.equal(events.at(-1)[1], '08:15:30')
    Object.assign(props, { precision: 'hour', modelValue: undefined, min: '08', max: '12' })
    await nextTick()
    assert.equal(state.selected.value, '08')
    state.onSelect(0, '10')
    await nextTick()
    assert.equal(state.selected.value, '10')
    assert.deepEqual(events.slice(-2), [['update:modelValue', '10'], ['change', '10']])
})

test('独立时间按绑定格式读写，滚轮按标准时间联动，省略格式时保持兼容', async t => {
    const { state, props, events } = await mount(t, 'time-picker', {
        valueFormat: 'HHmmss', modelValue: '082005', min: '081510', max: '10:22:55'
    })
    assert.equal(state.selected.value, '08:20:05')
    assert.deepEqual(state.columns.value.map(column => column.options[0].value), ['08', '15', '00'])
    state.onSelect(1, '15')
    assert.deepEqual(events, [['update:modelValue', '081510'], ['change', '081510']])
    Object.assign(props, { valueFormat: 'H时m分s秒', modelValue: '10时5分1秒' })
    await nextTick()
    assert.equal(state.selected.value, '10:05:01')
    assert.equal(events.length, 2)
    state.onSelect(2, '09')
    assert.deepEqual(events.at(-1), ['change', '10时5分9秒'])
})

test('独立滚轮切换绑定格式时保留内部时间，小时与分钟两档照常提交', async t => {
    const { state, props, events } = await mount(t, 'time-picker', { precision: 'minute', valueFormat: 'HHmm' })
    state.onSelect(0, '08')
    state.onSelect(1, '07')
    await nextTick()
    assert.deepEqual(events.at(-1), ['change', '0807'])
    Object.assign(props, { valueFormat: 'H时', precision: 'hour' })
    await nextTick()
    assert.equal(state.selected.value, '08')
    state.onSelect(0, '09')
    assert.deepEqual(events.at(-1), ['change', '9时'])
})
