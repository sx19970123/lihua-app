import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { computed, ref } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { layoutMenu, menuIndexAt } = await import(mioSource('components/mio-menu/core/layout.ts'))
const { createMenuGesture } = await import(mioSource('components/mio-menu/core/menu-gesture.ts'))
const { createPreviewSlide } = await import(mioSource('shared/mio/popover/slide.ts'))

// 同一组菜单包含纯图标、纵向分支、图文快捷操作和独立选项。
function options() {
    return [
        { direction: 'horizontal', options: [
            { key: 'star', icon: 'star', checked: true, closeOnSelect: false },
            { key: 'lock', icon: 'lock', disabled: true },
            { key: 'minus', icon: 'minus', danger: true }
        ] },
        { direction: 'vertical', options: [
            { key: 1, label: '排序', children: [{ key: 'time', label: '时间' }] },
            { key: '1', label: '分享', children: [{ options: [] }] }
        ] },
        { direction: 'horizontal', options: [
            { key: 'next', label: '下一集', icon: 'plus' },
            { key: 'again', label: '重看', icon: 'refresh' }
        ] },
        { key: 'cancel', label: '取消', divider: true }
    ]
}

test('横竖组共用行列、偏移和分隔线，纯图标补齐事件文案且不改原选项', () => {
    const items = options()
    const layout = layoutMenu(items, 192)
    assert.deepEqual(layout.rows.map(row => [row.horizontal, row.height, row.divider]), [
        [true, 52, true], [false, 52, false], [false, 52, true], [true, 64, true], [false, 52, false]
    ])
    assert.equal(layout.height, 272)
    assert.deepEqual(layout.cells.map(cell => cell.top), [0, 0, 0, 52, 104, 156, 156, 220])
    assert.deepEqual(layout.cells.map(cell => cell.index), [0, 1, 2, 3, 4, 5, 6, 7])
    assert.notEqual(layout.rows[1].key, layout.rows[2].key)
    assert.deepEqual(layout.cells.filter(cell => cell.branch).map(cell => cell.option.key), [1])
    assert.equal(layout.branches, true)
    assert.deepEqual(layout.cells[0].option, { ...items[0].options[0], label: '' })
    assert.equal('label' in items[0].options[0], false)
    assert.equal(layout.cells[2].option.danger, true)
    const empty = layoutMenu([{ options: [] }, { direction: 'horizontal', options: [] }], 192)
    assert.equal(empty.rows.length, 0)
    assert.equal(empty.branches, false)
    assert.equal(empty.height, 0)
})

test('纵向组中切换加载态只占一行，不保留分支和勾选，也不覆盖原数据', () => {
    const entry = { key: 1, label: '同步中', loading: true, checked: true, children: [{ key: 'next', label: '下一集' }] }
    const groups = [{ direction: 'vertical', options: [entry] }]
    const loading = layoutMenu(groups, 192)
    assert.equal(loading.height, 52)
    assert.equal(loading.branches, false)
    assert.equal(loading.cells[0].option.disabled, true)
    assert.equal(loading.cells[0].option.checked, undefined)
    entry.loading = false
    const ready = layoutMenu(groups, 192)
    assert.equal(ready.branches, true)
    assert.equal(ready.cells[0].option, entry)
    assert.equal(entry.checked, true)
    assert.equal(entry.disabled, undefined)
})

test('横排按可用宽度换行，末行按实际数量均分，图文比纯图标预留更多宽度', () => {
    const items = Array.from({ length: 5 }, (_, key) => ({ key, icon: 'star' }))
    const group = [{ direction: 'horizontal', options: items }]
    const layout = layoutMenu(group, 192)
    assert.deepEqual(layout.rows.map(row => row.cells.length), [3, 2])
    assert.ok(layout.rows.every(row => !row.divider))
    const box = { left: 0, top: 0, width: 192, height: layout.height }
    assert.equal(menuIndexAt(layout, box, 95.99, 52), 3)
    assert.equal(menuIndexAt(layout, box, 96, 52), 4)
    items[0].label = '收藏'
    const captioned = layoutMenu(group, 192)
    assert.equal(captioned.height, 128)
    assert.notEqual(captioned.shape, layout.shape)
    assert.deepEqual(layoutMenu(group, 176).rows.map(row => row.cells.length), [2, 2, 1])
    assert.equal(layoutMenu(group, 40).rows.length, 5)
})

const shortcuts = [{ direction: 'horizontal', options: [
    { key: 'star', label: '收藏' }, { key: 'watch', label: '未看' }, { key: 'bell', label: '提醒' }
] }]

test('微信独立横排隐藏时只补测一次，重现、外层伸缩和窗口变化时重新换行，卸载后忽略旧读数', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let resize, intersect, observation, disconnected = 0, created = 0
    const previous = uni.createIntersectionObserver
    uni.createIntersectionObserver = (_, settings) => ({
        relativeTo(selector) {
            assert.equal(selector, '.mio-menu-list')
            return this
        },
        observe(selector, callback) {
            assert.equal(selector, '.mio-menu-width-probe')
            created++
            observation = settings
            intersect = callback
        },
        disconnect() { disconnected++ }
    })
    t.after(() => { uni.createIntersectionObserver = previous })
    const { state, unmount } = await mount(t, 'menu', { options: shortcuts }, {
        onPageHide() {}, onPageShow() {}, onResize(fn) { resize = fn }
    }, {}, new Set(['MP-WEIXIN']))
    let width = 0, reads = 0
    const columns = () => state.model.value.rows.map(row => row.cells.length)
    state.list.value = { async getBoundingClientRectAsync() { reads++; return { width } } }
    await flush()
    for (let i = 0; i < 3; i++) {
        t.mock.timers.tick(1000)
        await flush()
    }
    assert.equal(reads, 2)
    // 只有相交比例越过已注册阈值才发送通知，窗口尺寸始终不变。
    for (const [next, expected] of [[180, [2, 1]], [260, [3]], [158, [2, 1]]]) {
        const ratio = Math.min(next / state.probeWidth.value, 1)
        const { thresholds, initialRatio } = observation
        assert.ok(thresholds.some(v => v >= Math.min(ratio, initialRatio) && v <= Math.max(ratio, initialRatio)))
        width = next
        intersect({ intersectionRatio: ratio })
        await flush()
        assert.deepEqual(columns(), expected)
        assert.equal(created - disconnected, 1)
    }
    width = 260
    resize()
    await flush()
    assert.deepEqual(columns(), [3])
    assert.equal(created - disconnected, 1)
    const late = Promise.withResolvers()
    state.list.value.getBoundingClientRectAsync = () => late.promise
    resize()
    await flush()
    unmount()
    assert.equal(disconnected, created)
    late.resolve({ width: 88 })
    await flush()
    assert.equal(state.width.value, 260)
})

test('App 横排遇到连续高度动画不逐帧量宽，离页后释放监听，重现时按新宽度排版', async t => {
    let hide, show, notify, active = 0, reads = 0, width = 192
    const previous = globalThis.UniResizeObserver
    globalThis.UniResizeObserver = class {
        constructor(callback) { notify = height => callback([{ contentRect: { width, height } }]) }
        observe() { active++ }
        disconnect() { active-- }
    }
    t.after(() => { globalThis.UniResizeObserver = previous })
    const { state, unmount } = await mount(t, 'menu', { options: shortcuts }, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    }, {}, new Set(['APP']))
    state.list.value = { async getBoundingClientRectAsync() { reads++; return { width } } }
    await flush()
    assert.equal(active, 1)
    const initial = reads
    for (let i = 0; i < 30; i++) {
        notify(64 + i * 5)
        await flush()
    }
    assert.equal(reads - initial, 0)
    width = 180
    notify(220)
    await flush()
    assert.deepEqual(state.model.value.rows.map(row => row.cells.length), [2, 1])
    const beforeHide = reads
    hide()
    await flush()
    assert.equal(active, 0)
    width = 260
    notify(64)
    await flush()
    assert.equal(reads, beforeHide)
    assert.equal(state.width.value, 180)
    show()
    await flush()
    assert.equal(active, 1)
    assert.equal(state.width.value, 260)
    unmount()
    assert.equal(active, 0)
})

test('Web 横排按布局宽度换行，入场缩放不会把三列误排成三行', async t => {
    let notify
    const previous = globalThis.UniResizeObserver
    globalThis.UniResizeObserver = class {
        constructor(callback) { notify = callback }
        observe() {}
        disconnect() {}
    }
    t.after(() => { globalThis.UniResizeObserver = previous })
    const interactive = ref(false)
    const { state } = await mount(t, 'menu', { options: shortcuts }, {
        onPageHide() {}, onPageShow() {}, usePopoverInteractive: () => interactive
    }, {}, new Set(['WEB']))
    const columns = () => state.model.value.rows.map(row => row.cells.length)
    state.list.value = { offsetWidth: 192, getBoundingClientRectAsync: async () => ({ width: 192 * 0.37 }) }
    await flush()
    notify()
    await flush()
    assert.deepEqual(columns(), [3])
    interactive.value = true
    await flush()
    assert.deepEqual(columns(), [3])
    state.list.value.offsetWidth = 180
    notify()
    await flush()
    assert.deepEqual(columns(), [2, 1])
})

test('浮层位移和缩放后按实际矩形命中，分界归下一项，右边和底边排除在外', () => {
    const layout = layoutMenu(options(), 192)
    for (const scale of [0.75, 1, 1.125]) {
        const box = { left: 11.25, top: 328.5, width: 192 * scale, height: 272 * scale }
        for (const [x, y, expected] of [
            [0, 0, 0], [63.99, 32, 0], [64, 32, 1], [128, 51.99, 2], [160, 52, 3],
            [0, 104, 4], [95.99, 156, 5], [96, 219.99, 6], [191.99, 220, 7],
            [-1, 20, -1], [0, -1, -1], [192, 32, -1], [0, 272, -1]
        ]) {
            assert.equal(menuIndexAt(layout, box, box.left + x * scale, box.top + y * scale), expected)
        }
    }
})

const bounds = { left: 30, top: 250, width: 192, height: 272 }

// 触点位置相对于菜单左上角，松手位置只通过 changedTouches 传给组件。
function touch(x, y, end = false) {
    const point = { identifier: -3, clientX: bounds.left + x, clientY: bounds.top + y }
    return { touches: end ? [] : [point], changedTouches: [point] }
}

// 直接复用组件的布局和手势，只替换外部尺寸、选中回调和震动设备。
function fixture(t) {
    const items = ref(options())
    const width = ref(bounds.width)
    const layout = computed(() => layoutMenu(items.value, width.value))
    const list = ref({ getBoundingClientRectAsync: async () => bounds })
    const interactive = ref(true)
    const scrollable = ref(false)
    const pulses = []
    const selected = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const gesture = createMenuGesture(layout, list, scrollable, interactive, index => {
        selected.push(layout.value.cells[index].option)
    })
    t.after(gesture.cancel)
    return { items, width, layout, list, interactive, scrollable, pulses, selected, gesture }
}

test('跨列滑选经过禁用项不震，横竖分组切换与松手末点各反馈一次，合成点击不重复提交', async t => {
    const { gesture, pulses, selected } = fixture(t)
    gesture.onTouchStart(touch(24, 26), 0)
    await flush()
    for (const [x, y, index, count] of [
        [95, 26, -1, 0], [32, 26, 0, 0], [180, 26, 2, 1], [168, 24, 2, 1],
        [168, 70, 3, 2], [22, 120, 4, 3], [56, 180, 5, 4]
    ]) {
        gesture.onTouchMove(touch(x, y))
        assert.equal(gesture.activeIndex.value, index)
        assert.equal(pulses.length, count)
    }
    gesture.onTouchEnd(touch(130, 181, true))
    gesture.onClick(0)
    assert.deepEqual(pulses, Array(5).fill('light'))
    assert.deepEqual(selected.map(item => item.key), ['again'])
    assert.equal(gesture.activeIndex.value, -1)
})

test('禁用、同组重排、分支消失或换行会取消当前操作，切换勾选只更新最终选中值', async t => {
    const { items, width, gesture, selected } = fixture(t)
    for (const update of [
        () => { items.value[0].options[0].disabled = true },
        () => items.value[0].options.reverse(),
        () => { items.value[1].options[0].children = [] },
        () => { width.value = 120 }
    ]) {
        items.value = options()
        gesture.onTouchStart(touch(24, 24), 0)
        assert.equal(gesture.activeIndex.value, 0)
        update()
        assert.equal(gesture.activeIndex.value, -1)
        gesture.onTouchEnd(touch(24, 24, true))
        gesture.onClick(0)
    }
    assert.deepEqual(selected, [])
    width.value = 192
    gesture.onTouchStart(touch(24, 24), 0)
    items.value[0].options[0].checked = false
    gesture.onTouchEnd(touch(24, 24, true))
    await flush()
    assert.deepEqual(selected, [{ key: 'star', icon: 'star', label: '', checked: false, closeOnSelect: false }])
})

test('从卡片不抬手滑入缩放中的横排，离开再进入同一格不重复震动', async t => {
    const { layout, list, interactive, gesture, pulses, selected } = fixture(t)
    interactive.value = false
    const slide = createPreviewSlide(126, 80)
    slide.bind({ element: () => list.value, layout, begin: gesture.beginSlide })
    slide.layout(bounds, 96, false)
    slide.bindDrag({ x: () => 0, y: () => 0, move() {}, release() {} })
    await slide.measure()
    slide.frame(0.5, 15)
    for (const [x, y, expected] of [[100, 278, 0], [65, 278, -1], [100, 278, 0], [152, 278, 2]]) {
        slide.move({ clientX: x, clientY: y, screenX: x, screenY: y })
        assert.equal(gesture.activeIndex.value, expected)
    }
    slide.finish()
    assert.deepEqual(pulses, ['light', 'light'])
    assert.deepEqual(selected.map(item => item.key), ['minus'])
})

test('滚动优先时跨组拖动无震动且不误选，轻点仍能选择横排中的可用项', t => {
    const { gesture, scrollable, pulses, selected } = fixture(t)
    scrollable.value = true
    gesture.onTouchStart(touch(24, 24), 0)
    gesture.onTouchMove(touch(125, 180))
    gesture.onTouchEnd(touch(125, 180, true))
    gesture.onClick(0)
    assert.deepEqual(selected, [])
    assert.deepEqual(pulses, [])
    for (const [x, index] of [[96, 1], [150, 2]]) {
        gesture.onTouchStart(touch(x, 24), index)
        gesture.onTouchEnd(touch(x, 24, true))
        gesture.onClick(index)
    }
    assert.deepEqual(selected.map(item => item.key), ['minus'])
})
