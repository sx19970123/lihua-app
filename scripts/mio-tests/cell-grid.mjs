import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick, ref } from 'vue'
import { checkGrid } from '../../laboratory/cell/check.ts'
import { mioSource, mount } from './runtime.mjs'
import { layout } from './overflow-rules.mjs'

test('CellGroup 允许长按卡片和投影越界，只在行内裁剪按压反馈', () => {
    const group = layout('shared/mio/cell/cell-group.uvue')
    const cell = layout('shared/mio/cell/press-cell.uvue')
    assert.equal(group.overflow(group.template.children[0]), 'visible')
    assert.equal(cell.overflow(cell.template.children[0]), 'hidden')
})

function trackColors(state) {
    return Object.fromEntries(Object.entries(state.feedback).map(([index, value]) => [index, value.track]))
}

test('CellGroup 按可见行索引隐藏相邻线，不改变轨道位置与数量', async t => {
    const { props, state } = await mount(t, 'shared/mio/cell/cell-group.uvue', {
        count: 4, mode: 'hide', inset: 52, thickness: 0.5, activeIndex: -1
    })
    const edges = state.edges.value
    assert.deepEqual(edges.map(edge => edge.style.gridRowStart), ['2', '4', '6'])
    for (const [index, hidden] of [[-1, []], [0, [0]], [1, [0, 1]], [3, [2]], [4, []]]) {
        props.activeIndex = index
        await nextTick()
        assert.equal(state.edges.value, edges)
        assert.deepEqual(trackColors(state), Object.fromEntries(hidden.map(i => [i, ''])))
    }
    for (const count of [1, 0]) {
        props.count = count
        await nextTick()
        assert.deepEqual(state.edges.value, [])
    }
})

test('CellGroup 首次高亮、切换底色、缩短和恢复列表时不会留下旧线', async t => {
    const { props, state } = await mount(t, 'shared/mio/cell/cell-group.uvue', {
        count: 300, mode: 'fill', inset: 0, thickness: 1, activeIndex: 298, fillClass: 'light'
    })
    assert.deepEqual(trackColors(state), { 297: 'light', 298: 'light' })
    for (const [patch, expected] of [
        [{ activeIndex: 297, fillClass: 'dark' }, { 296: 'dark', 297: 'dark' }],
        [{ count: 298 }, { 296: 'dark' }],
        [{ count: 1 }, {}],
        [{ count: 300, activeIndex: 0, mode: 'hide' }, { 0: '' }],
        [{ activeIndex: 1.5 }, {}],
        [{ activeIndex: -1 }, {}]
    ]) {
        Object.assign(props, patch)
        await nextTick()
        assert.deepEqual(trackColors(state), expected)
    }
})

test('居中融合按物理像素平分，奇数向上补齐，首尾只填相邻半条', async t => {
    const previous = uni.getWindowInfo
    t.after(() => {
        if (previous) uni.getWindowInfo = previous
        else delete uni.getWindowInfo
    })
    for (const [ratio, pixels] of [[2, 1], [3, 2], [3, 3], [2, 8]]) {
        uni.getWindowInfo = () => ({ pixelRatio: ratio })
        const { props, state } = await mount(t, 'shared/mio/cell/cell-group.uvue', {
            count: 3, inset: 52, thickness: pixels / ratio, activeIndex: 1, fillClass: 'light'
        })
        const above = state.feedback[0], below = state.feedback[1]
        assert.equal(above.style.bottom, '0px')
        assert.equal(below.style.top, '0px')
        assert.equal(Math.round(parseFloat(above.style.height) * ratio), Math.ceil(pixels / 2))
        assert.equal(Math.round(parseFloat(below.style.height) * ratio), Math.floor(pixels / 2))
        assert.equal(parseFloat(above.style.height) + parseFloat(below.style.height), props.thickness)
        if (pixels === 2) {
            const web = await mount(t, 'shared/mio/cell/cell-group.uvue', { ...props }, {}, {}, new Set(['WEB']))
            const { feedback } = web.state
            assert.equal(feedback[0].style.height, '1px')
            assert.match(feedback[0].style.maskImage, /to top, black 0\.333/)
            assert.match(feedback[1].style.maskImage, /to bottom, black 0\.333/)
            web.props.thickness = 4
            await nextTick()
            assert.equal(feedback[0].style.maskImage, undefined)
        }
        props.activeIndex = 0
        await nextTick()
        assert.deepEqual({ ...state.feedback }, { 0: below })
        props.activeIndex = 2
        await nextTick()
        assert.deepEqual({ ...state.feedback }, { 1: above })
        props.thickness = 4
        await nextTick()
        assert.equal(state.feedback[1].style.height, '2px')
        props.mode = 'fill'
        await nextTick()
        assert.deepEqual(trackColors(state), { 1: 'light' })
        props.activeIndex = -1
        await nextTick()
        assert.deepEqual({ ...state.feedback }, {})
    }
})

test('CellGroup 实验能识别变高行、分割线覆盖和插槽节点数量异常', () => {
    const box = (top, height) => ({ top, height, left: 16, width: 300 })
    const boxes = [box(0, 155), box(0, 48), box(48.5, 62), box(111, 44), box(48, 0.5), box(110.5, 0.5)]
    assert.ok(checkGrid(boxes, 3, 0.5).ok)
    assert.ok(!checkGrid(boxes.slice(1), 3, 0.5).ok)
    boxes[4].top -= 0.5
    assert.ok(!checkGrid(boxes, 3, 0.5).ok)
})

test('CellGroup 跳过无分割线的边界，按住时允许改变缩进和增删线', async t => {
    const { props, state } = await mount(t, 'shared/mio/cell/cell-group.uvue', {
        count: 5, activeIndex: 1, inset: 16, dividers: [false, 0, 52, true]
    })
    assert.equal(state.mode.value, 'center')
    const edges = state.edges.value
    assert.deepEqual(edges.map(e => [e.style.gridRowStart, e.lineStyle.marginLeft, e.lineStyle.marginRight]),
        [['3', '0px', '0px'], ['5', '52px', '16px'], ['7', '16px', '16px']])
    assert.deepEqual(Object.keys(state.feedback), ['1'])
    props.dividers = [true, false, 0, false]
    props.endInset = 8
    await nextTick()
    assert.deepEqual(Object.keys(state.feedback), ['0'])
    assert.equal(state.edges.value[1].lineStyle.marginRight, '8px')
    props.thickness = 0
    await nextTick()
    assert.deepEqual(state.edges.value, [])
    assert.deepEqual(Object.keys(state.feedback), [])
})

test('Menu 滑选按可见行切换边界，横排快捷项、禁用项和松手均不融合整行', async t => {
    const { layoutMenu } = await import(mioSource('components/mio-menu/core/layout.ts'))
    const { createMenuGesture } = await import(mioSource('components/mio-menu/core/menu-gesture.ts'))
    const model = layoutMenu([
        { direction: 'horizontal', options: [{ key: 'a', icon: 'star' }, { key: 'b', icon: 'bell' }] },
        { key: 'one', label: '一', divider: true }, { key: 'skip', disabled: true }, { key: 'two', label: '二' }
    ], 320)
    const selected = []
    const gesture = createMenuGesture(ref(model), ref(null), ref(false), ref(true), i => selected.push(i))
    const { props, state } = await mount(t, 'shared/mio/cell/cell-group.uvue', {
        count: model.rows.length, dividers: model.rows.map(row => row.divider)
    })
    const slide = gesture.beginSlide({ top: 0, left: 0, width: 320, height: model.height })
    const rows = new Map(model.rows.map((row, i) => [row.cells[0].index, row.horizontal ? -1 : i]))
    for (const [row, index, edges] of [[1, 2, ['0', '1']], [0, 1, []], [2, -1, []], [1, 2, ['0', '1']], [-1, -1, []]]) {
        if (row < 0) slide.finish()
        else slide.move(240, model.rows[row].cells[0].top + 20)
        assert.equal(gesture.activeIndex.value, index)
        props.activeIndex = rows.get(gesture.activeIndex.value) ?? -1
        await nextTick()
        assert.deepEqual(Object.keys(state.feedback), edges)
    }
    assert.deepEqual(selected, [2])
})

test('旧行延迟释放时保留新行的底色和下标', async () => {
    const { useCellHighlight } = await import(mioSource('shared/mio/cell/index.ts'))
    const { highlight, activeIndex, activeClass } = useCellHighlight()
    highlight(1, 'light')
    highlight(2, 'dark')
    highlight(1, '')
    assert.deepEqual([activeIndex.value, activeClass.value], [2, 'dark'])
    highlight(2, '')
    assert.deepEqual([activeIndex.value, activeClass.value], [-1, ''])
})

test('PressCell 抬手和取消时恢复分割线，侧滑、手势接管和禁用后不提交点击', async t => {
    const { state, events, props } = await mount(t, 'shared/mio/cell/press-cell.uvue', {})
    const point = { identifier: 1, clientX: 10, clientY: 10 }
    const start = { touches: [point], changedTouches: [point] }
    const end = { touches: [], changedTouches: [point] }
    const moved = { ...point, clientX: 30 }
    for (const finish of [
        () => state.press.end(end),
        () => state.press.cancelTouch(end),
        () => state.press.move({ touches: [moved], changedTouches: [moved] }),
        () => state.press.reuse(),
        () => { props.disabled = true }
    ]) {
        state.press.start(start)
        finish()
        await nextTick()
        state.onClick()
    }
    const on = ['highlight', 'mio-pressed-row'], off = ['highlight', '']
    assert.deepEqual(events, [on, off, ['select'], on, off, on, off, on, off, on, off])
})
