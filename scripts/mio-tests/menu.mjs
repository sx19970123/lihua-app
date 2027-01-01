import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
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
async function fixture(t, scrollable = false, targets) {
    const options = [
        { key: 0, label: '第一项', checked: true },
        { key: 'second', label: '第二项' },
        { key: 'disabled', label: '禁用', disabled: true },
        { key: 'last', label: '最后一项' }
    ]
    const pulses = []
    const interactive = ref(true)
    const scrolling = ref(scrollable)
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const { state, props, events } = await mount(t, 'menu', { options }, {
        onPageHide() {}, onPageShow() {}, usePopoverScrollable: () => scrolling, usePopoverInteractive: () => interactive
    }, {}, targets)
    state.list.value = { getBoundingClientRectAsync: async () => rect }
    return { state, props, events, options, pulses, interactive, scrolling }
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

test('开始滑选只采集一次选项快照，同一行内移动复用高亮，离开后仍可滑回', async t => {
    const { state, props, pulses } = await fixture(t)
    let reads = 0
    props.options[1] = { key: 'second', label: '第二项', get disabled() { reads++; return false } }
    await flush()
    const slide = state.gesture.beginSlide(rect)
    assert.equal(reads, 1)
    slide.move(80, 190)
    assert.equal(state.activeIndex.value, 1)
    const first = reads
    for (const y of [191, 193, 195]) slide.move(80, y)
    assert.equal(reads, first)
    slide.leave()
    assert.equal(state.activeIndex.value, -1)
    slide.move(80, 195)
    assert.equal(state.activeIndex.value, 1)
    assert.deepEqual(pulses, ['light'])
    slide.cancel()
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

test('加载行不高亮、不轻震，同键数据到达时不补选手指下的新项', async t => {
    const { state, props, events, pulses, options } = await fixture(t)
    const ready = options[1]
    props.options[1] = { key: ready.key, loading: true }
    state.onClick(1)
    state.onTouchStart(touch(0), 0)
    await flush()
    state.onTouchMove(touch(1))
    assert.equal(state.activeIndex.value, -1)
    props.options[1] = ready
    state.onTouchEnd(lift(1))
    state.onClick(1)
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
    state.onTouchStart(touch(1), 1)
    state.onTouchEnd(lift(1))
    assert.deepEqual(events, [['select', ready]])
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

test('独立菜单按住子项时入口消失，退回同键同形状的父层也不误选', async t => {
    const { state, props, events } = await mount(t, 'menu', { options: [
        { key: 1, label: '删除整册', danger: true },
        { key: 2, label: '展开', children: [{ key: 1, label: '收藏' }] }
    ] }, { onPageHide() {}, onPageShow() {} })
    state.list.value = { getBoundingClientRectAsync: async () => ({ ...rect, height: 52 }) }
    state.onClick(1)
    assert.deepEqual(events.shift(), ['expand', props.options[1]])
    await flush()
    state.onTouchStart(touch(0), 0)
    assert.equal(state.activeIndex.value, 0)
    props.options.splice(1, 1)
    await flush()
    assert.equal(state.parent.value, null)
    assert.equal(state.activeIndex.value, -1)
    state.onTouchEnd(lift(0))
    state.onClick(0)
    assert.deepEqual(events, [])
})

test('菜单样式等价重建不断手，实际更改样式、类名或滚动模式后取消旧触点', async t => {
    const { state, props, events, scrolling } = await fixture(t)
    props.rootStyle = { width: '208px', marginTop: '4px' }
    await flush()
    state.onTouchStart(touch(0), 0)
    props.rootStyle = { marginTop: '4px', width: '208px' }
    await flush()
    assert.equal(state.activeIndex.value, 0)
    state.onTouchEnd(lift(0))
    for (const change of [
        () => { props.rootStyle.marginTop = '20px' },
        () => { props.rootClass = 'wide' },
        () => { scrolling.value = true },
        () => { scrolling.value = false }
    ]) {
        state.onTouchStart(touch(0), 0)
        change()
        await flush()
        assert.equal(state.activeIndex.value, -1)
        state.onTouchEnd(lift(1))
        state.onClick(0)
    }
    assert.deepEqual(events, [['select', props.options[0]]])
})

test('三列布局改变列宽或宿主位置，旧量测与补发点击均不提交', async t => {
    const width = ref(192)
    const geometry = ref(rect)
    const selected = []
    const host = { width, geometry, rendered: ref(true), choose: option => selected.push(option.key) }
    const { state } = await mount(t, 'menu', { options: [
        { direction: 'horizontal', options: [1, 2, 3].map(key => ({ key, icon: 'star' })) }
    ] }, { onPageHide() {}, onPageShow() {}, inject: key => key === 'mio-popover-menu' ? host : null })
    const delayed = Promise.withResolvers()
    state.list.value = { getBoundingClientRectAsync: () => delayed.promise }
    state.onTouchStart(touch(0), 0)
    state.onTouchEnd(lift(0, 0, rect.left + 70))
    width.value = 240
    delayed.resolve({ ...rect, width: 192, height: 52 })
    await flush()
    state.onClick(0)
    state.onTouchStart(touch(0), 0)
    geometry.value = { ...rect, top: rect.top + 10 }
    assert.equal(state.activeIndex.value, -1)
    state.onTouchEnd(lift(0))
    state.onClick(0)
    assert.deepEqual(selected, [])
})

test('Web 短菜单进入下一层时阻止合成点击落到返回行，滚动菜单仍保留轻点', async t => {
    const { state, props, events, scrolling } = await fixture(t, false, new Set(['WEB']))
    props.options[0].children = [{ key: 'child', label: '子项' }]
    const prevent = t.mock.fn()
    state.onTouchStart(touch(0), 0)
    state.onTouchEnd({ ...lift(0), preventDefault: prevent })
    await flush()
    assert.equal(prevent.mock.callCount(), 1)
    assert.equal(state.depth.value, 1)
    scrolling.value = true
    state.onTouchStart(touch(0), 0)
    state.onTouchEnd({ ...lift(0), preventDefault: prevent })
    state.onClick(0)
    assert.equal(prevent.mock.callCount(), 1)
    assert.deepEqual(events.map(([name]) => name), ['expand', 'select'])
})

test('Web 左键拖选期间松开右键，继续跟踪到左键松开才提交', async t => {
    const previous = globalThis.window
    globalThis.window = new EventTarget()
    t.after(() => {
        if (previous == null) delete globalThis.window
        else globalThis.window = previous
    })
    const { state, options, events, scrolling } = await fixture(t, false, new Set(['WEB']))
    const mouse = (type, row, button, buttons) => Object.assign(new Event(type), touch(row).touches[0], { button, buttons })
    state.onMouseDown(mouse('mousedown', 0, 0, 1), 0)
    await flush()
    window.dispatchEvent(mouse('mousemove', 1, 0, 1))
    window.dispatchEvent(mouse('mouseup', 1, 2, 1))
    assert.equal(state.activeIndex.value, 1)
    assert.deepEqual(events, [])
    window.dispatchEvent(mouse('mouseup', 3, 0, 0))
    state.onClick(0)
    assert.deepEqual(events, [['select', options[3]]])

    // 可滚动列表仍走轻点，按住期间变为短列表则不能补选。
    scrolling.value = true
    state.onMouseDown(mouse('mousedown', 0, 0, 1), 0)
    window.dispatchEvent(mouse('mouseup', 0, 0, 0))
    state.onClick(0)
    state.onMouseDown(mouse('mousedown', 1, 0, 1), 1)
    scrolling.value = false
    window.dispatchEvent(mouse('mouseup', 1, 0, 0))
    state.onClick(1)
    assert.deepEqual(events, [['select', options[3]], ['select', options[0]]])
})

test('组件目录与搜索只收录 Mio 组件示例，页内分段不重复计数', async t => {
    const { state } = await mount(t, 'pages/component/menu.uvue')
    const pages = state.filteredGroups.value.flatMap(group => group.items)
    assert.equal(state.totalCount.value, new Set(pages.map(page => page.url)).size)
    for (const page of pages) {
        for (const { name } of page.section ? [page, page.section] : [page]) {
            assert.match(name, /^mio-/)
            assert.ok(existsSync(new URL(`../../components/${name}/${name}.uvue`, import.meta.url)), name)
        }
    }
    for (const keyword of ['颜色测试', '动效调试', '通知设置', '图形验证码', '字典标签', '拼图']) {
        state.keyword.value = keyword
        assert.deepEqual(state.filteredGroups.value, [], keyword)
    }
    state.keyword.value = '图片裁剪'
    assert.equal(state.filteredGroups.value[0].items[0].name, 'mio-image-cropper')
})

test('菜单与弹层按页面展示，搜索组件名或原中文名可直达对应分段', async t => {
    const { state } = await mount(t, 'pages/component/menu.uvue')
    state.category.value = '菜单与弹层'
    const entries = () => state.filteredGroups.value.flatMap(group => group.items)
    assert.deepEqual(entries().map(item => item.name), [
        'mio-menu', 'mio-popover', 'mio-popover-trigger', 'mio-tooltip', 'mio-floating-panel', 'mio-sheet', 'mio-modal', 'mio-mask'
    ])

    state.category.value = '表单'
    state.keyword.value = '菜单'
    assert.deepEqual(entries().map(item => item.name), ['mio-menu', 'mio-button-menu', 'mio-context-menu'])
    for (const [name, page, view, alias] of [
        ['mio-menu', 'mio-menu', '', '多级菜单'],
        ['mio-floating-panel', 'floating-panel', '', '露头'],
        ['mio-sheet', 'sheet', '', '底部抽屉'],
        ['mio-popover', 'popover', '', '气泡弹出层'],
        ['mio-popover-trigger', 'popover-trigger', '', 'PopoverTrigger'],
        ['mio-button-menu', 'popover', 'button-menu', '按钮菜单'],
        ['mio-context-menu', 'popover-trigger', 'context-menu', '长按菜单']
    ]) {
        const url = '/pages/component/' + page + (view ? '?view=' + view : '')
        for (const query of [name, name.slice(4).replaceAll('-', '').toUpperCase(), alias]) {
            state.keyword.value = query
            assert.equal(entries().find(item => item.name === name)?.url, url, query)
        }
        if (view) {
            const demo = await mount(t, 'pages/component/' + page + '.uvue', {}, {
                onLoad: load => load({ view }), supportsGlass: () => false
            })
            assert.equal(demo.state.view.value, view)
        }
    }
    state.keyword.value = ''
    assert.deepEqual(state.filteredGroups.value.map(group => group.title), ['表单'])
})

test('长按菜单示例只撤回当前卡片的一集，尚未观看时禁用撤回', async t => {
    const { state } = await mount(t, 'pages/component/context-menu.uvue', {}, {
        supportsGlass: () => false, isIOSAtLeast: () => false
    })
    const item = state.series.value.find(entry => entry.watched === 0)
    const undo = () => state.menuOptions(item).find(option => option.key === 'undo')
    const before = state.series.value.map(entry => entry.watched)
    assert.equal(undo().disabled, true)
    state.watchNext(item)
    assert.equal(item.watched, 1)
    assert.equal(undo().disabled, false)
    state.onSelect(item, undo())
    assert.equal(undo().disabled, true)
    assert.deepEqual(state.series.value.map(entry => entry.watched), before)
})

test('长按菜单示例只在打开后加载，取消、换卡和子菜单中途关闭均释放请求', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { state, unmount } = await mount(t, 'pages/component/context-menu.uvue', {}, {
        supportsGlass: () => false, isIOSAtLeast: () => false
    })
    const [a, b] = state.series.value
    state.mode.value = 'empty'
    assert.deepEqual(state.menuOptions(a), [])
    state.mode.value = 'async'
    assert.equal(state.menuOptions(a)[0].loading, true)
    t.mock.timers.tick(1200)
    assert.equal(state.menuOptions(a)[0].loading, true)
    state.onOpen(a)
    t.mock.timers.tick(600)
    state.onClose(a)
    state.onOpen(b)
    t.mock.timers.tick(400)
    state.onClose(a)
    assert.equal(state.menuOptions(a)[0].loading, true)
    assert.equal(state.menuOptions(b)[0].loading, true)
    t.mock.timers.tick(600)
    const progress = () => state.menuOptions(b).find(option => option.key === 'progress')
    state.onExpand(b, progress())
    assert.equal(progress().children[0].loading, true)
    state.onClose(b)
    t.mock.timers.tick(1200)
    assert.equal(state.loadedEpisodes.value, '')
    state.onOpen(b)
    unmount()
    t.mock.timers.tick(1200)
    assert.equal(state.loadedMenu.value, '')
})

test('长按菜单示例加载失败后可原位重试，重复点击只启动一次，进度不变', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { state } = await mount(t, 'pages/component/context-menu.uvue', {}, {
        supportsGlass: () => false, isIOSAtLeast: () => false
    })
    const [item] = state.series.value
    const before = item.watched
    state.mode.value = 'retry'
    state.onOpen(item)
    t.mock.timers.tick(1000)
    const retry = state.menuOptions(item)[0]
    assert.equal(retry.key, 'retry')
    assert.equal(retry.closeOnSelect, false)
    state.onSelect(item, retry)
    assert.equal(state.menuOptions(item)[0].loading, true)
    t.mock.timers.tick(500)
    state.onSelect(item, retry)
    t.mock.timers.tick(500)
    assert.equal(state.menuOptions(item)[0].key, 'favorite')
    assert.equal(item.watched, before)
    state.onClose(item)
    assert.equal(state.menuOptions(item)[0].loading, true)
})
