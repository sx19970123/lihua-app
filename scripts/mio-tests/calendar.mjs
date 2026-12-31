import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, reactive } from 'vue'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'
import { swiperView, swipe, measureTrack } from './swiper-view.mjs'

const { transitionDurations: { fade } } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const { calendarBounds, dayNumber, isCalendarDate, monthIndex, monthLabel } = await import(mioSource('utils/mio/date.ts'))
const { lightPalette, darkPalette, resolveColors } = await import(mioSource('utils/mio/components/color.ts'))
const { pageWindow, pageRange } = await import(mioSource('components/mio-swiper/core/window.ts'))
const { calendarColors } = await import(mioSource('shared/mio/calendar/colors.ts'))
const { calendarChipStyle, calendarSize, gridRows } = await import(mioSource('components/mio-calendar/core/grid.ts'))
const theme = { useMioTheme: () => ({ isDark: false }) }

// 单页逻辑用例只需要一个页位，连续翻页另用真实轮播模板验证。
const currentRows = state => state.rowsAt(state.main.value.index, 0)

test('轮播长区间最多三页，双向跨越物理首尾，真实边界终止循环', () => {
    for (const count of [1, 2, 3, 4, 5, 6, 7, 2400]) {
        let frame
        for (const delta of [1, -1]) {
            for (let i = 0; i < count; i++) {
                const index = delta === 1 ? i : count - 1 - i
                const old = frame
                frame = pageWindow(index, pageRange({ count }), frame)
                assert.equal(frame.pages.length, Math.min(3, count))
                assert.equal(frame.pages[frame.current], index)
                if (old?.pages.includes(index)) assert.equal(frame.current, old.pages.indexOf(index))
                if (index > 0) assert.equal(frame.pages[frame.offsets.indexOf(-1)], index - 1)
                if (index < count - 1) assert.equal(frame.pages[frame.offsets.indexOf(1)], index + 1)
            }
        }
    }
})

test('公历严格校验、闰年、跨年、低年份和默认边界', () => {
    for (const value of ['1900-02-29', '2100-02-29', '2024-2-01', '0000-01-01', '2025-11-31', '2025-00-08']) {
        assert.equal(isCalendarDate(value), false)
    }
    assert.ok(isCalendarDate('2000-02-29'))
    assert.ok(isCalendarDate('0004-02-29'))
    assert.equal(dayNumber('2024-03-01') - dayNumber('2024-02-28'), 2)
    assert.equal(dayNumber('2025-03-10') - dayNumber('2025-03-09'), 1)
    assert.equal(monthLabel(monthIndex('2025-12') + 1), '2026-01')
    assert.deepEqual(calendarBounds('2110', undefined, 'year'), { min: '2110', max: '9999' })
    assert.deepEqual(calendarBounds(undefined, '0050-04', 'month'), { min: '0001-01', max: '0050-04' })
})

test('日历单色沿用主题色板，渐变和非法色回退，表面图标与时间文字按实际背景保持对比度', () => {
    // 独立计算相对亮度，避免用被测调色函数验证自身。
    function contrast(a, b) {
        const luminance = hex => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
            const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
            return sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        }, 0.05)
        const ratio = luminance(a) / luminance(b)
        return Math.max(ratio, 1 / ratio)
    }
    for (const dark of [false, true]) {
        const palette = dark ? darkPalette : lightPalette
        const defaults = calendarColors(dark)
        assert.equal(defaults.accent, palette.primary)
        for (const color of ['invalid', 'linear-gradient(to right,#fff080,#151c2c)']) {
            assert.deepEqual(calendarColors(dark, color), defaults)
        }
        for (const color of ['primary', 'purple', 'success', '#fff080', '#151c2c']) {
            const colors = calendarColors(dark, color)
            const source = resolveColors(color, dark)
            assert.deepEqual([colors.accent, colors.tint], [source.base, source.tintBgHover])
            assert.ok(contrast(colors.surfaceAccent, palette.emphasisBg) >= 3)
            assert.ok(contrast(colors.timeText, palette.secondaryBg) >= 4.5)
        }
    }
    assert.equal(calendarColors(false, '#fff080').solid, '#000000')
})

test('日历和底部时间块跟随颜色与亮暗切换，保留选择和编辑状态', async t => {
    const appearance = reactive({ isDark: false })
    const mocks = { useMioTheme: () => appearance }
    const calendar = await mount(t, 'calendar', { mode: 'range', modelValue: ['2025-10-08', '2025-10-09'] }, mocks)
    const datetime = await mount(t, 'datetime-picker', { modelValue: '2025-10-08 09:30:00' }, mocks)
    const components = [calendar, datetime]
    const check = colors => {
        for (const { state } of components) assert.deepEqual(state.colors.value, colors)
        const { state } = calendar
        const row = currentRows(state).find(row => row.band)
        assert.equal(state.chips.value.picked.backgroundColor, colors.accent)
        assert.equal(row.band.fill.backgroundColor, colors.tint)
        assert.equal(row.cells.find(entry => entry?.cell.selected).cell.color, colors.solid)
    }
    check(calendarColors(false))
    for (const { props } of components) props.color = '#fff080'
    await nextTick()
    check(calendarColors(false, '#fff080'))
    assert.equal(datetime.state.points.value[0].color, calendarColors(false, '#fff080').timeText)
    datetime.state.toggleClock(0)
    appearance.isDark = true
    await nextTick()
    const dark = calendarColors(true, '#fff080')
    check(dark)
    assert.equal(datetime.state.points.value[0].color, dark.solid)
    for (const { props } of components) props.color = undefined
    await nextTick()
    check(calendarColors(true))
    assert.equal(datetime.state.editing.value, true)
    for (const { events } of components) assert.deepEqual(events, [])
})

test('每月固定六行，月份首日和换行处的范围圆角与标记随周起点更新', () => {
    const options = {
        min: '2025-01-01', max: '2025-12-31', unit: 'day', today: '2025-10-24',
        range: true, selected: ['2025-09-30', '2025-10-24'], disabled: new Set(['2025-10-02']),
        marks: new Map([['2025-10-01', { date: '2025-10-01', text: '假期' }]]), weekStart: 0
    }
    const rows = gridRows(monthIndex('2025-10'), options, calendarColors(true), false, 38)
    assert.equal(rows.length, 6)
    assert.equal(rows.flatMap(row => row.cells).filter(Boolean).length, 31)
    assert.equal(rows[0].cells[2], null)
    assert.equal(rows[0].cells[3].cell.mark.text, '假期')
    assert.equal(rows[0].cells[4].cell.disabled, true)
    assert.equal(rows[0].band.fill.borderTopRightRadius, '15px')
    assert.equal(rows[1].band.fill.borderTopLeftRadius, '15px')
    assert.equal(rows[3].cells[5].cell.today, true)
    assert.equal(rows[3].band.position.right, 150 / 7 + '%')
    assert.equal(rows[3].cells[6].cell.inRange, false)
    const monday = gridRows(monthIndex('2025-10'), { ...options, weekStart: 1 }, calendarColors(false), true, 38)
    assert.equal(monday[0].cells[2].cell.value, '2025-10-01')
    assert.equal(monday[0].band.fill.borderTopLeftRadius, '8px')
})

test('三个尺寸的日期圆保持正方形，直径小于行高，圆角矩形和年月胶囊保留原宽度', () => {
    for (const size of ['small', 'default', 'large']) {
        const { item, row } = calendarSize(size)
        const chip = calendarChipStyle('day', false, item)
        assert.equal(chip.width, item + 'px')
        assert.equal(chip.height, chip.width)
        assert.equal(chip.borderRadius, item / 2 + 'px')
        assert.ok(row >= item + 4)
        for (const unit of ['year', 'month', 'day']) {
            const rounded = calendarChipStyle(unit, true, item)
            assert.equal(rounded.width, '92%')
            assert.equal(rounded.borderRadius, '8px')
            if (unit !== 'day') assert.equal(calendarChipStyle(unit, false, item).width, '92%')
        }
    }
})

test('10 月 8–9 日使用一条连接带，圆形上下保留完整弧线，圆角矩形等高', () => {
    const options = {
        unit: 'day', min: '2025-01-01', max: '2025-12-31', range: true,
        selected: ['2025-10-08', '2025-10-09']
    }
    for (const dark of [false, true]) for (const rounded of [false, true]) for (const size of [32, 38, 42]) {
        const colors = calendarColors(dark)
        const rows = gridRows(monthIndex('2025-10'), options, colors, rounded, size)
        const { cells, band } = rows[1]
        assert.equal(rows.filter(row => row.band).length, 1)
        assert.deepEqual(band.position, { left: '50%', right: 250 / 7 + '%' })
        assert.equal(band.fill.height, (rounded ? size : size - 8) + 'px')
        assert.deepEqual(cells.filter(entry => entry.cell.selected).map(entry => entry.cell.label), ['8', '9'])
        assert.equal(cells[3].cell.color, colors.solid)
        assert.equal(cells[4].cell.color, colors.solid)
    }
})

test('同日和跨周、跨月的孤立端点不绘制半截底色', () => {
    const options = { unit: 'day', min: '2025-01-01', max: '2025-12-31', range: true }
    for (const selected of [['2025-10-08', '2025-10-08'], ['2025-10-11', '2025-10-12'],
        ['2025-09-30', '2025-10-01'], ['2025-10-31', '2025-11-01']]) {
        const rows = gridRows(monthIndex('2025-10'), { ...options, selected }, calendarColors(false), false, 38)
        assert.ok(rows.every(row => row.band == null))
        assert.ok(rows.some(row => row.cells.some(entry => entry?.cell.selected)))
    }
})

test('日历翻月、切换二十年并选月保留起点，反选排序且支持同日', async t => {
    const { state, events } = await mount(t, 'calendar', { mode: 'range', min: '1980-03-03', max: '2039-12-31' }, theme)
    state.locate('2025-10')
    state.choose('2025-10-24')
    await nextTick()
    state.turn(1)
    await nextTick()
    assert.equal(state.visible.value, '2025-11')
    state.toggle()
    assert.equal(state.title.value, '2025年11月')
    state.turn(-1)
    state.chooseMonth('2025-07')
    assert.equal(state.expanded.value, true)
    state.chooseYear('2000')
    state.chooseMonth('2000-02')
    assert.equal(state.visible.value, '2000-02')
    assert.deepEqual(state.values.value, ['2025-10-24'])
    state.choose('2000-02-29')
    assert.deepEqual(state.values.value, ['2000-02-29', '2025-10-24'])
    state.choose('2000-02-28')
    state.choose('2000-02-28')
    assert.deepEqual(state.values.value, ['2000-02-28', '2000-02-28'])
    assert.equal(events.filter(([event]) => event === 'change').length, 4)
})

test('展开及翻动年份列表时标题保持年月，点年预览、收起撤销，点月后定位', async t => {
    const { state, events } = await mount(t, 'calendar', { modelValue: '2025-10-08' }, theme)
    assert.equal(state.title.value, '2025年10月')
    state.toggle()
    assert.equal(state.title.value, '2025年10月')
    state.turn(-1)
    assert.equal(state.title.value, '2025年10月')
    state.chooseYear('2012')
    assert.equal(state.title.value, '2012年10月')
    assert.equal(state.visible.value, '2025-10')
    state.toggle()
    assert.equal(state.title.value, '2025年10月')
    assert.deepEqual(events, [])
    state.toggle()
    state.turn(-1)
    state.chooseYear('2012')
    state.chooseMonth('2012-02')
    await nextTick()
    assert.equal(state.title.value, '2012年2月')
    assert.deepEqual(events, [['update:visibleMonth', '2012-02']])
})

test('年月两档直接按对应单位选择，禁用和边界在入口生效', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        mode: 'multiple', precision: 'month', min: '2024-08', max: '2025-02', disabledDates: ['2024-11']
    }, theme)
    state.locate('2025-01')
    state.toggle()
    assert.equal(state.title.value, '2025年')
    state.chooseYear('2024')
    assert.equal(state.title.value, '2024年')
    assert.equal(state.expanded.value, false)
    assert.equal(state.visible.value, '2024-08')
    state.turn(-1)
    state.choose('2024-01')
    state.choose('2024-11')
    state.choose('2024-12')
    state.choose('2024-12')
    assert.deepEqual(state.values.value, [])
    assert.equal(events.filter(([event]) => event === 'change').length, 2)
    Object.assign(props, { mode: 'range', precision: 'year', min: '1961', max: '2029', modelValue: ['1982'] })
    await nextTick()
    state.toggle()
    assert.equal(state.expanded.value, false)
    assert.equal(state.title.value, '1980 – 1999年')
    state.turn(1)
    assert.equal(state.title.value, '2000 – 2019年')
    state.choose('2006')
    assert.deepEqual(events.at(-1), ['change', ['1982', '2006']])
    assert.deepEqual(state.values.value, ['1982'])
})

test('受控浏览和选值互不覆盖，外部更新不回发，收窄范围后不越界', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        modelValue: '2025-01-09', visibleMonth: '2025-10', weekStartsOn: 1
    }, theme)
    assert.equal(state.weekdays.value[0], '周一')
    state.turn(1)
    assert.deepEqual(events, [['update:visibleMonth', '2025-11']])
    assert.equal(state.visible.value, '2025-10')
    props.visibleMonth = '2025-11'
    props.modelValue = '2025-01-10'
    await nextTick()
    assert.equal(state.visible.value, '2025-11')
    props.max = '2025-05-19'
    await nextTick()
    assert.equal(state.visible.value, '2025-05')
    state.choose('2025-05-20')
    assert.equal(events.length, 1)
})

test('日历三页共用禁用与标记索引，改选不重读数据，原地更新只刷新对应索引', async t => {
    let disabledReads = 0, markReads = 0
    const disabledDates = ['2025-10-09']
    Object.defineProperty(disabledDates, 0, { get() { disabledReads++; return '2025-10-09' } })
    const { state, props } = await mount(t, 'calendar', {
        modelValue: '2025-10-08', disabledDates,
        marks: [{ get date() { markReads++; return '2025-10-10' }, text: '原备注' }]
    }, theme)
    const { index, min, max } = state.main.value
    const { pages } = pageWindow(index, pageRange({ min, max }))
    const cells = () => pages.flatMap((page, i) => state.rowsAt(page, i)).flatMap(row => row.cells).filter(Boolean)
    assert.equal(pages.length, 3)
    assert.equal(cells().find(entry => entry.value === '2025-10-09').cell.disabled, true)
    assert.deepEqual([disabledReads, markReads], [1, 1])
    props.modelValue = '2025-10-10'
    await nextTick()
    assert.equal(cells().find(entry => entry.cell.selected).cell.mark.text, '原备注')
    assert.deepEqual([disabledReads, markReads], [1, 1])
    props.marks.push({ date: '2025-10-10', text: '新备注' })
    assert.equal(cells().find(entry => entry.cell.selected).cell.mark.text, '新备注')
    assert.deepEqual([disabledReads, markReads], [1, 2])
    props.disabledDates.push('2025-10-10')
    assert.equal(cells().some(entry => entry.cell.selected), false)
    assert.deepEqual([disabledReads, markReads], [2, 2])
})

test('多选撤销本月最后一项保留当前页，备注和禁用数组原地更新', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        mode: 'multiple', modelValue: ['2025-09-05', '2025-10-12'], marks: [], disabledDates: []
    }, theme)
    state.locate('2025-10')
    state.choose('2025-10-12')
    props.modelValue = events.at(-1)[1]
    props.disabledDates.push('2025-10-12')
    props.marks.push({ date: '2025-10-12', text: '休息' })
    await nextTick()
    assert.equal(state.visible.value, '2025-10')
    const cell = currentRows(state).flatMap(row => row.cells).find(item => item?.cell.value === '2025-10-12').cell
    assert.equal(cell.disabled, true)
    assert.equal(cell.mark.text, '休息')
    state.toggle()
    state.turn(-1)
    state.collapse()
    assert.equal(state.title.value, '2025年10月')
    assert.deepEqual(state.values.value, ['2025-09-05'])
})

test('多选整体换成更短的新列表时定位到新选择，原地取消仍保留浏览位置', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        mode: 'multiple', modelValue: ['2025-10-08', '2025-12-31', '2026-01-01']
    }, theme)
    props.modelValue.splice(0, 1)
    await nextTick()
    assert.equal(state.visible.value, '2025-10')
    props.modelValue = ['2032-10-15']
    await nextTick()
    assert.equal(state.visible.value, '2032-10')
    assert.deepEqual(events, [])
})

async function calendarView(transition, createMotion) {
    return view('mio-calendar/mio-calendar', theme, {
        'mio-motion-transition': transition,
        'mio-swiper': await swiperView(createMotion)
    })
}

test('主网格通过轮播翻月只替换离屏页，日期插槽跟随页位且旧页点击无效', async t => {
    const months = [], changes = []
    const props = reactive({
        modelValue: '2025-10-08', marks: [],
        'onUpdate:visibleMonth': month => months.push(month),
        onChange: value => changes.push(value)
    })
    const { find, advance } = await mountMotionView(t, async (transition, createMotion) => {
        const calendar = await calendarView(transition, createMotion)
        const day = ({ cell }) => h('day-cell', { class: cell.value, cell })
        return { render: () => h(calendar, props, { day }) }
    })
    const track = find('mio-swiper-track')
    await measureTrack(track)
    const pages = () => find('mio-swiper-pages').children.filter(node => node.class?.includes('mio-swiper-page'))
    const firstDays = () => pages().map(page => find('day-cell', page).cell)
    const before = firstDays()
    assert.deepEqual(before.map(cell => cell.value), ['2025-09-01', '2025-10-01', '2025-11-01'])
    const previousClick = find('2025-10-08').parent.parent.onClick
    swipe(track, -150)
    await flush()
    await advance(260)
    const after = firstDays()
    assert.equal(pages()[2].class.includes('mio-swiper-pass'), false)
    assert.equal(after[0].value, '2025-12-01')
    assert.equal(after[1], before[1])
    assert.equal(after[2], before[2])
    props.marks.push({ date: '2025-12-01', text: '计划' })
    await nextTick()
    assert.equal(find('2025-12-01').cell.mark.text, '计划')
    previousClick()
    find('2025-11-08').parent.parent.onClick()
    assert.deepEqual(months, ['2025-11'])
    assert.deepEqual(changes, ['2025-11-08'])
})

async function mountCalendarMotion(t) {
    const props = reactive({ panelOpen: false, onPanelClosed: t.mock.fn() })
    const { find, frames, advance } = await mountMotionView(t, async (transition, createMotion) => {
        const calendar = await calendarView(transition, createMotion)
        return { render: () => h(calendar, props, { panel: () => h('panel-content') }) }
    })
    async function checkFadeIn() {
        await flush()
        const layer = find('mio-motion-transition')
        assert.equal(layer.style.opacity, '0')
        assert.equal(layer.style.transform, undefined)
        await advance(fade.enter - 1)
        assert.ok(+layer.style.opacity > 0 && +layer.style.opacity < 1)
        await advance(1)
        assert.equal(layer.style.opacity, '1')
        return layer
    }
    return { props, find, frames, advance, checkFadeIn }
}

test('年月层按淡入淡出时长挂载和卸载，单独切换不通知 panelClosed', async t => {
    const { props, find, frames, advance, checkFadeIn } = await mountCalendarMotion(t)
    find('mio-calendar-title').onClick()
    const layer = await checkFadeIn()
    assert.ok(find('mio-swiper-track', layer))
    assert.equal(find('panel-content'), null)
    find('mio-calendar-header-gap').onClick()
    await nextTick()
    await advance(fade.leave - 1)
    assert.equal(find('mio-motion-transition'), layer)
    assert.ok(+layer.style.opacity > 0 && +layer.style.opacity < 1)
    await advance(1)
    assert.equal(find('mio-motion-transition'), null)
    assert.equal(frames.size, 0)
    assert.equal(props.onPanelClosed.mock.callCount(), 0)
})

test('日历年月层翻过一个二十年区间，取消和反向翻回都不改主网格的月份或选值', async t => {
    const updates = [], changes = []
    const { find, advance } = await mountMotionView(t, async (transition, createMotion) => {
        const calendar = await calendarView(transition, createMotion)
        return { render: () => h(calendar, {
            modelValue: '2025-10-08', min: '1900-01-01', max: '2099-12-31',
            'onUpdate:visibleMonth': value => updates.push(value), onChange: value => changes.push(value)
        }) }
    })
    find('mio-calendar-title').onClick()
    await flush()
    await advance(fade.enter)
    const track = find('mio-swiper-track', find('mio-motion-transition'))
    const block = () => {
        const cell = find('mio-swiper-pages', track).children.find(n =>
            n.class?.includes('mio-swiper-page-slot') && !n.class.includes('mio-swiper-pass'))
        return find('calendar-grid', cell).page
    }
    const start = block()
    for (const [delta, cancel, offset] of [[-180, false, 1], [160, true, 1], [160, false, 0]]) {
        swipe(track, delta, 0, cancel)
        await flush()
        await advance(260)
        assert.equal(block(), start + offset)
        assert.deepEqual(updates, [])
        assert.deepEqual(changes, [])
    }
})

test('受控面板淡出中重开沿用插槽和当前透明度，最终退场末帧只通知一次 panelClosed', async t => {
    const { props, find, frames, advance, checkFadeIn } = await mountCalendarMotion(t)
    props.panelOpen = true
    const layer = await checkFadeIn()
    const content = find('panel-content')
    assert.ok(content)
    const track = find('mio-swiper-track')
    await measureTrack(track)
    const page = find('mio-swiper-page')
    const before = page.style.transform
    swipe(track, -150)
    await flush()
    assert.equal(page.style.transform, before)
    props.panelOpen = false
    await nextTick()
    await advance(fade.leave / 2)
    const opacity = layer.style.opacity
    assert.ok(+opacity > 0 && +opacity < 1)
    props.panelOpen = true
    await flush()
    assert.equal(find('mio-motion-transition').style.opacity, opacity)
    await advance(fade.enter)
    assert.equal(find('panel-content'), content)
    assert.equal(layer.style.opacity, '1')

    props.panelOpen = false
    await nextTick()
    await advance(fade.leave - 1)
    assert.equal(find('panel-content'), content)
    assert.equal(props.onPanelClosed.mock.callCount(), 0)
    await advance(1)
    assert.equal(find('panel-content'), null)
    assert.equal(props.onPanelClosed.mock.callCount(), 1)
    assert.equal(frames.size, 0)
})

test('日期时间滚轮在面板折返后继续编辑，保存只提交一次并在淡出后卸载', async t => {
    const changes = []
    const props = reactive({
        precision: 'minute',
        modelValue: '2025-10-09 11:30',
        'onUpdate:modelValue': value => { props.modelValue = value },
        onChange: value => changes.push(value)
    })
    const { find, advance } = await mountMotionView(t, async (transition, createMotion) => {
        const picker = await view('mio-datetime-picker/mio-datetime-picker', theme, {
            'mio-calendar': await calendarView(transition, createMotion),
            'mio-time-picker': await view('mio-time-picker/mio-time-picker')
        })
        return { render: () => h(picker, props) }
    })
    async function toggleTime() {
        find('mio-datetime-chip').parent.onClick({ stopPropagation() {} })
        await flush()
    }
    await toggleTime()
    await advance(fade.enter)
    await toggleTime()
    await advance(fade.leave - 1)
    assert.ok(find('mio-wheel-picker'))
    await toggleTime()
    await advance(fade.enter)
    assert.deepEqual(changes, [])
    find('mio-wheel-picker')['onUpdate:modelValue']('14')
    await nextTick()
    await toggleTime()
    await advance(fade.leave - 1)
    assert.ok(find('mio-wheel-picker'))
    await advance(1)
    assert.equal(find('mio-wheel-picker'), null)
    assert.deepEqual(changes, ['2025-10-09 14:30'])
})

test('内容面板收起年月层，禁用标题、日期和迟到的翻页手势，关闭后恢复操作', async t => {
    const { state, props, events } = await mount(t, 'calendar', { modelValue: '2025-10-08' }, theme)
    state.toggle()
    assert.equal(state.expanded.value, true)
    props.panelOpen = true
    await nextTick()
    assert.equal(state.expanded.value, false)
    assert.equal(state.canExpand.value, false)
    assert.deepEqual(state.arrows.value, [])
    state.toggle()
    state.turn(1)
    state.turnMain(state.main.value.index + 1)
    state.choose('2025-10-09')
    await nextTick()
    assert.equal(state.title.value, '2025年10月')
    assert.equal(state.main.value.index, monthIndex('2025-10'))
    assert.deepEqual(events, [])
    props.panelOpen = false
    await nextTick()
    assert.equal(state.canExpand.value, true)
    assert.equal(state.arrows.value.length, 2)
    state.turn(1)
    assert.equal(state.title.value, '2025年11月')
    state.toggle()
    assert.equal(state.expanded.value, true)
})

test('点留白退出年月层不提交暂选年份，自定义面板只请求关闭', async t => {
    const { state, props, events } = await mount(t, 'calendar', { modelValue: '2025-10-08' }, theme)
    state.toggle()
    state.chooseYear('2031')
    assert.equal(state.year.value, 2031)
    assert.equal(state.title.value, '2031年10月')
    state.collapse()
    assert.equal(state.expanded.value, false)
    assert.equal(state.title.value, '2025年10月')
    assert.equal(state.visible.value, '2025-10')
    assert.deepEqual(state.values.value, ['2025-10-08'])
    state.toggle()
    assert.equal(state.year.value, 2025)
    state.collapse()
    assert.deepEqual(events, [])
    props.panelOpen = true
    await nextTick()
    state.collapse()
    assert.deepEqual(events, [['update:panelOpen', false]])
})

test('日历预设严格区分三种模型，反向范围排序，多选保序去重且不修改原数组', async () => {
    const { selectPreset } = await import(mioSource('components/mio-calendar/core/selection.ts'))
    const first = '2024-02-28', last = '2024-03-01'
    const allowed = value => isCalendarDate(value) && value >= first && value <= last && value !== '2024-02-29'
    const reversed = Object.freeze([last, first])
    assert.deepEqual(selectPreset(first, 'single', allowed), [first])
    assert.deepEqual(selectPreset(reversed, 'range', allowed), [first, last])
    assert.deepEqual(selectPreset([last, last], 'range', allowed), [last, last])
    assert.deepEqual(selectPreset([last, first, last], 'multiple', allowed), [last, first])
    for (const item of ['', [first], null]) assert.equal(selectPreset(item, 'single', allowed), null)
    for (const items of [first, [], [first], [first, last, first], [first, '2024-02-29'], [first, '2024-03-02']]) {
        assert.equal(selectPreset(items, 'range', allowed), null)
    }
    for (const items of [first, [], [first, null], [first, '2024-02-29'], [first, '2024-02-30']]) {
        assert.equal(selectPreset(items, 'multiple', allowed), null)
    }
})

test('操作图标默认关闭，仅提供图标时交给 action 事件决定是否清空', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        modelValue: '2025-10-08'
    }, theme, { action: () => null })
    state.onAction()
    assert.deepEqual(events, [])
    props.showAction = true
    await nextTick()
    state.onAction()
    assert.equal(state.actionOpen.value, false)
    assert.deepEqual(events.map(([name]) => name), ['action'])
    events[0][1].clear()
    assert.deepEqual(events.slice(1), [['update:modelValue', ''], ['change', '']])
})

test('右上角优先请求关闭受控面板，关闭后再恢复操作面板或直接事件', async t => {
    for (const withActionPanel of [true, false]) {
        const slots = { panel: () => null }
        if (withActionPanel) slots['action-panel'] = () => null
        const { state, props, events } = await mount(t, 'calendar', {
            showAction: true, panelOpen: true
        }, theme, slots)
        state.onAction()
        assert.deepEqual(events, [['update:panelOpen', false]])
        assert.equal(state.actionOpen.value, false)
        assert.equal(state.panelActive.value, true)
        props.panelOpen = false
        await nextTick()
        state.onAction()
        assert.equal(state.actionOpen.value, withActionPanel)
        assert.deepEqual(events.slice(1).map(([name]) => name), withActionPanel ? [] : ['action'])
    }
})

test('收窄日期范围后显式清空受控原值，已为空时不重复提交', async t => {
    const { state, props, events } = await mount(t, 'calendar', { modelValue: '2025-10-08' }, theme)
    props.min = '2025-11-01'
    await nextTick()
    assert.deepEqual(state.values.value, [])
    assert.deepEqual(events, [])
    state.clear()
    assert.deepEqual(events, [['update:modelValue', ''], ['change', '']])
    props.modelValue = ''
    await nextTick()
    state.clear()
    assert.equal(events.length, 2)
})

test('禁用日期后清空非受控多选，解除禁用不恢复旧选择', async t => {
    const { state, props, events } = await mount(t, 'calendar', { mode: 'multiple' }, theme)
    state.choose('2025-10-08')
    props.disabledDates = ['2025-10-08']
    await nextTick()
    assert.deepEqual(state.values.value, [])
    state.clear()
    props.disabledDates = []
    await nextTick()
    assert.deepEqual(state.values.value, [])
    assert.deepEqual(events.slice(2), [['update:modelValue', []], ['change', []]])
})

test('日历操作面板锁定翻页和选日，拒绝禁选预设，合法预设只提交一次并定位到起点', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        mode: 'range', showAction: true, modelValue: ['2025-10-01', '2025-10-24'], disabledDates: ['2025-11-02']
    }, theme, { 'action-panel': () => null })
    state.toggle()
    state.onAction()
    assert.equal(state.expanded.value, false)
    assert.equal(state.canExpand.value, false)
    assert.deepEqual(state.arrows.value, [])
    state.toggle()
    state.turn(1)
    state.choose('2025-10-08')
    assert.equal(state.applyPreset(['2025-11-01', '2025-11-02']), false)
    assert.equal(state.actionOpen.value, true)
    assert.equal(state.visible.value, '2025-10')
    assert.deepEqual(events, [])
    const dates = ['2025-11-01', '2025-12-04']
    assert.equal(state.applyPreset([dates[1], dates[0]]), true)
    assert.equal(state.actionOpen.value, false)
    assert.equal(state.visible.value, '2025-11')
    assert.equal(state.applyPreset(dates), false)
    assert.deepEqual(events, [['update:visibleMonth', '2025-11'], ['update:modelValue', dates], ['change', dates]])
    state.onAction()
    props.showAction = false
    await nextTick()
    assert.equal(state.actionOpen.value, false)
    assert.equal(state.arrows.value.length, 2)
})

test('自定义模型格式按日期排序选区，网格、标记和事件使用相同格式，浏览月份保持标准值', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        mode: 'range', valueFormat: 'DD/MM/YYYY', modelValue: ['02/11/2025', '31/10/2025'],
        min: '15/10/2025', max: '2025-11-28', disabledDates: ['16/10/2025', '2025-10-17'],
        marks: [{ date: '31/10/2025', text: '出发' }, { date: '2025-10-25', dot: true }]
    }, theme, { day: () => null })
    assert.deepEqual(state.values.value, ['2025-10-31', '2025-11-02'])
    assert.deepEqual(state.actionValue.value, ['31/10/2025', '02/11/2025'])
    assert.deepEqual([state.actionMin.value, state.actionMax.value], ['15/10/2025', '28/11/2025'])
    assert.equal(state.visible.value, '2025-10')
    const entries = currentRows(state).flatMap(row => row.cells)
    const day = label => entries.find(entry => entry?.cell.label === label)
    assert.ok(day('14').cell.disabled && day('16').cell.disabled && day('17').cell.disabled)
    assert.ok(day('31').cell.selected && day('31').cell.inRange)
    assert.equal(day('31').cell.value, '31/10/2025')
    assert.equal(day('31').cell.mark.date, '31/10/2025')
    assert.equal(day('25').cell.mark.date, '25/10/2025')
    assert.equal(props.marks[1].date, '2025-10-25')
    state.chooseCell(state.main.value.index, day('16'))
    state.chooseCell(state.main.value.index, day('25'))
    assert.deepEqual(events, [['update:modelValue', ['25/10/2025']], ['change', ['25/10/2025']]])
    state.locate('20/11/2025')
    assert.deepEqual(events.at(-1), ['update:visibleMonth', '2025-11'])
    state.locate('2025-10')
    assert.equal(state.visible.value, '2025-10')
    state.toggle()
    state.chooseYear('2025')
    state.chooseMonth('2025-11')
    assert.equal(state.visible.value, '2025-11')
    props.modelValue = ['2025-10-31', '31/11/2025']
    await nextTick()
    assert.deepEqual(state.values.value, [])
})

test('非受控日历切换 valueFormat 保留选值，预设允许两种输入且严格校验整组', async t => {
    const { state, props, events } = await mount(t, 'calendar', {
        mode: 'range', valueFormat: 'YYYYMMDD', showAction: true, disabledDates: ['2025-02-14']
    }, theme, { 'action-panel': () => null })
    state.onAction()
    for (const value of [['20250229', '20250305'], ['20250214', '20250305'], ['20250212', null], '20250212']) {
        assert.equal(state.applyPreset(value), false)
        assert.equal(state.actionOpen.value, true)
    }
    assert.deepEqual(events, [])
    assert.equal(state.applyPreset(['20250301', '2025-02-12']), true)
    assert.deepEqual(state.local.value, ['2025-02-12', '2025-03-01'])
    assert.deepEqual(events.at(-1), ['change', ['20250212', '20250301']])
    events.length = 0
    props.valueFormat = 'YYYY年M月D日'
    await nextTick()
    assert.deepEqual(state.actionValue.value, ['2025年2月12日', '2025年3月1日'])
    assert.equal(state.visible.value, '2025-02')
    assert.deepEqual(events, [])
    state.choose('2025-02-13')
    assert.deepEqual(events.at(-1), ['change', ['2025年2月13日']])
    state.clear()
    assert.deepEqual(events.at(-1), ['change', []])
})

test('年、月精度的单选插槽与模型同步格式，清空仍提交空字符串', async t => {
    for (const [precision, valueFormat, modelValue, next, expected] of [
        ['month', 'YYYY年M月', '2025年8月', '2025-09', '2025年9月'],
        ['year', 'YYYY年', '2025年', '2026', '2026年']
    ]) {
        const { state, events } = await mount(t, 'calendar', {
            precision, valueFormat, modelValue, marks: [{ date: next, text: '计划' }]
        }, theme, { [precision]: () => null })
        const entries = currentRows(state).flatMap(row => row.cells)
        assert.equal(entries.find(entry => entry?.cell.selected).cell.value, modelValue)
        const target = entries.find(entry => entry?.cell.value === expected)
        assert.equal(target.cell.mark.date, expected)
        state.chooseCell(state.main.value.index, target)
        assert.deepEqual(events.at(-1), ['change', expected])
        state.clear()
        assert.deepEqual(events.at(-1), ['change', ''])
    }
})

test('单选再点年月日清空并留在当前页，标记保留，范围仍可同日起止', async t => {
    for (const [precision, value] of [['year', '2025'], ['month', '2025-10'], ['day', '2025-10-08']]) {
        const { state, events } = await mount(t, 'calendar', { precision, marks: [{ date: value, dot: true }] }, theme)
        state.choose(value)
        await nextTick()
        const at = state.visible.value
        state.choose(value)
        await nextTick()
        assert.equal(state.visible.value, at)
        assert.deepEqual(state.values.value, [])
        assert.deepEqual(events.slice(-2), [['update:modelValue', ''], ['change', '']])
        const cell = currentRows(state).flatMap(row => row.cells).find(e => e?.value === value).cell
        assert.equal(cell.mark.dot, true)
        assert.equal(cell.selected, false)
    }
    const { state } = await mount(t, 'calendar', { mode: 'range' }, theme)
    state.choose('2025-10-08')
    state.choose('2025-10-08')
    assert.deepEqual(state.values.value, ['2025-10-08', '2025-10-08'])
})

test('单选日期时间再点当前日清空，空值不参与时间补齐和格式转换', async t => {
    const combined = await mount(t, 'datetime-picker', { modelValue: '20251008093000', valueFormat: 'YYYYMMDDHHmmss' })
    const calendar = await mount(t, 'calendar', { modelValue: combined.state.dateValue.value })
    calendar.state.choose('2025-10-08')
    assert.deepEqual(calendar.events, [['update:modelValue', ''], ['change', '']])
    combined.state.chooseDates(calendar.events[0][1])
    assert.deepEqual(combined.events, calendar.events)
    combined.props.modelValue = ''
    await nextTick()
    assert.equal(combined.state.points.value[0].time, '--:--:--')
    combined.state.toggleClock(0)
    assert.equal(combined.state.editing.value, false)
})

test('安卓首屏常驻的日历与时间反馈层始终有可枚举的样式对象', async t => {
    const calendar = await mount(t, 'calendar', { mode: 'range', modelValue: ['2025-10-08', '2025-10-24'] })
    const datetime = await mount(t, 'datetime-picker', { mode: 'range' })
    const grid = await mount(t, 'components/mio-calendar/parts/calendar-grid.uvue', {
        options: calendar.state.yearGrid.value, page: 101, colors: calendar.state.colors.value,
        size: 'default', height: calendar.state.yearHeight.value, rounded: false
    })
    assert.deepEqual(Object.keys(calendar.state.layerStyle('2025-10-08')), [])
    for (const key of ['2025', '2025-10']) assert.deepEqual(Object.keys(grid.state.layerStyle(key)), [])
    for (const point of datetime.state.points.value) {
        assert.deepEqual(Object.keys(datetime.state.layerStyle(point.dateKey)), [])
        assert.deepEqual(Object.keys(datetime.state.layerStyle(point.timeKey)), [])
    }
})

function pressEvent(x, y, ended = false) {
    const finger = { identifier: 0, screenX: x, screenY: y }
    return { changedTouches: [finger], touches: ended ? [] : [finger] }
}

test('日历顶部只淡化按下的控件，位移超过 5px 取消，下一次轻触正常恢复', async t => {
    const { state } = await mount(t, 'calendar', { showAction: true }, theme)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const down = pressEvent(30, 50)
    state.startHeaderPress(down, 'title')
    state.movePress(pressEvent(30, 55))
    assert.equal(state.headerPressClass('title'), 'mio-calendar-header-pressed')
    assert.equal(state.headerPressClass('arrow1'), '')
    assert.equal(state.hasLayer('title'), false)
    assert.deepEqual(state.waveGroups.value, {})
    state.movePress(pressEvent(30, 56))
    assert.equal(state.headerPressClass('title'), '')
    state.endPress(pressEvent(30, 56, true))
    assert.equal(state.pressSuppressed.value, true)
    for (const key of ['arrow-1', 'arrow1', 'action']) {
        state.startHeaderPress(down, key)
        assert.equal(state.pressSuppressed.value, false)
        assert.equal(state.headerPressClass(key), 'mio-calendar-header-pressed')
        state.endPress(pressEvent(30, 50, true))
        assert.equal(state.headerPressClass(key), 'mio-calendar-header-pressed')
        t.mock.timers.runAll()
        assert.equal(state.headerPressClass(key), '')
    }
})

test('按压只标出当前格，移动超过 5px 立即取消，下次触摸可正常选中', async t => {
    const { state } = await mount(t, 'calendar', { color: 'purple' }, theme)
    const down = pressEvent(30, 50)
    const entry = { value: '2025-10-08', cell: { selected: false, disabled: false } }
    state.pressCell(down, null)
    state.pressCell(down, { ...entry, cell: { disabled: true } })
    assert.deepEqual(state.layerStyle(entry.value), {})
    for (const [x, y] of [[30, 56], [24, 50]]) {
        state.pressCell(down, entry)
        assert.equal(state.hasLayer(entry.value), true)
        assert.equal(state.hasLayer('2025-10-07'), false)
        assert.equal(state.layerStyle(entry.value).backgroundColor, resolveColors('purple').base)
        state.movePress(pressEvent(35, 45))
        assert.equal(state.pressSuppressed.value, false)
        state.movePress(pressEvent(x, y))
        state.movePress(down)
        state.endPress(pressEvent(30, 50, true))
        assert.equal(state.pressSuppressed.value, true)
        assert.equal(state.hasLayer(entry.value), false)
    }
    state.pressCell(down, entry)
    assert.equal(state.pressSuppressed.value, false)
    state.cancelPress(pressEvent(30, 50, true))
    assert.equal(state.pressSuppressed.value, true)
})

test('再次点选撤销时同步移除按压层，正常选中和同日范围仍保留反馈', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const day = '2025-10-08'
    for (const mode of ['single', 'multiple', 'range']) {
        const { state } = await mount(t, 'calendar', { mode, visibleMonth: '2025-10' }, theme)
        const tap = async () => {
            const entry = currentRows(state).flatMap(row => row.cells).find(cell => cell?.value === day)
            assert.ok(entry)
            state.pressCell(pressEvent(10, 10), entry)
            state.endPress(pressEvent(10, 10, true))
            state.choose(day)
            await nextTick()
        }
        await tap()
        assert.equal(state.hasLayer(day), true)
        if (mode === 'range') {
            await tap()
            assert.equal(state.hasLayer(day), true)
            assert.deepEqual(state.values.value, [day, day])
        }
        await tap()
        assert.deepEqual(state.values.value, [])
        assert.equal(state.hasLayer(day), false)
        assert.deepEqual(state.layerStyle(day), {})
        await tap()
        assert.equal(state.hasLayer(day), true)
        t.mock.timers.runAll()
        assert.equal(state.hasLayer(day), false)
    }
})

test('范围选齐后可撤销任一端，跨月保留浏览页，点其他日期重新开始', async t => {
    const pair = ['2025-10-28', '2025-11-05']
    for (const index of [0, 1]) {
        const { state, events } = await mount(t, 'calendar', { mode: 'range' })
        for (const day of pair) state.choose(day)
        state.locate(pair[index])
        await nextTick()
        const at = state.visible.value
        const other = pair[1 - index]
        state.choose(pair[index])
        await nextTick()
        assert.deepEqual(state.values.value, [other])
        assert.deepEqual(events.slice(-2), [['update:modelValue', [other]], ['change', [other]]])
        assert.equal(state.visible.value, at)
        const { min, max, index: page } = state.main.value
        assert.ok(pageWindow(page, pageRange({ min, max })).pages.every((id, i) => state.rowsAt(id, i).every(row => !row.band)))
        state.choose(pair[index])
        assert.deepEqual(state.values.value, pair)
        state.choose('2025-10-30')
        assert.deepEqual(state.values.value, ['2025-10-30'])
    }
})

test('同日范围再点清空，年和月范围遵循相同的撤销规则', async t => {
    for (const [precision, a, b] of [
        ['year', '2025', '2027'], ['month', '2025-03', '2025-07'], ['day', '2025-10-08', '2025-10-24']
    ]) {
        const { state, events } = await mount(t, 'calendar', { mode: 'range', precision })
        state.choose(a)
        state.choose(b)
        state.choose(a)
        assert.deepEqual(state.values.value, [b])
        state.choose(b)
        assert.deepEqual(state.values.value, [b, b])
        state.choose(b)
        assert.deepEqual(state.values.value, [])
        assert.deepEqual(events.slice(-2), [['update:modelValue', []], ['change', []]])
    }
})

test('受控日期时间撤销端点只回传另一端的完整格式化值', async t => {
    const pair = ['20251008093015', '20251024184639']
    for (const index of [0, 1]) {
        const picker = await mount(t, 'datetime-picker', {
            mode: 'range', modelValue: pair, valueFormat: 'YYYYMMDDHHmmss'
        })
        const calendar = await mount(t, 'calendar', { mode: 'range', modelValue: picker.state.dateValue.value })
        calendar.state.choose(calendar.state.values.value[index])
        picker.state.chooseDates(calendar.events[0][1])
        const kept = [pair[1 - index]]
        assert.deepEqual(picker.events, [['update:modelValue', kept], ['change', kept]])
        picker.props.modelValue = kept
        await nextTick()
        assert.equal(picker.state.points.value[0].time, index ? '09:30:15' : '18:46:39')
        assert.equal(picker.state.points.value[1].time, '--:--:--')
    }
})
