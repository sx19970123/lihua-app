import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mioSource, mount } from './runtime.mjs'

test('日期时间范围先选日期，默认全天并遵守首尾边界', async t => {
	const { state, events } = await mount(t, 'datetime-picker', {
		mode: 'range', min: '2025-10-01 08:30:00', max: '2025-11-01 19:45:10'
	})
	assert.equal(state.points.value[0].time, '--:--:--')
	state.toggleClock(0)
	assert.equal(state.editing.value, false)
	state.chooseDates(['2025-10-01'])
	assert.deepEqual(state.selected.value, ['2025-10-01 08:30:00'])
	state.chooseDates(['2025-10-01', '2025-11-01'])
	assert.deepEqual(state.selected.value, ['2025-10-01 08:30:00', '2025-11-01 19:45:10'])
	state.chooseDates(['2025-10-08'])
	state.chooseDates(['2025-10-08', '2025-10-08'])
	assert.deepEqual(state.selected.value, ['2025-10-08 00:00:00', '2025-10-08 23:59:59'])
	state.clear()
	state.clear()
	assert.deepEqual(events.slice(-2), [['update:modelValue', []], ['change', []]])
	assert.equal(events.length, 10)
	await nextTick()
	assert.deepEqual(state.dateValue.value, [])
})

test('同日起止共用草稿，切换端点更新可选时间，外部修改边界时放弃草稿', async t => {
	const original = ['2024-02-29 09:00', '2024-02-29 20:00']
	const { state, events, props } = await mount(t, 'datetime-picker', {
		mode: 'range', precision: 'minute', modelValue: original, min: '2024-02-29 08:00'
	})
	state.toggleClock(0)
	assert.deepEqual(state.clock.value, { id: 1, min: '08:00', max: '20:00', value: '09:00' })
	state.editTime(state.clock.value.id, '21:00')
	state.editTime(state.clock.value.id, '09:60')
	assert.equal(state.clock.value.value, '09:00')
	state.editTime(state.clock.value.id, '13:35')
	state.toggleClock(1)
	assert.equal(state.clock.value.min, '13:35')
	state.editTime(1, '14:00')
	assert.equal(state.clock.value.value, '20:00')
	state.editTime(state.clock.value.id, '13:34')
	assert.equal(state.clock.value.value, '20:00')
	state.editTime(state.clock.value.id, '14:45')
	state.clear()
	state.chooseDates(['2024-03-01'])
	assert.deepEqual(state.points.value.map(point => point.time), ['13:35', '14:45'])
	assert.deepEqual(events, [])
	props.min = '2024-02-29 08:30'
	await nextTick()
	assert.equal(state.editing.value, false)
	state.editTime(state.clock.value.id, '20:30')
	assert.deepEqual(events, [])
	assert.deepEqual(state.selected.value, original)
	state.toggleClock(1)
	assert.equal(state.clock.value.value, '20:00')
	state.editTime(state.clock.value.id, '18:00')
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '18:00')
	state.toggleClock(0)
	const updated = ['2024-02-29 18:00', '2024-02-29 18:00']
	assert.deepEqual(events, [['update:modelValue', updated], ['change', updated]])
	assert.deepEqual(state.selected.value, original)
	props.modelValue = updated
	await nextTick()
	assert.deepEqual(state.selected.value, updated)
})

test('单选切换日期保留已有时间，外部变更或限制更新会放弃未提交的输入', async t => {
	const { state, events, props } = await mount(t, 'datetime-picker', {
		modelValue: '2025-10-05 15', precision: 'hour', max: '2025-10-10 12'
	})
	state.chooseDates('2025-10-10')
	assert.deepEqual(events[0], ['update:modelValue', '2025-10-10 12'])
	state.chooseDates('2025-10-09')
	assert.deepEqual(events[2], ['update:modelValue', '2025-10-09 15'])
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '16')
	props.modelValue = '2025-10-02 09'
	await nextTick()
	assert.equal(state.editing.value, false)
	state.toggleClock(0)
	assert.equal(state.clock.value.value, '09')
	props.min = '2025-10-02 10'
	await nextTick()
	assert.equal(state.editing.value, false)
	assert.deepEqual(state.selected.value, [])
	assert.equal(events.length, 4)
})

test('日期、月份与年份汇总按端点计数，定位不改变选值', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', {
		mode: 'range', precision: 'day', modelValue: ['2024-02-28', '2024-03-01']
	})
	assert.equal(state.count.value, '3 天')
	const visits = []
	state.calendar.value = { locate: date => visits.push(date) }
	state.locate('2024-03-01')
	assert.deepEqual(visits, ['2024-03-01'])
	state.toggleClock(1)
	assert.equal(state.editing.value, false)
	props.precision = 'month'
	props.modelValue = ['2024-12', '2025-01']
	await nextTick()
	assert.equal(state.count.value, '2 个月')
	props.precision = 'year'
	props.modelValue = ['2025', '2025']
	await nextTick()
	assert.equal(state.count.value, '1 年')
	assert.deepEqual(events, [])
})

test('无效日期、空时段和反向边界不产生选值', async t => {
	const { state, events, props } = await mount(t, 'datetime-picker', {
		precision: 'minute', min: '2025-02-28 12:00', max: '2025-02-28 09:00'
	})
	assert.deepEqual(state.calendarDisabledDates.value, ['2025-02-28'])
	state.chooseDates('2025-02-28')
	props.max = '2025-03-01'
	await nextTick()
	state.chooseDates('2025-02-29')
	state.chooseDates('2025-03-02')
	assert.deepEqual(events, [])
})

test('先编辑时间再反向选日，用户编辑过的时间随原日期移动', async t => {
	const { state } = await mount(t, 'datetime-picker', { mode: 'range' })
	state.chooseDates(['2025-10-10'])
	await nextTick()
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '08:10:30')
	state.toggleClock(0)
	state.chooseDates(['2025-10-08', '2025-10-10'])
	assert.deepEqual(state.selected.value, ['2025-10-08 00:00:00', '2025-10-10 08:10:30'])
	state.chooseDates(['2025-10-10'])
	assert.deepEqual(state.selected.value, ['2025-10-10 08:10:30'])
	state.chooseDates(['2025-10-08', '2025-10-10'])
	assert.deepEqual(state.selected.value, ['2025-10-08 00:00:00', '2025-10-10 08:10:30'])
	// 从新的日期重新开始时，仍按全天补齐。
	state.chooseDates(['2025-10-11'])
	state.chooseDates(['2025-10-08', '2025-10-11'])
	assert.deepEqual(state.selected.value, ['2025-10-08 00:00:00', '2025-10-11 23:59:59'])
})

test('日期组合连接日历选日和时间滚轮的实际事件，退场后释放滚轮', async t => {
	const { state, events } = await mount(t, 'datetime-picker', {
		precision: 'minute', min: '2025-10-09 09:15', max: '2025-10-09 16:30'
	})
	assert.deepEqual(state.panels.value, [])
	const calendar = await mount(t, 'calendar', {
		precision: state.bounds.value.date, modelValue: state.dateValue.value,
		min: state.bounds.value.min, max: state.bounds.value.max
	}, { useMioTheme: () => ({ isDark: false }) })
	calendar.state.choose('2025-10-09')
	assert.equal(calendar.events[0][0], 'update:modelValue')
	state.chooseDates(calendar.events[0][1])
	await nextTick()
	state.toggleClock(0)
	const [panel] = state.panels.value
	const time = await mount(t, 'time-picker', {
		precision: state.bounds.value.time, modelValue: panel.value, min: panel.min, max: panel.max
	})
	time.state.onSelect(0, '16')
	time.state.onSelect(1, '30')
	for (const [event, value] of time.events) {
		if (event === 'update:modelValue') state.editTime(panel.id, value)
	}
	assert.equal(events[0][1], '2025-10-09 09:15')
	state.toggleClock(0)
	assert.deepEqual(events.slice(-2), [['update:modelValue', '2025-10-09 16:30'], ['change', '2025-10-09 16:30']])
	state.releaseClock()
	assert.deepEqual(state.panels.value, [])
})

test('跨月切换保留两端草稿，再点高亮时间只提交一次，旧退场回调不影响重开', async t => {
	const original = ['2025-12-31 09:15', '2026-01-01 18:30']
	const { state, events, props } = await mount(t, 'datetime-picker', {
		mode: 'range', precision: 'minute', modelValue: original
	})
	const visits = []
	state.calendar.value = { locate: date => visits.push(date) }
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '08:00')
	state.toggleClock(1)
	state.locate('2026-01-15')
	assert.deepEqual(visits, ['2025-12-31', '2026-01-01'])
	assert.deepEqual(state.points.value.map(point => point.active), [false, true])
	assert.deepEqual(events, [])
	state.editTime(state.clock.value.id, '19:45')
	state.toggleClock(1)
	assert.equal(state.editing.value, false)
	state.editTime(state.clock.value.id, '20:00')
	const updated = ['2025-12-31 08:00', '2026-01-01 19:45']
	assert.deepEqual(events, [['update:modelValue', updated], ['change', updated]])
	props.modelValue = updated
	await nextTick()
	state.toggleClock(0)
	state.releaseClock()
	assert.equal(state.panels.value[0].value, '08:00')
})

test('单选再次点击当前时间即可收起，时间没变时不重复提交', async t => {
	const { state, events } = await mount(t, 'datetime-picker', { precision: 'minute' })
	state.chooseDates('2025-10-08')
	await nextTick()
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '11:45')
	state.toggleClock(0)
	await nextTick()
	assert.equal(state.editing.value, false)
	assert.deepEqual(state.selected.value, ['2025-10-08 11:45'])
	const count = events.length
	state.toggleClock(0)
	state.toggleClock(0)
	assert.equal(state.editing.value, false)
	assert.equal(events.length, count)
})

test('编辑时忽略清空，点高亮时间保存后可以立即清空', async t => {
	const { state, events } = await mount(t, 'datetime-picker', { precision: 'minute' })
	state.chooseDates('2025-10-08')
	await nextTick()
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '11:30')
	state.clear()
	assert.equal(state.editing.value, true)
	assert.equal(state.points.value[0].time, '11:30')
	state.toggleClock(0)
	await nextTick()
	assert.deepEqual(state.selected.value, ['2025-10-08 11:30'])
	state.clear()
	assert.deepEqual(state.selected.value, [])
	assert.deepEqual(events.slice(-2), [['update:modelValue', ''], ['change', '']])
})

test('底部留白收起年月层，编辑时点留白保存两端时间并忽略迟到的滚轮事件', async t => {
	const { state, events } = await mount(t, 'datetime-picker', {
		mode: 'range', precision: 'minute', modelValue: ['2025-10-01 08:00', '2025-10-24 18:00']
	})
	let collapsed = 0
	state.calendar.value = { collapse() { collapsed++ }, locate() {} }
	state.dismissPanel()
	assert.equal(collapsed, 1)
	state.toggleClock(0)
	state.editTime(state.clock.value.id, '09:30')
	state.toggleClock(1)
	const id = state.clock.value.id
	state.editTime(id, '17:15')
	assert.deepEqual(events, [])
	state.dismissPanel()
	assert.equal(state.editing.value, false)
	assert.equal(collapsed, 1)
	state.editTime(id, '18:30')
	state.saveClock()
	const saved = ['2025-10-01 09:30', '2025-10-24 17:15']
	assert.deepEqual(events, [['update:modelValue', saved], ['change', saved]])
})

test('日期时间预设先定起止顺序，纯日期按端点边界补齐，保留合法显式时间', async () => {
	const { datetimeBounds, selectPreset } = await import(mioSource('components/mio-datetime-picker/core/value.ts'))
	const first = '2024-02-29', last = '2024-03-01'
	const limits = datetimeBounds('minute', first + ' 09:15', last + ' 18:45')
	const reversed = Object.freeze([last, first])
	assert.deepEqual(selectPreset(reversed, 'range', limits), [first + ' 09:15', last + ' 18:45'])
	assert.deepEqual(selectPreset([last + ' 16:00', first], 'range', limits), [first + ' 09:15', last + ' 16:00'])
	assert.deepEqual(selectPreset([first + ' 10:30', first], 'range', limits), [first + ' 10:30', first + ' 23:59'])
	assert.deepEqual(selectPreset([last, last + ' 10:30'], 'range', limits), [last + ' 00:00', last + ' 10:30'])
	assert.deepEqual(selectPreset([last + ' 17:00', last + ' 11:00'], 'range', limits), [last + ' 11:00', last + ' 17:00'])
	assert.deepEqual(selectPreset(first, 'single', limits), [first + ' 09:15'])
	assert.deepEqual(selectPreset([first, first], 'range', datetimeBounds('second')), [first + ' 00:00:00', first + ' 23:59:59'])
	assert.deepEqual(selectPreset(last, 'single', datetimeBounds('hour')), [last + ' 00'])
	for (const [unit, value] of [['year', '2024'], ['month', '2024-02'], ['day', first]]) {
		assert.deepEqual(selectPreset(value, 'single', datetimeBounds(unit)), [value])
		assert.equal(selectPreset(value + ' 12:00', 'single', datetimeBounds(unit)), null)
	}
})

test('日期时间预设拒绝部分有效、错误精度、越界和空时段，不能意外清空或截断', async () => {
	const { datetimeBounds, selectPreset } = await import(mioSource('components/mio-datetime-picker/core/value.ts'))
	const day = '2025-10-09'
	const limits = datetimeBounds('minute', day + ' 09:15', day + ' 16:30')
	for (const value of ['', null, [day], '2025-10', '2025-02-29', '2025-10-10', day + ' 10', day + ' 10:00:00']) {
		assert.equal(selectPreset(value, 'single', limits), null)
	}
	for (const value of [day, [], [day], [day, day, day], [day, undefined], [day, day + ' 09:14'],
		[day + ' 16:31', day], [day, day + ' 12:60'], [day, '2025-10-10']]) {
		assert.equal(selectPreset(value, 'range', limits), null)
	}
	assert.equal(selectPreset([day, day], 'range', datetimeBounds('hour', day + ' 16', day + ' 09')), null)
})

test('日期时间操作默认关闭，无面板时只触发 action 并提供范围清空方法', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', {
		mode: 'range', modelValue: ['2025-10-01 09:00:00', '2025-10-24 18:00:00']
	})
	state.onAction()
	assert.deepEqual(events, [])
	props.showAction = true
	await nextTick()
	state.onAction()
	assert.equal(state.actionOpen.value, false)
	assert.deepEqual(events.map(([name]) => name), ['action'])
	events[0][1].clear()
	assert.deepEqual(events.slice(1), [['update:modelValue', []], ['change', []]])
})

test('限制收紧后清空隐藏的内部单选值，放宽限制不会恢复旧日期', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', { showAction: true })
	state.chooseDates('2025-10-08')
	props.min = '2025-11-01'
	await nextTick()
	assert.deepEqual(state.selected.value, [])
	state.onAction()
	events.at(-1)[1].clear()
	state.clear()
	assert.deepEqual(events.slice(3), [['update:modelValue', ''], ['change', '']])
	props.min = '2025-09-01'
	await nextTick()
	assert.deepEqual(state.selected.value, [])
})

test('限制收紧后显式清空受控范围，父级同步空数组后不重复提交', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', {
		mode: 'range', modelValue: ['2025-10-08 08:30:00', '2025-10-09 18:00:00']
	})
	props.max = '2025-10-01'
	await nextTick()
	assert.deepEqual(state.selected.value, [])
	assert.deepEqual(events, [])
	state.clear()
	assert.deepEqual(events, [['update:modelValue', []], ['change', []]])
	props.modelValue = events[0][1]
	props.max = '2025-10-31'
	await nextTick()
	state.clear()
	assert.deepEqual(state.selected.value, [])
	assert.equal(events.length, 2)
})

test('日期时间面板回填遵守时分边界，点留白、二次点击和切换精度均可关闭', async t => {
	const limits = ['2025-10-01 09:30', '2025-11-02 18:00']
	const { state, props, events } = await mount(t, 'datetime-picker', {
		showAction: true, mode: 'range', precision: 'minute', min: limits[0], max: limits[1]
	}, {}, { 'action-panel': () => null })
	const visits = []
	state.calendar.value = { locate: date => visits.push(date) }
	state.onAction()
	assert.deepEqual([state.actionMin.value, state.actionMax.value], limits)
	state.chooseDates(['2025-10-15'])
	assert.equal(state.applyPreset(['2025-10-01 09:29', '2025-11-02']), false)
	assert.equal(state.actionOpen.value, true)
	assert.deepEqual(events, [])
	assert.equal(state.applyPreset(['2025-11-02', '2025-10-01']), true)
	assert.deepEqual(visits, ['2025-10-01'])
	assert.deepEqual(state.actionValue.value, limits)
	assert.equal(state.actionOpen.value, false)
	state.onAction()
	state.dismissPanel()
	assert.equal(state.actionOpen.value, false)
	state.onAction()
	state.onAction()
	assert.equal(state.actionOpen.value, false)
	state.onAction()
	props.precision = 'day'
	await nextTick()
	assert.equal(state.actionOpen.value, false)
	assert.equal(state.applyPreset(['2025-10-01', '2025-11-01']), false)
	assert.deepEqual(events, [['update:modelValue', limits], ['change', limits]])
})

test('操作面板与滚轮互斥，滚轮退场时重开面板不显示旧草稿', async t => {
	const { state, events } = await mount(t, 'datetime-picker', {
		showAction: true, modelValue: '2025-10-08 09:30', precision: 'minute'
	}, {}, { 'action-panel': () => null })
	state.onAction()
	state.toggleClock(0)
	assert.equal(state.actionOpen.value, false)
	const id = state.clock.value.id
	state.onAction()
	assert.equal(state.editing.value, true)
	assert.equal(state.actionOpen.value, false)
	assert.equal(state.applyPreset('2025-10-15'), false)
	state.editTime(id, '10:30')
	state.toggleClock(0)
	state.onAction()
	assert.equal(state.actionOpen.value, true)
	assert.deepEqual(state.panels.value, [])
	state.editTime(id, '11:30')
	state.closeAction()
	assert.equal(state.actionOpen.value, false)
	assert.deepEqual(events, [['update:modelValue', '2025-10-08 10:30'], ['change', '2025-10-08 10:30']])
})

test('禁用日期按日历精度生效，时分秒均禁用整天，点击和快捷回填一致', async t => {
	for (const [precision, date, suffix] of [
		['year', '2025', ''], ['month', '2025-10', ''], ['day', '2025-10-08', ''],
		['hour', '2025-10-08', ' 12'], ['minute', '2025-10-08', ' 12:34'], ['second', '2025-10-08', ' 12:34:56']
	]) {
		const { state, events } = await mount(t, 'datetime-picker', {
			precision, modelValue: date + suffix, disabledDates: [date], showAction: true
		}, {}, { 'action-panel': () => null })
		assert.deepEqual(state.calendarDisabledDates.value, [date])
		assert.equal(state.dateValue.value, '')
		state.chooseDates(date)
		state.onAction()
		assert.equal(state.applyPreset(date), false)
		assert.equal(state.applyPreset(date + suffix), false)
		assert.equal(state.actionOpen.value, true)
		assert.deepEqual(events, [])
	}
})

test('范围允许跨过禁用日，起止都要校验，禁用项与不可用时段合并', async t => {
	const [start, blocked, end] = ['2025-10-07', '2025-10-08', '2025-10-09']
	const { state, props, events } = await mount(t, 'datetime-picker', {
		precision: 'minute', mode: 'range', disabledDates: [blocked], showAction: true
	}, {}, { 'action-panel': () => null })
	state.chooseDates([start, blocked])
	state.onAction()
	assert.equal(state.applyPreset([start, blocked + ' 11:00']), false)
	assert.equal(state.applyPreset([blocked, end]), false)
	assert.deepEqual(events, [])
	assert.equal(state.applyPreset([start, end]), true)
	const result = [start + ' 00:00', end + ' 23:59']
	assert.deepEqual(events, [['update:modelValue', result], ['change', result]])
	props.min = start + ' 16:00'
	props.max = start + ' 09:00'
	await nextTick()
	assert.deepEqual(state.calendarDisabledDates.value, [blocked, start])
	assert.deepEqual(props.disabledDates, [blocked])
})

test('时间编辑期间禁用当前日期，丢弃草稿，清空后解除禁用不会恢复旧值', async t => {
	const day = '2025-10-08'
	const { state, props, events } = await mount(t, 'datetime-picker', { disabledDates: [], precision: 'hour' })
	state.chooseDates(day)
	await nextTick()
	events.length = 0
	state.toggleClock(0)
	const id = state.clock.value.id
	state.editTime(id, '10')
	props.disabledDates.push(day)
	assert.equal(state.editing.value, false)
	state.editTime(id, '11')
	state.saveClock()
	await nextTick()
	assert.equal(state.dateValue.value, '')
	assert.deepEqual(events, [])
	state.clear()
	props.disabledDates.pop()
	await nextTick()
	assert.deepEqual(events, [['update:modelValue', ''], ['change', '']])
	assert.deepEqual(state.selected.value, [])
})

test('紧凑模型与底部显示独立，切换文案不回写，滚轮保留秒精度', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', {
		modelValue: '20250203080405', valueFormat: 'YYYYMMDDHHmmss', dateFormat: 'M月D日', timeFormat: 'HH:mm'
	})
	const summary = () => state.points.value.map(point => [point.label, point.time])
	assert.deepEqual(summary(), [['2月3日', '08:04']])
	assert.equal(state.dateValue.value, '2025-02-03')
	props.dateFormat = 'YYYY年MM月DD日'
	props.timeFormat = 'H时m分s秒'
	await nextTick()
	assert.deepEqual(summary(), [['2025年02月03日', '8时4分5秒']])
	assert.deepEqual(events, [])
	state.toggleClock(0)
	assert.equal(state.clock.value.value, '08:04:05')
	state.editTime(state.clock.value.id, '09:07:06')
	state.saveClock()
	assert.deepEqual(events, [['update:modelValue', '20250203090706'], ['change', '20250203090706']])
})

test('按日月年回填跨年范围，日期预设遵守时间边界、禁用日和公历校验', async t => {
	const { state, events } = await mount(t, 'datetime-picker', {
		mode: 'range', precision: 'minute', valueFormat: 'DD/MM/YYYY HH:mm', showAction: true,
		min: '30/12/2025 09:15', max: '02/01/2026', disabledDates: ['31/12/2025', '2026-01-01']
	}, {}, { 'action-panel': () => null })
	const expected = ['30/12/2025 09:15', '02/01/2026 23:59']
	state.onAction()
	assert.deepEqual([state.actionMin.value, state.actionMax.value], expected)
	for (const value of ['30/12/2025 09:14', '31/12/2025', '01/01/2026', '32/12/2025', '03/01/2026']) {
		assert.equal(state.applyPreset([value, '02/01/2026']), false)
	}
	assert.deepEqual(events, [])
	assert.equal(state.applyPreset(['02/01/2026', '2025-12-30']), true)
	assert.deepEqual(state.dates.value, ['2025-12-30', '2026-01-02'])
	assert.deepEqual(state.actionValue.value, expected)
	assert.deepEqual(events, [['update:modelValue', expected], ['change', expected]])
})

test('未绑定模型时切换值格式保留选中，下次选日才按新格式提交', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', { valueFormat: 'YYYYMMDDHHmmss' })
	state.chooseDates('2025-02-03')
	await nextTick()
	props.valueFormat = 'YYYY年M月D日 H:m:s'
	await nextTick()
	assert.deepEqual(state.selected.value, ['2025-02-03 00:00:00'])
	assert.equal(state.actionValue.value, '2025年2月3日 0:0:0')
	assert.deepEqual(events, [['update:modelValue', '20250203000000'], ['change', '20250203000000']])
	state.chooseDates('2025-02-04')
	assert.deepEqual(events.slice(2), [['update:modelValue', '2025年2月4日 0:0:0'], ['change', '2025年2月4日 0:0:0']])
})

test('数字格式保留低年份、闰日和字面分隔符，拒绝进位、错位和不完整输入', async () => {
	const { createValueFormat } = await import(mioSource('utils/mio/datetime-format.ts'))
	const chinese = createValueFormat('second', 'YYYY年M月D日 H时m分s秒')
	const iso = createValueFormat('second', 'YYYY-MM-DD[T]HH:mm:ss')
	const literal = createValueFormat('day', '[D=]DD.MM.YYYY[(+)]')
	assert.equal(chinese.parseInput('2024年2月29日'), '2024-02-29')
	for (const pattern of ['HH:mm DD/MM/YYYY', 'DD/MM/YYYY [at] HH:mm', 'DD/MM/YYYY-HH:mm']) {
		assert.equal(createValueFormat('minute', pattern).parseInput('29/02/2024'), '2024-02-29')
	}
	assert.equal(chinese.parse('2024年2月29日 0时9分1秒'), '2024-02-29 00:09:01')
	assert.equal(iso.parseInput('0096-02-29'), '0096-02-29')
	assert.equal(iso.parse('0096-02-29T10:14:15'), '0096-02-29 10:14:15')
	assert.equal(literal.format('2024-02-29'), 'D=29.02.2024(+)')
	assert.equal(literal.parse('D=29.02.2024(+)'), '2024-02-29')
	assert.equal(literal.parse('D=29/02/2024(+)'), '')
	for (const invalid of ['2023-02-29T00:00:00', '2024-02-29', '2024-02-29T24:00:00',
		'2024-02-29T23:60:00', '2024-02-29T23:59:60', '2024-02-29T23:59:01Z']) {
		assert.equal(iso.parse(invalid), '')
	}
})

test('格式字段缺失、重复或有歧义时回到默认值，空时间仍按显示格式占位', async t => {
	const { state, props, events } = await mount(t, 'datetime-picker', {
		dateFormat: 'YYYY/MMM/DD', timeFormat: 'H时mm分', valueFormat: 'YYYYMMDDHHmm'
	})
	assert.equal(state.points.value[0].time, '--时--分')
	state.chooseDates('2025-11-08')
	await nextTick()
	assert.equal(state.points.value[0].label, '2025/11/08')
	assert.deepEqual(events.at(-1), ['change', '2025-11-08 00:00:00'])
	for (const pattern of ['YYYYMD HH:mm:ss', 'YYYY-MM-DD HH:mm:mm', 'yyyy-MM-dd HH:mm:ss', 'YYYY-MM-DD [HH:mm:ss']) {
		props.valueFormat = pattern
		await nextTick()
		assert.equal(state.actionValue.value, '2025-11-08 00:00:00')
	}
	assert.equal(events.length, 2)
})
