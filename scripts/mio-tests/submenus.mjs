import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, createRenderer, h, inject, onBeforeUnmount, provide, reactive, ref, watch } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'
import { Provider } from './config-fixture.mjs'

// 对照 Motion 的弹簧采样，校验每一段的实际占位和裁切边界。
const { curveFor } = await import(mioSource('shared/mio/motion/core/easing.ts'))
const defaultSpring = { stiffness: 562.5, damping: 47.5 }
const spring = curveFor(defaultSpring, 320)
const halfway = spring.at(0.5)

// 裁切层给出 px 字符串，面板量测给出数值，保留亚像素精度。
function assertPx(actual, expected) {
    assert.ok(Math.abs(parseFloat(actual) - expected) < 1e-6, `实际 ${actual}，预期 ${expected}px`)
}

// 无界面宿主只提供平台节点和时钟。父子模板、事件转发、插槽和注入使用真实组件。
const noop = () => {}
const rect = (top, height = 156) => ({ left: 12, top, width: 192, height })
const renderer = createRenderer({
    createElement: tag => ({
        tag, style: { setProperty(name, value) { this[name] = value } },
        getBoundingClientRectAsync: async () => rect(148), setProgress: tag === 'mio-mask' ? noop : undefined
    }),
    createComment: () => ({}), createText: () => ({}),
    insert(node, parent, anchor) {
        if (node.parent) {
            const old = node.parent.nodes
            const index = old.indexOf(node)
            if (index >= 0) old.splice(index, 1)
        }
        node.parent = parent
        const list = parent.nodes ??= []
        list.splice(anchor == null ? list.length : list.indexOf(anchor), 0, node)
    },
    remove(node) {
        const list = node.parent.nodes
        list.splice(list.indexOf(node), 1)
    },
    patchProp(node, key, _previous, value) {
        if (node.tag === 'mio-button' || node.tag === 'mio-loading' || node.tag === 'item') (node.bindings ??= {})[key] = value
        if (key === 'onClick') node.click = value
        if (key === 'class') node.className = value
        if (key === 'style') {
            node.opacity = value?.opacity
            node.boundStyle = value
        }
        if (key === 'class' && value?.includes('mio-popover-layer')) {
            node.getBoundingClientRectAsync = async () => ({ left: 0, top: 0, width: 390, height: 760 })
        }
    },
    setText: noop, setElementText(node, text) { node.text = text }, parentNode: node => node.parent,
    nextSibling(node) {
        const list = node.parent.nodes
        return list[list.indexOf(node) + 1] ?? null
    }
})

// 在同一 Vue 树中挂载各层的脚本和模板，记录当前存活的组件。
async function component(path, components, instances, targets, hooks = {}) {
    const file = mioSource(path + '.uvue', targets)
    const source = await loadComponent(file, {
        attachContextMenu: assert.fail, prepareContextMenu: assert.fail, updateContextMenu: assert.fail,
        endContextMenuPress: assert.fail, dismissContextMenu: assert.fail, detachContextMenu: assert.fail,
        onPageHide: noop, onPageShow: noop, ...hooks, useBackManager: noop, useFormFactor: () => ({ events: ref(0) }),
        // 按压底色测试不加载 Android 的原生波纹插件。
        usePressFeedback: () => ({ pressed: ref(false), start: noop, move: noop, end: noop, cancelTouch: noop })
    }, targets)
    const { descriptor } = parse(preprocess(file, targets))
    const render = compile(descriptor.template.content, { isCustomElement: tag => !(tag in components) })
    return { ...source, components, render, setup(props, context) {
        const state = source.setup(props, context)
        instances.push(state)
        onBeforeUnmount(() => instances.splice(instances.indexOf(state), 1))
        return { ...state }
    } }
}

function elements(node, matches) {
    return matches(node) ? [node] : (node.nodes ?? []).flatMap(child => elements(child, matches))
}

// 菜单段用真实网格。列表行替身只负责保留调用方关心的插槽或点击。
async function menuRows(item, targets) {
    const CellGroup = await component('shared/mio/cell/cell-group', {}, [], targets)
    return component('components/mio-menu/parts/menu-rows', { 'mio-list-item': item, CellGroup }, [], targets)
}

// App 和 Web 直接写元素样式，微信由模板提交内联样式。
function styleOf(node) {
    const value = node.boundStyle
    const bound = typeof value === 'string' ? Object.fromEntries(value.split(';').filter(Boolean).map(s => s.split(':'))) : value
    return { ...bound, ...node.style }
}

function collapseBoxes(menu) {
    return elements(menu.list.value, node => node.className?.split(' ').includes('mio-collapse'))
}

// 分别检查真实 Collapse 的外框、裁切边界和插槽内容。
function revealOf(box) {
    const [clip] = elements(box, node => node.className === 'mio-collapse-clip')
    const [content] = elements(box, node => node.className === 'mio-collapse-content')
    return { ...styleOf(content), height: styleOf(clip).height }
}

// 加载行和普通选项共用左右两列，转圈在左，文案在右。
function assertLoadingRow(menu, label = '正在加载…') {
    const rows = elements(menu.list.value, node => node.className?.split(' ').includes('mio-menu-loading-row'))
    assert.equal(rows.length, 1)
    const [icon, text] = rows[0].nodes.filter(node => node.tag)
    assert.equal(icon.className, 'mio-menu-loading-icon')
    assert.equal(elements(icon, node => node.tag === 'mio-loading').length, 1)
    assert.equal(text.tag, 'text')
    assert.match(text.className, /\bmio-menu-loading-label\b/)
    assert.equal(text.text, label)
}

test('微信危险操作的图标和文案由同一个横排标题承载', async t => {
    const targets = new Set(['MP-WEIXIN'])
    const { layoutMenu } = await import(mioSource('components/mio-menu/core/layout.ts', targets))
    const item = { setup: (_, { slots }) => () => h('item', slots.title()) }
    const rows = await menuRows(item, targets)
    const options = [{ key: 'reset', icon: 'trash', label: '清空筛选', danger: true }]
    const container = {}
    const app = renderer.createApp({ render: () => h(rows, {
        rows: layoutMenu(options, 216).rows, hover: false
    }) })
    app.mount(container)
    t.after(() => app.unmount())
    const [title] = elements(container, node => node.className === 'mio-menu-title')
    assert.equal(elements(title, node => node.className?.split(' ').includes('mio-menu-danger-icon')).length, 1)
    assert.deepEqual(elements(title, node => node.tag === 'text').map(node => node.text), ['清空筛选'])
    const source = preprocess(mioSource('components/mio-menu/parts/menu-rows.uvue', targets), targets)
    assert.match(source, /\.mio-menu-title\s*\{[^}]*flex-direction:\s*row\b/)
})

test('横排多选独立显示底色，滑过、禁用和取消不会改变其他项，纵排保留对勾', async t => {
    const { layoutMenu } = await import(mioSource('components/mio-menu/core/layout.ts'))
    const { MENU_HIGHLIGHT } = await import(mioSource('components/mio-menu/core/menu-gesture.ts'))
    const item = { setup: (_, { slots }) => () => h('item', slots.value()) }
    const rows = await menuRows(item)
    const options = ref([
        { key: 'a', icon: 'star', checked: true },
        { key: 'b', icon: 'bell', label: '提醒', checked: false },
        { key: 'c', icon: 'lock', disabled: true, checked: true }
    ])
    const activeIndex = ref(1)
    const container = {}
    const app = renderer.createApp({ render: () => h(rows, {
        rows: layoutMenu([{ direction: 'horizontal', options: options.value },
            { key: 'd', label: '排序', checked: true }], 192).rows,
        hover: false
    }) })
    app.provide(MENU_HIGHLIGHT, { row: ref(-1), shortcut: activeIndex })
    app.mount(container)
    t.after(() => app.unmount())
    const chips = () => elements(container, node => node.className?.includes('mio-menu-shortcut-chip'))
        .map(node => node.className.replace('mio-menu-shortcut-chip', '').trim())
    assert.equal(elements(container, node => node.className === 'mio-menu-check').length, 1)
    assert.deepEqual(chips(), ['mio-menu-checked', 'mio-menu-active', 'mio-menu-checked'])
    options.value[1].checked = true
    await flush()
    assert.deepEqual(chips(), ['mio-menu-checked', 'mio-menu-checked-active', 'mio-menu-checked'])
    options.value[0].checked = false
    activeIndex.value = 2
    await flush()
    assert.deepEqual(chips(), ['', 'mio-menu-checked', 'mio-menu-checked'])
})

// 按钮、长按和独立弹层共用同一棵菜单组件树及逐帧时钟。
async function menuTree(t, targets, hooks) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const before = [uni.getWindowInfo, globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame]
    uni.getWindowInfo = () => ({ screenHeight: 760, windowTop: 0 })
    globalThis.requestAnimationFrame = callback => setTimeout(callback, 16)
    globalThis.cancelAnimationFrame = clearTimeout

    let app
    t.after(() => {
        app?.unmount()
        ;[uni.getWindowInfo, globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = before
    })
    const roots = [], menus = [], panels = []
    const surface = { setup: (_, { slots }) => () => h('view', slots.default()) }
    const { MIO_LIST } = await import(mioSource('shared/mio/list-context.ts', targets))
    const item = { emits: ['click'], setup(_, { emit }) {
        assert.equal(inject(MIO_LIST, null), null)
        return () => h('item', { onClick: () => emit('click') })
    } }
    const rows = await menuRows(item, targets)
    const header = await component('shared/mio/menu-return', { 'mio-list-item': item }, [], targets)
    const collapse = await component('components/mio-collapse/mio-collapse', {}, [], targets, hooks)
    const menu = await component('components/mio-menu/mio-menu', {
        'menu-rows': rows, 'menu-return': header, 'mio-collapse': collapse
    }, menus, targets, hooks)
    const dim = await component('components/mio-popover/parts/popover-dim', {}, [], targets)
    const child = await component('components/mio-popover/parts/popover-submenu', {
        'mio-menu': menu, 'popover-surface': surface, 'menu-return': header, 'popover-dim': dim
    }, panels, targets)
    const popover = await component('components/mio-popover/mio-popover', {
        'popover-submenu': child, 'popover-surface': surface, 'popover-dim': dim
    }, roots, targets)
    const { createMio } = await import(mioSource('shared/mio/config/index.ts', targets))
    function renderTree(render, config) {
        const container = {}
        app = renderer.createApp({ render })
        if (config) app.use(createMio(config))
        app.mount(container)
        return container
    }
    // 同时覆盖真实行模板、列表点击转发和上层手势去重。
    async function choose(depth, index, elapsed = 416) {
        const items = elements(menus[depth].list.value, node => node.tag === 'item' || node.className?.split(' ').includes('mio-menu-shortcut'))
        items[index].click()
        await flush()
        t.mock.timers.tick(elapsed)
        await flush()
    }
    // 按实际渲染累加常驻行与异步段，裁切中的行不重复计高。
    function listHeight(depth) {
        const parts = elements(menus[depth].list.value, node =>
            node.className?.split(' ').some(name => ['mio-menu-row', 'mio-cell-track', 'mio-collapse'].includes(name)))
        return parts.reduce((height, node) => {
            const style = styleOf(node)
            return height + parseFloat(style.height) + parseFloat(style.marginBottom ?? 0)
        }, 0)
    }
    return { roots, menus, panels, menu, popover, renderTree, choose, listHeight }
}

// 每次插槽渲染都创建新选项。同一个 key 的勾选、文案和可用性可以在展开期间改变。
async function fixture(t, targets, extraShortcuts = [], buttonProps = null, menuProps = {}) {
    const { roots, menus, panels, menu, popover, renderTree, choose, listHeight } = await menuTree(t, targets)
    const events = [], expanded = []
    const wrappers = []
    const buttonMenu = buttonProps == null ? null : await component('components/mio-button-menu/mio-button-menu', {
        'mio-popover': popover, 'mio-menu': menu
    }, wrappers, targets)
    const checked = ref(false)
    const disabled = ref(false)
    const prefix = ref([])
    let calls = 0
    const container = renderTree(() => buttonMenu != null ? h(buttonMenu, {
        ...buttonProps.value,
        onExpand: option => expanded.push(option),
        onSelect: option => events.push(option)
    }) : h(popover, {}, {
        default: () => {
            assert.ok(++calls < 40, '动态插槽出现重复渲染')
            return h(menu, {
                ...menuProps,
                options: [
                    { direction: 'horizontal', options: [{ key: 1, icon: 'star' }] },
                    ...prefix.value,
                    { key: 2, label: '展开', disabled: disabled.value, children: [
                        { direction: 'horizontal', options: [
                            { key: 'toggle', label: '收藏', icon: 'star', closeOnSelect: false, checked: checked.value },
                            ...extraShortcuts
                        ] },
                        { key: 'nested', label: '选集', children: Array.from({ length: 24 }, (_, key) => ({ key, label: '第' + key + '集' })) }
                    ] },
                    { key: 3, label: '第三行' }
                ],
                onExpand(option) { expanded.push(option.key) },
                onSelect(option) {
                    events.push(option.key)
                    if (option.key === 'toggle') checked.value = !checked.value
                }
            })
        }
    }))
    const root = roots[0]
    root.anchor.value.getBoundingClientRectAsync = async () => rect(88, 52)
    const trigger = elements(container, node => node.tag === 'mio-button')[0]
    if (buttonMenu != null) {
        assert.equal(menus.length, 0)
        trigger.click()
    } else root.open()
    await flush()
    t.mock.timers.tick(416)
    root.refresh()
    await flush()
    assert.equal(root.interactive.value, true)
    // 按从根层到顶层的顺序读取模板最终写入的遮罩透明度。
    function tints() {
        return elements(container, node => node.className === 'mio-popover-tint').map(node => node.opacity)
    }
    // 从根菜单开始，点击指定层未被子菜单盖住的部分。
    function tapParent(depth = 0) {
        elements(container, node => node.className === 'mio-popover-dim')[depth].click({ stopPropagation: noop })
    }
    // 通过返回行的点击路径退回，不直接操作控制器。
    function back() {
        const headers = elements(container, node => node.className === 'mio-menu-return')
        elements(headers.at(-1), node => node.tag === 'item')[0].click()
    }
    return { root, menus, panels, disabled, prefix, events, expanded, choose, back, tapParent, tints, trigger, listHeight, wrapper: wrappers[0] }
}

test('嵌套菜单的选项和返回行不登记到外层 List，勾选不重建轨道', async t => {
    const { menu, menus, renderTree, choose } = await menuTree(t)
    const { MIO_LIST } = await import(mioSource('shared/mio/list-context.ts'))
    const checked = ref(false)
    const parent = { setup() {
        provide(MIO_LIST, {})
        return () => h(menu, { options: [{ key: 0, label: '排序', children: [
            { key: 1, label: '正序', checked: checked.value, divider: true },
            { key: 2, label: '倒序' }
        ] }] })
    } }
    const container = renderTree(() => h(parent))
    await choose(0, 0)
    const track = () => elements(container, node => node.className?.includes('mio-cell-track'))[0]
    const style = track().boundStyle
    checked.value = true
    await flush()
    assert.ok(menus[0].model.value.cells[0].option.checked)
    assert.equal(track().boundStyle, style)
})

test('混排滑选跨过异步段时两侧共用同一条线，展开前后行距和命中不变', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    uni.getWindowInfo = () => ({ screenHeight: 760, windowTop: 0, pixelRatio: 3 })
    const options = reactive([
        { direction: 'horizontal', options: [{ key: 'a', icon: 'star' }, { key: 'b', icon: 'bell' }] },
        { key: 'local', label: '本地', divider: true },
        { key: 'wait', loading: true, divider: true },
        { key: 'last', label: '共享', divider: true },
        { key: 'skip', label: '禁用', disabled: true }
    ])
    const selected = []
    renderTree(() => h(menu, { options, reveal: { duration: 320 }, onSelect: item => selected.push(item.key) }))
    await flush()
    const current = menus[0]
    const find = name => elements(current.list.value, node => node.className?.split(' ').includes(name))
    const tracks = () => find('mio-cell-track')
    const lit = () => tracks().flatMap((node, i) =>
        elements(node, child => child.className?.includes('mio-cell-part')).length ? [i] : [])
    assert.equal(find('mio-cell-group').length, 3)
    assert.equal(tracks().length, 4)
    assert.equal(find('mio-menu-boundary').length, 2)
    assertPx(listHeight(0), 260)
    for (const track of tracks()) assertPx(styleOf(track).height, 2 / 3)

    const slide = current.gesture.beginSlide(rect(0, 260))
    for (const [y, index, edges] of [[65, 2, [0, 1]], [20, 1, []], [120, -1, []], [160, 4, [2, 3]], [210, -1, []]]) {
        slide.move(150, y)
        await flush()
        assert.equal(current.activeIndex.value, index)
        assert.deepEqual(lit(), edges)
    }
    slide.cancel()
    options.splice(2, 1, { key: 'one', label: '第一项', divider: true }, { key: 'two', label: '第二项', divider: true })
    await flush()
    t.mock.timers.tick(160)
    await flush()
    assertPx(listHeight(0), 260 + 52 * halfway)
    assertPx(revealOf(collapseBoxes(current)[0]).height, 104 * halfway)
    t.mock.timers.tick(160)
    await flush()
    assertPx(listHeight(0), 312)
    const stable = tracks()
    assert.equal(stable.length, 5)
    const next = current.gesture.beginSlide(rect(0, 312))
    for (const [y, edges] of [[103.9, [0, 1]], [104, [1, 2]], [156, [2, 3]], [208, [3, 4]]]) {
        next.move(150, y)
        await flush()
        assert.deepEqual(lit(), edges)
        assert.ok(tracks().every((track, i) => track === stable[i]))
    }
    next.finish()
    await flush()
    assert.deepEqual(lit(), [])
    assert.deepEqual(selected, ['last'])
    options[1].divider = false
    await flush()
    assert.equal(find('mio-menu-boundary').length, 1)
    assert.equal(tracks().length, 4)
    assertPx(listHeight(0), 312)
})

test('滑选只更新相关段，页面隐藏即清除高亮并暂停加载行', async t => {
    const hidden = ref(false)
    const { menu, menus, renderTree } = await menuTree(t, new Set(['WEB']), { usePageHidden: () => hidden })
    let reads = 0
    const options = [
        { key: 0, label: '第一项', divider: true },
        { key: 1, label: '第二项', divider: true },
        { key: 2, loading: true },
        { key: 3, label: '其他段', get icon() { reads++; return 'star' } }
    ]
    const container = renderTree(() => h(menu, { options }))
    const current = menus[0]
    const loading = () => elements(container, node => node.tag === 'mio-loading')[0].bindings.paused
    const lit = () => elements(container, node => node.className?.split(' ').includes('mio-menu-active'))
    assert.ok(reads > 0)
    const slide = current.gesture.beginSlide(rect(0, 208))
    reads = 0
    for (const y of [26, 78]) {
        slide.move(48, y)
        await flush()
        assert.equal(reads, 0)
    }
    slide.move(48, 182)
    await flush()
    assert.equal(lit().length, 1)
    assert.equal(current.activeIndex.value, 3)
    assert.equal(loading(), false)
    hidden.value = true
    await flush()
    assert.equal(lit().length, 0)
    assert.equal(current.activeIndex.value, -1)
    assert.equal(loading(), true)
    hidden.value = false
    await flush()
    slide.move(48, 26)
    assert.equal(current.activeIndex.value, -1)
    assert.equal(loading(), false)
})

for (const platform of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']) {
    test(platform + ' 滚动菜单轻点只有一份反馈，拖动取消、松手和普通点击各自复原', async t => {
        const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
        const { menu, menus, renderTree } = await menuTree(t, targets, { usePopoverScrollable: () => ref(true), onResize: noop })
        const options = [0, 1, 2].map(key => ({ key, label: String(key), divider: true }))
        const selected = []
        const container = renderTree(() => h(menu, { options, onSelect: item => selected.push(item.key) }))
        const current = menus[0]
        const point = { identifier: -1, clientX: 32, clientY: 80 }
        const down = { touches: [point], changedTouches: [point] }
        const up = { touches: [], changedTouches: [point] }
        const ripple = platform === 'APP-ANDROID'
        const count = name => elements(container, node => node.className?.split(' ').includes(name)).length
        const item = elements(container, node => node.tag === 'item')[1]
        assert.equal(item.bindings.hover, ripple)
        current.onTouchStart(down, 1)
        await flush()
        assert.equal(count('mio-menu-active'), ripple ? 0 : 1)
        assert.equal(count('mio-cell-part'), ripple ? 0 : 2)
        current.onTouchMove({ ...down, changedTouches: [{ ...point, clientY: 86 }] })
        await flush()
        assert.equal(count('mio-menu-active'), 0)
        assert.equal(count('mio-cell-part'), 0)
        current.onTouchEnd(up)
        item.click()
        assert.deepEqual(selected, [])
        current.onTouchStart(down, 1)
        current.onTouchEnd(up)
        item.click()
        await flush()
        assert.deepEqual(selected, [1])
        assert.equal(count('mio-cell-part'), 0)
    })
}

test('独立菜单加载行左侧转圈，右侧默认文案可以替换', async t => {
    let hide, show
    const { menu, menus, renderTree } = await menuTree(t, undefined, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    const options = reactive([{ key: 'pending', loading: true }])
    renderTree(() => h(menu, { options }))
    assertLoadingRow(menus[0])
    options[0].label = '同步片单'
    await flush()
    assertLoadingRow(menus[0], '同步片单')
    const [spinner] = elements(menus[0].list.value, node => node.tag === 'mio-loading')
    hide()
    await flush()
    assert.equal(spinner.bindings.paused, true)
    show()
    await flush()
    assert.equal(spinner.bindings.paused, false)
})

test('普通列表不挂载 Collapse，独立菜单返回后不继承下一层的揭示', async t => {
    const { menu, menus, renderTree, choose, listHeight } = await menuTree(t)
    const options = ref([{ key: 'same', label: '云端', children: [{ key: 'same', loading: true }] }])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 320 } }))
    const current = menus[0]
    assert.equal(collapseBoxes(current).length, 0)
    await choose(0, 0)
    assertLoadingRow(current)
    options.value[0].children = [{ key: 'same', label: '本月' }, { key: 2, label: '上月' }]
    await flush()
    t.mock.timers.tick(160)
    await flush()
    assertPx(listHeight(0), 52 + 52 * halfway)
    current.back()
    await flush()
    assert.equal(collapseBoxes(current).length, 0)
    assert.equal(current.tapOnly.value, false)
    t.mock.timers.tick(320)
    await flush()
    assert.equal(listHeight(0), 52)
    await choose(0, 0, 0)
    assert.equal(listHeight(0), 104)
    assert.equal(collapseBoxes(current).length, 0)
})

test('关闭揭示时结果直接渲染，加载完成同轮恢复动效仍从原占位展开', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const row = key => ({ key, label: key })
    const pending = [row('本地'), { key: '等待', loading: true }, row('共享')]
    const ready = [row('本地'), row('上午'), row('下午'), row('共享')]
    const options = ref(pending)
    const settings = reactive({ motion: 'essential', reveal: { duration: 320 } })
    renderTree(() => h(menu, { ...settings, options: options.value }))
    const current = menus[0]
    for (const off of ['motion', 'duration']) {
        settings.motion = off === 'motion' ? 'essential' : 'full'
        settings.reveal.duration = off === 'duration' ? 0 : 320
        options.value = pending
        await flush()
        assertLoadingRow(current)
        for (const checked of [false, true, false]) {
            options.value = ready.map(item => ({ ...item, checked }))
            await flush()
            assert.equal(collapseBoxes(current).length, 0)
            assert.equal(current.sections.value.length, 1)
            assert.equal(current.tapOnly.value, false)
            assert.equal(listHeight(0), 208)
        }
        options.value = pending
        await flush()
        settings.motion = 'full'
        settings.reveal.duration = 320
        options.value = ready
        await flush()
        assert.equal(current.revealing.value, true)
        assert.equal(listHeight(0), 156)
        t.mock.timers.tick(320)
        await flush()
        assert.equal(listHeight(0), 208)
    }
})

test('同高替换也从顶部下滑揭示，首帧不闪出完整内容，勾选回写不重播', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const options = ref([{ key: 'only', loading: true }])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 320 } }))
    options.value = [{ key: 'only', label: '云端片单' }]
    await flush()
    const content = () => revealOf(collapseBoxes(menus[0])[0])
    assert.equal(Number(content().opacity), 0)
    assert.equal(content().height, '0px')
    assert.equal(listHeight(0), 52)
    assert.equal(menus[0].tapOnly.value, true)
    t.mock.timers.tick(160)
    await flush()
    assertPx(content().height, 52 * halfway)
    assert.ok(content().opacity > 0 && content().opacity < 1)
    assert.match(content().transform, /translateY\(-[\d.]+px\)/)
    options.value = [{ key: 'only', label: '云端片单', checked: true }]
    await flush()
    assertPx(content().height, 52 * halfway)
    t.mock.timers.tick(160)
    await flush()
    assert.equal(listHeight(0), 52)
    assert.equal(Number(content().opacity || 1), 1)
    assert.equal(menus[0].tapOnly.value, false)
})

test('混排仅揭示中间新增的选项，前后已有行保留节点，滑选不能命中未露出的行', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const first = { key: 'first', label: '本地' }
    const last = { key: 'last', label: '共享' }
    const options = ref([first, { key: 'wait', loading: true }, last])
    const chosen = []
    renderTree(() => h(menu, {
        options: options.value, reveal: { duration: 320 }, onSelect: item => chosen.push(item.key)
    }))
    const current = menus[0]
    const items = () => elements(current.list.value, node => node.tag === 'item')
    const [before, after] = items()
    const [placeholder] = collapseBoxes(current)
    assert.ok(placeholder)
    options.value = [first, ...[1, 2, 3].map(key => ({ key, label: '第' + key + '项' })), last]
    await flush()
    t.mock.timers.tick(160)
    await flush()
    const parts = collapseBoxes(current)
    assertPx(listHeight(0), 156 + 104 * halfway)
    assert.equal(parts.length, 1)
    assert.ok(parts[0] === placeholder)
    assertPx(revealOf(placeholder).height, 156 * halfway)
    assert.ok(items()[0] === before)
    assert.ok(items().at(-1) === after)
    const point = { identifier: 0, clientX: 32, clientY: 174 }
    current.onTouchStart({ touches: [point], changedTouches: [point] }, 0)
    current.onTouchEnd({ touches: [], changedTouches: [{ ...point, clientY: 300 }] })
    current.onClick(0)
    assert.deepEqual(chosen, [])
    t.mock.timers.tick(160)
    await flush()
    assert.equal(listHeight(0), 260)
    assert.equal(current.tapOnly.value, false)
})

test('加载完成时一并移除前面的临时选项，结果仍然接续原有占位', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const tail = { key: 'local', label: '本地' }
    const options = ref([{ key: 'retry', label: '取消' }, { key: 'async', loading: true }, tail])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 320 } }))
    const [box] = collapseBoxes(menus[0])
    options.value = [{ key: 'one', label: '本周' }, { key: 'two', label: '下周' }, tail]
    await flush()
    assert.ok(collapseBoxes(menus[0])[0] === box)
    assert.equal(listHeight(0), 104)
    t.mock.timers.tick(160)
    await flush()
    assertPx(listHeight(0), 104 + 52 * halfway)
    t.mock.timers.tick(160)
    await flush()
    assert.equal(listHeight(0), 156)
})

test('同键结果在加载完成时与常驻行换序，仍复用原有占位，随后新增的结果一起揭示', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const fixed = { key: 1, label: '本地' }
    const options = ref([{ key: '1', loading: true }, fixed])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 320 } }))
    const [box] = collapseBoxes(menus[0])
    options.value = [fixed, { key: '1', label: '本周' }, { key: 'next', label: '下周' }]
    await flush()
    assert.ok(collapseBoxes(menus[0])[0] === box)
    assert.equal(revealOf(box).height, '0px')
    assert.equal(listHeight(0), 104)
    t.mock.timers.tick(160)
    await flush()
    assertPx(revealOf(box).height, 104 * halfway)
    assertPx(listHeight(0), 104 + 52 * halfway)
    t.mock.timers.tick(160)
    await flush()
    assert.equal(listHeight(0), 156)
})

test('同键结果排在新增行中间时整段揭示，换序到另一侧的新增行不抢占容器', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const fixed = { key: 'local', label: '本地' }
    const options = ref([{ key: 'cloud', loading: true }, fixed])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 320 } }))
    const [box] = collapseBoxes(menus[0])
    options.value = [{ key: 'new', label: '新增操作' }, fixed, { key: 'first', label: '精选' },
        { key: 'cloud', label: '本周' }, { key: 'last', label: '下周' }]
    await flush()
    assert.ok(collapseBoxes(menus[0])[0] === box)
    assert.equal(elements(box, node => node.tag === 'item').length, 3)
    assert.equal(listHeight(0), 156)
    t.mock.timers.tick(160)
    await flush()
    assertPx(revealOf(box).height, 156 * halfway)
    assertPx(listHeight(0), 156 + 104 * halfway)
})

test('相邻的加载行同时替换时保留两段占位，选项换键也不丢失首帧', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const options = ref([{ key: 1, loading: true }, { key: '1', loading: true }])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 320 } }))
    const current = menus[0]
    const [a, b] = collapseBoxes(current)
    options.value = [2, 3, 4, 5].map(key => ({ key, label: '片单' + key }))
    await flush()
    assert.equal(listHeight(0), 104)
    assert.ok(collapseBoxes(current)[0] === a && collapseBoxes(current)[1] === b)
    assert.equal(revealOf(a).height, '0px')
    assert.equal(revealOf(b).height, '0px')
    t.mock.timers.tick(160)
    await flush()
    assertPx(listHeight(0), 104 + 104 * halfway)
    t.mock.timers.tick(160)
    await flush()
    assert.equal(listHeight(0), 208)
    assert.equal(current.tapOnly.value, false)
})

test('两段交错返回，子面板合计实际占位，最后一段同高揭示结束才恢复滑选', async t => {
    const settings = { reveal: { duration: 320 } }
    const { menus, panels, prefix, choose, listHeight } = await fixture(t, undefined, [], null, settings)
    const divider = { key: 'fixed', label: '本地' }
    prefix.value = [{ key: 'cloud', label: '云端', children: [
        { key: 1, loading: true }, divider, { key: '1', loading: true }
    ] }]
    await flush()
    await choose(0, 1)
    const child = menus[1]
    const [first, second] = collapseBoxes(child)
    const ready = [2, 3, 4].map(key => ({ key, label: '片单' + key }))
    prefix.value[0].children = [...ready, divider, { key: '1', loading: true }]
    await flush()
    t.mock.timers.tick(160)
    await flush()
    assertPx(listHeight(1), 156 + 104 * halfway)
    assertPx(panels[0].plan.value.height, 208 + 104 * halfway)
    prefix.value[0].children = [...ready, divider, { key: '1', label: '共享' }]
    await flush()
    assert.ok(collapseBoxes(child)[0] === first && collapseBoxes(child)[1] === second)
    assertPx(revealOf(first).height, 156 * halfway)
    assert.equal(revealOf(second).height, '0px')
    t.mock.timers.tick(160)
    await flush()
    assert.equal(listHeight(1), 260)
    assert.equal(panels[0].plan.value.height, 312)
    assertPx(revealOf(second).height, 52 * halfway)
    assert.equal(child.tapOnly.value, true)
    t.mock.timers.tick(160)
    await flush()
    assert.equal(child.tapOnly.value, false)
})

test('加载键在横排结果第二格，整行沿用占位，不要求页面把同键项排在首格', async t => {
    const { menu, menus, renderTree } = await menuTree(t)
    const options = ref([{ key: 'star', loading: true }])
    renderTree(() => h(menu, { options: options.value }))
    const [box] = collapseBoxes(menus[0])
    options.value = [{ direction: 'horizontal', options: [
        { key: 'add', icon: 'plus' }, { key: 'star', icon: 'star' }
    ] }]
    await flush()
    assert.ok(collapseBoxes(menus[0])[0] === box)
    assert.equal(revealOf(box).height, '0px')
    t.mock.timers.tick(400)
    await flush()
    assert.equal(menus[0].tapOnly.value, false)
})

test('横排结果首次量宽后换行仍能揭示，回弹只改变位移，不收回已经露出的行', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t, new Set(['WEB']))
    const options = ref([{ key: 'pending', loading: true }])
    renderTree(() => h(menu, { options: options.value, reveal: { duration: 400, stiffness: 625, damping: 8 } }))
    menus[0].list.value.offsetWidth = 150
    options.value = [{ direction: 'horizontal', options: Array.from({ length: 7 }, (_, key) => ({ key, icon: 'star' })) }]
    await flush()
    assert.equal(menus[0].model.value.rows.length, 3)
    assert.equal(listHeight(0), 52)
    const content = () => revealOf(collapseBoxes(menus[0])[0])
    t.mock.timers.tick(48)
    await flush()
    assert.ok(listHeight(0) > 52 && listHeight(0) < 156)
    t.mock.timers.tick(80)
    await flush()
    assert.equal(listHeight(0), 156)
    assert.match(content().transform, /translateY\(1\./)
    t.mock.timers.tick(128)
    await flush()
    assert.equal(listHeight(0), 156)
    assert.equal(content().height, '156px')
    t.mock.timers.tick(144)
    await flush()
    assert.equal(menus[0].revealing.value, false)
    options.value[0].options[0].label = '收藏'
    await flush()
    assert.ok(listHeight(0) > 156)
    assert.equal(listHeight(0), menus[0].model.value.height)
    assert.equal(menus[0].tapOnly.value, false)
})

test('微信旧高度容器收到的是本帧实际增量，常驻行和同高替换不重复计高', async t => {
    const targets = new Set(['MP-WEIXIN'])
    const { RESIZE_TRANSITION_NOTIFY } = await import(mioSource('components/mio-resize-transition/types.ts', targets))
    const { menu, renderTree, listHeight } = await menuTree(t, targets, { onResize: noop })
    const delta = []
    const options = ref([{ key: 'local', label: '本地' }, { key: 'a', loading: true }, { key: 'b', loading: true }])
    const parent = { setup() {
        provide(RESIZE_TRANSITION_NOTIFY, (height, ms) => delta.push([height, ms]))
        return () => h(menu, { options: options.value, reveal: { duration: 320 } })
    } }
    renderTree(() => h(parent))
    options.value.splice(1, 2, ...[1, 2, 3, 4].map(key => ({ key, label: '片单' + key })))
    await flush()
    assert.deepEqual(delta, [])
    let previous = 156
    for (const height of [156 + 104 * halfway, 260]) {
        t.mock.timers.tick(160)
        await flush()
        assertPx(listHeight(0), height)
        assert.equal(delta.length, 1)
        const [change, duration] = delta.shift()
        assertPx(change, height - previous)
        assert.equal(duration, 0)
        previous = height
    }
})

test('子面板继承入口的弹簧参数和时长，切换必要动效后连同返回行一起稳定', async t => {
    const params = { stiffness: 100, damping: 20, velocity: 1 }
    const settings = reactive({ reveal: { duration: 320, ...params } })
    const { menus, panels, prefix, choose, listHeight } = await fixture(t, undefined, [], null, settings)
    prefix.value = [{ key: 'cloud', label: '云端', children: [{ key: 'wait', loading: true }] }]
    await flush()
    await choose(0, 1)
    prefix.value[0].children = [1, 2, 3].map(key => ({ key, label: '片单' + key }))
    await flush()
    t.mock.timers.tick(160)
    await flush()
    const height = 52 + 104 * curveFor(params, 320).at(0.5)
    assertPx(listHeight(1), height)
    assertPx(panels[0].plan.value.height, height + 52)
    settings.motion = 'essential'
    await flush()
    assert.equal(listHeight(1), 156)
    assert.equal(panels[0].plan.value.height, 208)
    assert.equal(menus[1].revealing.value, false)
    delete settings.motion
    await flush()
    assert.equal(menus[1].revealing.value, false)
})

test('菜单按字段透传时长和弹簧参数，撤销后依次恢复 Collapse 配置和默认值', async t => {
    const { menu, menus, renderTree, listHeight } = await menuTree(t)
    const pending = [{ key: 'pending', loading: true }]
    const options = ref(pending)
    const reveal = ref()
    const inherited = { stiffness: 100, damping: 20, velocity: 1 }
    const custom = { stiffness: 225, damping: 30, velocity: 0 }
    const local = ref({ collapse: { duration: 320, ...inherited } })
    renderTree(() => h(Provider, { config: local.value }, () => h(menu, { options: options.value, reveal: reveal.value })))
    async function verify(settings, expected) {
        reveal.value = settings
        options.value = pending
        await flush()
        options.value = [1, 2, 3].map(key => ({ key, label: '片单' + key }))
        await flush()
        t.mock.timers.tick(160)
        await flush()
        assertPx(listHeight(0), 52 + 104 * expected)
        t.mock.timers.tick(160)
        await flush()
        assert.equal(menus[0].tapOnly.value, false)
    }
    const progress = curveFor(inherited, 320).at(0.5)
    await verify(undefined, progress)
    await verify({ duration: 160 }, 1)
    await verify(custom, curveFor(custom, 320).at(0.5))
    await verify({ damping: 32 }, curveFor({ ...inherited, damping: 32 }, 320).at(0.5))
    await verify({ stiffness: 64 }, curveFor({ ...inherited, stiffness: 64 }, 320).at(0.5))
    await verify({ velocity: 0 }, curveFor({ ...inherited, velocity: 0 }, 320).at(0.5))
    await verify({ stiffness: 36, damping: 0 }, curveFor({ ...inherited, stiffness: 36, damping: 0 }, 320).at(0.5))
    await verify(undefined, progress)
    await verify({ ease: custom }, progress)
    local.value = { collapse: { duration: 320 } }
    await verify(undefined, halfway)
    await verify({ damping: 56 }, curveFor({ ...defaultSpring, damping: 56 }, 320).at(0.5))
    // 较低阻尼下内容可回弹，面板高度仍以目标高度为上限。
    await verify({ damping: 32 }, 1)
    local.value = { collapse: { duration: 320, stiffness: 100 } }
    await verify({ damping: 20, velocity: 1 }, progress)
})

test('菜单继承应用和局部动效，显式设置可撤销，隐藏页面或零时长直接显示结果', async t => {
    let hide, show
    const { menu, menus, renderTree, listHeight } = await menuTree(t, undefined, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    const pending = [{ key: 1, loading: true }]
    const ready = [{ key: 1, label: '本周' }, { key: 2, label: '下周' }]
    const props = reactive({ options: pending })
    const local = ref()
    renderTree(() => h(Provider, { config: local.value }, () => h(menu, { ...props })), { motion: 'essential' })
    const state = menus[0]
    async function loaded(animate) {
        props.options = pending
        await flush()
        props.options = ready
        await flush()
        assert.equal(state.revealing.value, animate)
        assert.equal(listHeight(0), animate ? 52 : 104)
    }
    await loaded(false)
    local.value = { menu: { motion: 'full' } }
    await loaded(true)
    hide()
    await flush()
    assert.equal(listHeight(0), 104)
    assert.equal(state.revealing.value, false)
    await loaded(false)
    show()
    await flush()
    assert.equal(state.revealing.value, false)
    local.value = undefined
    props.motion = 'full'
    await loaded(true)
    t.mock.timers.tick(144)
    await flush()
    assertPx(listHeight(0), 52 + 52 * curveFor(defaultSpring, 288).at(0.5))
    t.mock.timers.tick(144)
    await flush()
    assert.equal(listHeight(0), 104)
    assert.equal(state.revealing.value, false)
    props.motion = undefined
    await loaded(false)
    props.motion = 'full'
    props.reveal = { duration: 0 }
    await loaded(false)
    props.reveal = { stiffness: -1, damping: 18 }
    await loaded(false)
})

test('ButtonMenu 无需转传入场属性，内置 Popover 和子菜单同步继承局部配置', async t => {
    const targets = new Set(['WEB'])
    const provider = await component('components/mio-config-provider/mio-config-provider', {}, [], targets)
    const { roots, panels, menu, popover, renderTree, choose } = await menuTree(t, targets)
    const button = await component('components/mio-button-menu/mio-button-menu', {
        'mio-popover': popover, 'mio-menu': menu
    }, [], targets)
    const config = { popover: { elastic: false, duration: 400 } }
    const menuOptions = [{ key: 'more', label: '更多', children: [{ key: 'save', label: '收藏' }] }]
    const container = renderTree(() => h(provider, { config }, () => h(button, { text: '操作', menuOptions })))
    const root = roots[0]
    root.anchor.value.getBoundingClientRectAsync = async () => rect(88, 52)
    elements(container, node => node.tag === 'mio-button')[0].click()
    await flush()
    // 400ms 动画的回弹峰值本应在 256ms。无回弹时，两个面板都还在减速展开。
    t.mock.timers.tick(256)
    const transform = root.frame.value.style.transform
    const scale = Number(transform.slice(6, -1))
    assert.ok(scale > 0.37 && scale < 1)
    assert.equal(root.interactive.value, false)
    t.mock.timers.tick(144)
    assert.equal(root.interactive.value, true)
    await choose(0, 0, 256)
    assert.equal(panels[0].motionStyle.value.transform, transform)
    assert.equal(panels[0].interactive.value, false)
    t.mock.timers.tick(144)
    assert.equal(panels[0].interactive.value, true)
})

test('Android ContextMenu 在预排版或展示中撤下预览插槽，释放原卡且可再次打开', async t => {
    const targets = new Set(['APP', 'APP-ANDROID'])
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
    const { roots, menu, popover, renderTree } = await menuTree(t, targets)
    const context = await component('components/mio-context-menu/mio-context-menu', {
        'mio-popover': popover, 'mio-menu': menu
    }, [], targets)
    const controller = usePopover()
    const preview = ref(true)
    const events = [], hidden = []
    const request = () => ({
        value: 1, scale: 1, rect: rect(120), readRect: async () => rect(120), setHidden: value => hidden.push(value)
    })
    renderTree(() => h(context, {
        controller, menuOptions: [{ key: 1, label: '收藏' }],
        onOpen: () => events.push('open'), onClose: () => events.push('close')
    }, preview.value ? { preview: () => h('card') } : {}))
    const first = request()
    assert.equal(controller.prepare(first), true)
    await flush()
    preview.value = false
    await flush()
    assert.equal(controller.open(first), false)
    assert.equal(roots.length, 0)
    assert.deepEqual(events, [])
    assert.deepEqual(hidden, [false])

    preview.value = true
    await flush()
    assert.equal(controller.open(request()), true)
    await flush()
    assert.deepEqual(events, ['open'])
    preview.value = false
    await flush()
    assert.equal(roots.length, 0)
    assert.deepEqual(hidden, [false, true, false])
    assert.deepEqual(events, ['open', 'close'])
})

test('ContextMenu 展示期间可逐层改宽和撤销，显式零恢复自适应，其他卡片组沿用应用值', async t => {
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts'))
    const { roots, menu, popover, renderTree } = await menuTree(t)
    const context = await component('components/mio-context-menu/mio-context-menu', {
        'mio-popover': popover, 'mio-menu': menu
    }, [])
    const app = ref({ motion: 'essential', popover: { contentWidth: 120 } })
    const local = ref()
    const width = ref()
    const choices = [{ key: 1, label: '收藏' }]
    const controller = usePopover()
    const sibling = usePopover()
    const events = []
    const card = (host, contentWidth) => h(context, {
        controller: host, menuOptions: choices, contentWidth,
        onOpen: () => events.push('open'), onClose: () => events.push('close')
    }, { preview: () => h('card') })
    renderTree(() => [h(Provider, { config: local.value }, () => card(controller, width.value)), card(sibling)], app)
    assert.equal(controller.open({ value: 1, scale: 1, rect: rect(120), readRect: async () => rect(120), setHidden: noop }), true)
    await flush()
    const [panel, other] = roots
    assert.equal(panel.contentBounds.value.width, '250px')
    panel.body.value.getBoundingClientRectAsync = async () => ({
        ...rect(148, 52), width: parseFloat(panel.contentBounds.value.width ?? '168')
    })
    // 按实际面板的定位宽度核对，避免只读到外层 Props。
    async function check(expected) {
        await flush()
        assert.equal(panel.ctx.placement.value.width, expected)
        assert.equal(panel.phase.value, 'open')
    }
    app.value.contextMenu = { contentWidth: 232 }
    await check(232)
    local.value = { contextMenu: { contentWidth: 208, platform: { 'app-ios': { contentWidth: 216 } } } }
    await check(216)
    assert.equal(other.contentBounds.value.width, '232px')
    width.value = 480
    await check(374)
    width.value = 0
    await check(168)
    width.value = undefined
    await check(216)
    delete local.value.contextMenu.platform
    await check(208)
    local.value = undefined
    await check(232)
    delete app.value.contextMenu
    await check(250)
    controller.close()
    controller.refresh()
    await flush()
    assert.equal(panel.phase.value, 'hidden')
    assert.deepEqual(events, ['open', 'close'])
})

const maxTint = 0.2
for (const platform of ['APP-IOS', 'APP-ANDROID', 'MP-WEIXIN', 'WEB']) {
    const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
    test(platform + ' 长按菜单只渲染当前卡片，等待、连续选择、展开及预览点击共用一份宿主', async t => {
        const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
        const { roots, menus, menu, popover, renderTree, choose, listHeight } = await menuTree(t, targets)
        const context = await component('components/mio-context-menu/mio-context-menu', {
            'mio-popover': popover, 'mio-menu': menu
        }, [], targets)
        const controller = usePopover()
        const calls = [], events = []
        const a = reactive({ title: '甲', actions: [{ key: 'pending', loading: true }] })
        const b = { title: '乙' }
        const source = ref(item => { calls.push(item); return item.actions ?? [] })
        const contentWidth = ref()
        const record = name => (item, option) => events.push([name, item.title, option?.key].filter(v => v != null))
        const container = renderTree(() => h(context, {
            controller, menuOptions: source.value, contentWidth: contentWidth.value,
            onOpen: record('open'), onClose: record('close'), onPreviewClick: record('preview'),
            onSelect: record('select'), onExpand: record('expand')
        }, { preview: ({ value }) => h('card', value.title) }))
        const request = value => ({
            value, scale: 0.965, rect: rect(80, 120), readRect: async () => rect(80, 120), setHidden: noop
        })
        // 安卓归位与移除副本分帧完成。
        async function settle() {
            await flush()
            for (let frame = 0; frame < 26; frame++) t.mock.timers.tick(16)
            await flush()
        }
        assert.equal(calls.length, 0)
        assert.equal(controller.isEmpty(b), true)
        assert.deepEqual(calls, [b])
        assert.equal(controller.open(request(b)), false)
        if (platform === 'APP-ANDROID') {
            const previous = request(a)
            assert.equal(controller.prepare(previous), true)
            await flush()
            controller.cancel(previous)
            await settle()
        }
        assert.equal(menus.length, 0)
        assert.deepEqual(events, [])
        const current = request(a)
        current.rect = rect(600, 120)
        current.readRect = async () => current.rect
        controller.prepare?.(current)
        assert.equal(controller.open(current), true)
        await settle()
        assert.equal(roots.length, 1)
        assert.equal(roots[0].contentBounds.value.width, '250px')
        const card = roots[0].ctx.placement.value.preview
        assert.equal(card.width, current.rect.width * 1.14)
        assert.equal(card.height, current.rect.height * 1.14)
        assert.deepEqual(events, [['open', '甲']])
        assertLoadingRow(menus[0])
        assert.equal(listHeight(0), 52)
        // 屏底卡片需要为即将出现的分支让位，外框与卡片应同一拍移动。
        const root = roots[0]
        const original = root.body.value.getBoundingClientRectAsync
        root.body.value.getBoundingClientRectAsync = async () => rect(148, listHeight(0))
        current.rect = rect(576, 120)
        controller.refresh()
        await flush()
        const before = root.ctx.placement.value
        assert.deepEqual(before.source, current.rect)
        assert.equal(before.height, 52)
        assert.equal(a.actions[0].label, undefined)
        a.actions = [
            { key: 'star', label: '收藏', checked: false, closeOnSelect: false },
            { key: 'cloud', label: '共享', children: [{ key: 'pending', loading: true }] }
        ]
        await flush()
        assert.equal(listHeight(0), 52)
        t.mock.timers.tick(64)
        await flush()
        assert.ok(listHeight(0) > 52 && listHeight(0) < 104)
        const midway = root.ctx.placement.value
        assert.equal(midway.height, listHeight(0))
        assert.ok(midway.preview.top < before.preview.top)
        await settle()
        assert.equal(listHeight(0), 104)
        assert.equal(root.ctx.placement.value.height, 104)
        assert.ok(root.ctx.placement.value.preview.top < midway.preview.top)
        root.body.value.getBoundingClientRectAsync = original
        // 占位行换成真实菜单后保持宽度，窄窗口仍由弹层收紧。
        assert.equal(roots[0].contentBounds.value.width, '250px')
        roots[0].ctx.widthLimit.value = 224
        assert.equal(roots[0].contentBounds.value.width, '224px')
        roots[0].ctx.widthLimit.value = 374
        assert.equal(roots[0].contentBounds.value.width, '250px')
        await choose(0, 0)
        a.actions[0].checked = true
        await flush()
        assert.equal(menus[0].model.value.cells[0].option.checked, true)
        await choose(0, 1)
        assertLoadingRow(menus[1])
        assert.equal(menus[1].model.value.height, 52)
        a.actions[1].children[0].label = '同步中'
        await flush()
        assertLoadingRow(menus[1], '同步中')
        assert.equal(menus[1].model.value.height, 52)
        a.actions[1].children = [{ key: 0, label: '共享片单' }]
        await flush()
        assert.equal(listHeight(1), 52)
        await choose(1, 0, 16)
        assert.deepEqual(events, [['open', '甲'], ['select', '甲', 'star'], ['expand', '甲', 'cloud'], ['select', '甲', 0]])
        await settle()
        assert.deepEqual(events.at(-1), ['close', '甲'])
        assert.equal(menus.length, 0)
        source.value = [{ key: 'watch', label: '看过' }]
        contentWidth.value = 196
        await flush()
        assert.equal(controller.open(request(b)), true)
        controller.cancel(current)
        await settle()
        assert.equal(roots[0].contentBounds.value.width, '196px')
        const [preview] = elements(container, node => node.className?.split(' ').includes('mio-popover-preview'))
        assert.equal(elements(preview, node => node.tag === 'card')[0].text, '乙')
        // 拖动副本后的合成点击不能触发详情，下一次真实轻点只提交一次。
        const origin = { identifier: 1, clientX: 70, clientY: 96 }
        roots[0].drag.onTouchStart({ touches: [origin], changedTouches: [origin] })
        roots[0].drag.onTouchEnd({ touches: [], changedTouches: [{ ...origin, clientX: 120 }] })
        preview.click({ stopPropagation: noop })
        assert.equal(roots[0].interactive.value, true)
        assert.deepEqual(events.slice(5), [['open', '乙']])
        preview.click({ stopPropagation: noop })
        assert.equal(roots[0].phase.value, 'leaving')
        controller.close()
        await settle()
        assert.deepEqual(events.slice(5), [['open', '乙'], ['preview', '乙'], ['close', '乙']])
    })

    test(platform + ' 按钮菜单只在点击后挂载，连续选择、异步展开与最终选择各上报一次', async t => {
        const props = ref({
            icon: 'settings', ariaLabel: '更多操作', block: true, round: true, type: 'secondary',
            rootClass: 'outline', rootStyle: { paddingTop: '16px' }, glass: { enabled: true, interactive: true },
            menuOptions: [
                { key: 'favorite', label: '收藏', closeOnSelect: false },
                { key: 'shared', label: '共享片单', children: [{ key: 'loading', loading: true }] }
            ]
        })
        const { root, menus, trigger, events, expanded, choose } = await fixture(t, targets, [], props)
        const button = trigger.bindings
        assert.equal(button.icon, 'settings')
        assert.equal(button['aria-label'], '更多操作')
        assert.equal(button['root-class'], 'outline')
        assert.deepEqual(button['root-style'], props.value.rootStyle)
        assert.equal(button.glass, props.value.glass)
        assert.equal(root.props.glass, props.value.glass)
        assert.equal(root.props.rootStyle, undefined)
        assert.equal(root.props.anchorBlock, true)
        assert.equal(root.contentBounds.value.width, '216px')
        await choose(0, 0)
        assert.equal(root.interactive.value, true)
        await choose(0, 1)
        assert.deepEqual(expanded, [props.value.menuOptions[1]])
        assertLoadingRow(menus[1])
        const leaf = { key: 0, label: '好友推荐', icon: 'star' }
        props.value.menuOptions[1].children = [leaf]
        await flush()
        await choose(1, 0)
        assert.deepEqual(events, [props.value.menuOptions[0], leaf])
        assert.equal(expanded.length, 1)
        assert.equal(menus.length, 0)
        assert.equal(root.phase.value, 'hidden')
    })

    test(platform + ' 父菜单随子层渐暗，打开途中返回从当前亮度淡出且不穿透', async t => {
        const { root, panels, events, choose, tapParent, tints } = await fixture(t, targets)
        await choose(0, 1, 48)
        const [entering] = tints()
        assert.ok(entering > 0 && entering < maxTint)
        assert.equal(entering, panels[0].motionStyle.value.opacity * maxTint)
        tapParent()
        await flush()
        assert.deepEqual(tints(), [entering])
        t.mock.timers.tick(48)
        await flush()
        assert.ok(tints()[0] > 0 && tints()[0] < entering)
        assert.equal(root.interactive.value, false)
        tapParent()
        await flush()
        t.mock.timers.tick(96)
        await flush()
        assert.deepEqual(tints(), [])
        assert.equal(root.interactive.value, true)
        assert.deepEqual(events, [])
    })

    test(platform + ' 三级点返回行或二级露出区域时，二级始终可见且能再次展开', async t => {
        const { root, menus, panels, events, choose, back, tapParent, tints } = await fixture(t, targets)
        await choose(0, 1)
        const parent = panels[0]
        const parentId = root.ids.value[0]
        // 对齐子面板同步监听的时机，捕获同一轮渲染内一闪而过的退场信号。
        const changes = []
        t.after(watch(() => root.submenus.isLeaving(parentId), flag => changes.push(flag), { flush: 'sync' }))
        for (const exit of [back, () => tapParent(1)]) {
            await choose(1, 1)
            const childId = root.ids.value[1]
            assert.equal(panels.length, 2)
            assert.deepEqual(tints(), [maxTint, maxTint])
            exit()
            await flush()
            assert.equal(root.submenus.isLeaving(childId), true)
            t.mock.timers.tick(48)
            await flush()
            assert.equal(tints()[0], maxTint)
            assert.ok(tints()[1] > 0 && tints()[1] < maxTint)
            t.mock.timers.tick(80)
            await flush()
            assert.deepEqual(tints(), [maxTint])
            t.mock.timers.tick(128)
            await flush()
            assert.deepEqual(changes, [])
            assert.deepEqual(root.ids.value, [parentId])
            assert.equal(panels[0], parent)
            assert.deepEqual(parent.motionStyle.value, { opacity: 1, transform: 'scale(1)' })
            assert.equal(menus[1].interactive.value, true)
            assert.equal(root.interactive.value, false)
        }
        await choose(1, 0)
        assert.deepEqual(events, ['toggle'])
        back()
        assert.deepEqual(changes, [true])
        await flush()
        t.mock.timers.tick(128)
        await flush()
        assert.equal(root.interactive.value, true)
        assert.equal(panels.length, 0)
    })

    test(platform + ' 三级选项只上报一次，连续勾选不关闭，子层锁定父层且与根菜单等宽对齐', async t => {
        const { root, menus, panels, events, expanded, choose } = await fixture(t, targets)
        const parent = root.ctx.placement.value
        await choose(0, 1)
        assert.equal(panels.length, 1)
        assert.equal(menus.length, 2)
        assert.deepEqual(events, [])
        assert.equal(menus[0].interactive.value, false)
        assert.equal(panels[0].plan.value.width, parent.width)
        assert.equal(panels[0].plan.value.left, parent.left)
        assert.equal(panels[0].plan.value.top, 200)
        await choose(0, 2)
        assert.deepEqual(events, [])
        await choose(1, 0)
        assert.deepEqual(events, ['toggle'])
        assert.equal(menus[1].model.value.cells[0].option.checked, true)
        menus[1].list.value.getBoundingClientRectAsync = async () => rect(252, 104)
        await choose(1, 1)
        assert.equal(panels.length, 2)
        assert.equal(menus[1].interactive.value, false)
        assert.equal(menus[2].interactive.value, true)
        assert.equal(panels[1].plan.value.width, parent.width)
        assert.equal(panels[1].plan.value.left, parent.left)
        assert.equal(menus[2].scrollable.value, true)
        assert.equal(panels[1].pinned.value, true)
        assert.equal(root.ctx.placement.value, parent)
        await choose(2, 23)
        assert.deepEqual(events, ['toggle', 23])
        assert.deepEqual(expanded, [2, 'nested'])
        assert.equal(root.phase.value, 'hidden')
        assert.equal(panels.length, 0)
    })
}

test('按钮菜单禁用、加载或只剩空组时收起，恢复可用后仍由原按钮打开', async t => {
    const props = ref({ text: '片单', menuOptions: [{ key: 'pending', loading: true }] })
    const { root, trigger, menus, events } = await fixture(t, undefined, [], props)
    assertLoadingRow(menus[0])
    for (const unavailable of [
        { disabled: true }, { loading: true }, { menuOptions: [] },
        { menuOptions: [{ options: [] }, { direction: 'horizontal', options: [] }] }
    ]) {
        props.value = { ...props.value, ...unavailable }
        await flush()
        // 加载由 Button 自身锁定，保留加载样式。禁用和空菜单才使用禁用样式。
        assert.equal(trigger.bindings.loading, unavailable.loading === true)
        assert.equal(trigger.bindings.disabled, unavailable.loading !== true)
        assert.equal(root.phase.value, 'leaving')
        menus[0].onClick(0)
        t.mock.timers.tick(128)
        await flush()
        trigger.click()
        assert.equal(root.phase.value, 'hidden')
        props.value = { text: '片单', menuOptions: [{ key: 'watch', label: '本周追番' }] }
        await flush()
        assert.equal(trigger.bindings.disabled, false)
        assert.equal(trigger.bindings.loading, false)
        trigger.click()
        await flush()
        t.mock.timers.tick(416)
        await flush()
        assert.equal(root.interactive.value, true)
    }
    assert.deepEqual(events, [])
})

test('按钮菜单清空后保留退场中的行，迟到的选项不闪现，反向打开使用最新数据', async t => {
    const props = ref({ text: '片单', menuOptions: [{ key: 'old', label: '原片单' }, { key: 'b', label: '收藏' }] })
    const { root, trigger, menus, listHeight, events } = await fixture(t, undefined, [], props)
    const point = { identifier: 1, clientX: 24, clientY: 169 }
    for (const change of ['空组', '原地清空', '换源并禁用']) {
        const old = menus[0].model.value
        menus[0].onTouchStart({ touches: [point], changedTouches: [point] }, 0)
        assert.equal(menus[0].activeIndex.value, 0)
        if (change === '空组') props.value.menuOptions = [{ options: [] }]
        else if (change === '原地清空') props.value.menuOptions.splice(0)
        else {
            // 手势会先同步读到新的布局，但这一帧尚未上屏。
            props.value.menuOptions.splice(0, 1, { key: 'temp', label: '过期片单' })
            props.value.disabled = true
        }
        await flush()
        assert.equal(root.phase.value, 'leaving')
        assert.equal(trigger.bindings.disabled, true)
        assert.equal(menus[0].interactive.value, false)
        assert.equal(menus[0].activeIndex.value, -1)
        menus[0].onTouchEnd({ touches: [], changedTouches: [point] })
        assert.equal(listHeight(0), old.height)
        t.mock.timers.tick(32)
        const item = { key: 'new', label: '重新载入 · ' + change }
        props.value.disabled = false
        props.value.menuOptions = [item]
        await flush()
        assert.equal(menus[0].model.value, old)
        menus[0].onClick(0)
        assert.deepEqual(events, [])
        trigger.click()
        await flush()
        t.mock.timers.tick(416)
        await flush()
        assert.equal(menus[0].interactive.value, true)
        assert.equal(menus[0].model.value.cells[0].option.label, item.label)
    }
    // 新一轮按下可以正常选择，随后平台补发的点击不能再提交一次。
    menus[0].onTouchStart({ touches: [point], changedTouches: [point] }, 0)
    menus[0].onTouchEnd({ touches: [], changedTouches: [point] })
    menus[0].onClick(0)
    assert.deepEqual(events, [props.value.menuOptions[0]])
})

test('按钮菜单停用时保留已打开的子层，退场中到达的异步结果不替换占位', async t => {
    const branch = { key: 1, label: '片单', children: [{ key: 'pending', loading: true }] }
    const props = ref({ text: '更多', menuOptions: [branch] })
    const { root, menus, panels, choose, events } = await fixture(t, undefined, [], props)
    await choose(0, 0)
    assertLoadingRow(menus[1])
    props.value.loading = true
    await flush()
    assert.equal(root.phase.value, 'leaving')
    props.value.menuOptions[0].children = [{ key: 'late', label: '迟到' }]
    await flush()
    assertLoadingRow(menus[1])
    assert.equal(menus[1].interactive.value, false)
    t.mock.timers.tick(320)
    await flush()
    assert.equal(root.phase.value, 'hidden')
    assert.deepEqual([menus.length, panels.length], [0, 0])
    assert.deepEqual(events, [])
})

test('混排的加载行在按钮上方展开，外框保持贴边，旧量测和退场后的帧不覆盖新面板', async t => {
    const props = ref({ text: '片单', menuOptions: [{ key: 'local', label: '本地' }, { key: 'pending', loading: true }] })
    const { root, menus, trigger, listHeight } = await fixture(t, undefined, [], props)
    assertLoadingRow(menus[0])
    root.anchor.value.getBoundingClientRectAsync = async () => rect(660, 52)
    root.body.value.getBoundingClientRectAsync = async () => rect(148, listHeight(0))
    root.refresh()
    await flush()
    const before = root.ctx.placement.value
    assert.equal(before.height, 104)
    const previous = Promise.withResolvers()
    const read = root.body.value.getBoundingClientRectAsync
    root.body.value.getBoundingClientRectAsync = () => previous.promise
    root.refresh()
    props.value.menuOptions.splice(1, 1, ...Array.from({ length: 6 }, (_, key) => ({ key, label: '片单' + key })))
    await flush()
    t.mock.timers.tick(64)
    await flush()
    const plan = root.ctx.placement.value
    assert.ok(plan.height > 104 && plan.height < 364)
    assert.equal(plan.height, listHeight(0))
    assert.equal(plan.top + plan.height, before.top + before.height)
    previous.resolve(rect(148, 104))
    await flush()
    assert.equal(root.ctx.placement.value, plan)
    root.body.value.getBoundingClientRectAsync = read
    root.close()
    t.mock.timers.tick(144)
    await flush()
    assert.equal(menus.length, 0)
    props.value.menuOptions = [{ key: 'new', label: '新片单' }]
    trigger.click()
    await flush()
    t.mock.timers.tick(416)
    await flush()
    assert.equal(listHeight(0), 52)
    assert.equal(root.phase.value, 'open')
})

test('根面板上方空间有限，扣除常驻行和容器留白后再揭示长列表', async t => {
    const local = { key: 'local', label: '本地' }
    const props = ref({ text: '片单', menuOptions: [local, { key: 'pending', loading: true }] })
    const { root, menus, listHeight } = await fixture(t, undefined, [], props)
    root.anchor.value.getBoundingClientRectAsync = async () => rect(660, 52)
    root.body.value.getBoundingClientRectAsync = async () => rect(148, listHeight(0) + 16)
    // 按钮上方扣除锚点间距、窗口边距和顶部阴影。
    const limit = 660 - 8 - 8 - 16
    root.refresh()
    await flush()
    const before = root.ctx.placement.value
    const [box] = collapseBoxes(menus[0])
    props.value.menuOptions = [local, ...Array.from({ length: 60 }, (_, key) => ({ key, label: '片单' + key }))]
    await flush()
    t.mock.timers.tick(160)
    await flush()
    const during = root.ctx.placement.value
    assert.ok(during.height > before.height && during.height < limit)
    assert.equal(during.height, listHeight(0) + 16)
    assert.equal(during.top + during.height, before.top + before.height)
    assert.equal(during.scrollable, false)
    assert.ok(parseFloat(revealOf(box).height) < limit - 16 - 52)
    t.mock.timers.tick(240)
    await flush()
    assert.equal(root.ctx.placement.value.height, limit)
    assert.equal(listHeight(0), 61 * 52)
    assert.equal(menus[0].scrollable.value, true)
    assert.equal(menus[0].revealing.value, false)
})

test('根面板在另一段异步返回时续接当前高度，重新加载不会残留旧帧', async t => {
    const a = { key: 'a', loading: true }
    const b = { key: 'b', loading: true }
    const fixed = { key: 'local', label: '本地' }
    const props = ref({ text: '片单', menuOptions: [a, fixed, b] })
    const { root, menus, listHeight } = await fixture(t, undefined, [], props)
    root.anchor.value.getBoundingClientRectAsync = async () => rect(660, 52)
    root.body.value.getBoundingClientRectAsync = async () => rect(148, listHeight(0))
    root.refresh()
    await flush()
    const before = root.ctx.placement.value
    const first = [1, 2, 3].map(key => ({ key, label: '片单' + key }))
    const second = [4, 5].map(key => ({ key, label: '共享' + key }))
    props.value.menuOptions = [a, fixed, ...second]
    await flush()
    t.mock.timers.tick(64)
    await flush()
    const partial = listHeight(0)
    assert.ok(partial > 156 && partial < 208)
    props.value.menuOptions = [...first, fixed, ...second]
    await flush()
    assert.equal(listHeight(0), partial)
    t.mock.timers.tick(64)
    await flush()
    const plan = root.ctx.placement.value
    assert.ok(plan.height > partial && plan.height < 312)
    assert.equal(plan.height, listHeight(0))
    assert.equal(plan.top + plan.height, before.top + before.height)
    props.value.menuOptions = [a, fixed, b]
    await flush()
    t.mock.timers.tick(416)
    await flush()
    assert.equal(menus[0].tapOnly.value, false)
    assert.equal(listHeight(0), 156)
    assert.equal(root.ctx.placement.value.height, 156)
    props.value.menuOptions = [...first, fixed, ...second]
    await flush()
    assert.equal(listHeight(0), 156)
    t.mock.timers.tick(416)
    await flush()
    assert.equal(listHeight(0), 312)
    assert.equal(root.ctx.placement.value.height, 312)
})

test('共享片单按可见高度揭示，12 行和 60 行在相同窗口里同步到达底边', async t => {
    const { root, menus, panels, prefix, choose, listHeight, events } = await fixture(t, undefined, [], null,
        { reveal: { duration: 320 } })
    const loading = [{ key: 'pending', loading: true }]
    prefix.value = [{ key: 'shared', label: '共享片单', children: loading }]
    // 复现 390 × 640 的示例，面板顶部在 341.5px，扣除底部留白和返回行后可显示 238.5px。
    root.ctx.layer.value.getBoundingClientRectAsync = async () => ({ left: 0, top: 0, width: 390, height: 640 })
    root.anchor.value.getBoundingClientRectAsync = async () => rect(281.5, 52)
    root.refresh()
    await flush()
    await choose(0, 1)
    const child = menus[1]
    const limit = 640 - 8 - 341.5 - 52
    for (const count of [3, 12, 60]) {
        prefix.value[0].children = loading
        await flush()
        const [box] = collapseBoxes(child)
        prefix.value[0].children = Array.from({ length: count }, (_, key) => ({ key, label: '片单' + key }))
        await flush()
        const visible = Math.min(count * 52, limit)
        assert.equal(listHeight(1), 52)
        for (const step of [1, 2, 3]) {
            t.mock.timers.tick(80)
            await flush()
            const progress = spring.at(step / 4)
            const current = 52 + (visible - 52) * progress
            assertPx(listHeight(1), current)
            assertPx(panels[0].plan.value.height, 52 + current)
            assertPx(revealOf(box).height, visible * progress)
            assert.equal(child.scrollable.value, false)
            assert.equal(child.tapOnly.value, true)
        }
        t.mock.timers.tick(80)
        await flush()
        assert.equal(panels[0].plan.value.height, 52 + visible)
        assert.equal(listHeight(1), count * 52)
        assert.equal(child.scrollable.value, count * 52 > limit)
        assert.equal(child.revealing.value, false)
        assert.ok(collapseBoxes(child)[0] === box)
    }
    await choose(1, 59)
    assert.deepEqual(events, [59])
})

test('长片单在直出、途中关闭动效和中途重载后都恢复完整滚动范围', async t => {
    const settings = reactive({ reveal: { duration: 0 } })
    const { menus, panels, prefix, choose, listHeight } = await fixture(t, undefined, [], null, settings)
    const panelHeight = 760 - 8 - 148
    const pending = [{ key: 'loading', loading: true }]
    const ready = Array.from({ length: 24 }, (_, key) => ({ key, label: '片单' + key }))
    prefix.value = [{ key: 'shared', label: '共享', children: pending }]
    await flush()
    await choose(0, 1)
    for (const mode of ['instant', 'essential', 'reload']) {
        settings.reveal.duration = mode === 'instant' ? 0 : 320
        settings.motion = 'full'
        prefix.value[0].children = pending
        await flush()
        prefix.value[0].children = ready
        await flush()
        if (mode !== 'instant') {
            t.mock.timers.tick(80)
            await flush()
            assertPx(listHeight(1), 52 + (panelHeight - 52 - 52) * spring.at(0.25))
            if (mode === 'essential') settings.motion = 'essential'
            else {
                prefix.value[0].children = pending
                await flush()
                assert.equal(listHeight(1), 52)
                assert.equal(menus[1].revealing.value, false)
                prefix.value[0].children = ready
                await flush()
                t.mock.timers.tick(320)
            }
            await flush()
        }
        assert.equal(listHeight(1), ready.length * 52)
        assert.equal(panels[0].plan.value.height, panelHeight)
        assert.equal(menus[1].scrollable.value, true)
        assert.equal(menus[1].revealing.value, false)
    }
})

test('子菜单仅向下展开时，可以跨过多个动画帧轻点已经露出的首行', async t => {
    const { menus, panels, prefix, events, choose } = await fixture(t, undefined, [], null,
        { reveal: { duration: 320 } })
    prefix.value = [{ key: 'cloud', label: '共享', children: [{ key: 'pending', loading: true }] }]
    await flush()
    await choose(0, 1)
    const child = menus[1]
    prefix.value[0].children = [1, 2, 3].map(key => ({ key, label: '片单' + key, closeOnSelect: false }))
    await flush()
    t.mock.timers.tick(144)
    await flush()
    const { top, height } = panels[0].plan.value
    const point = { identifier: 0, clientX: 80, clientY: top + 52 + 26 }
    child.onTouchStart({ touches: [point], changedTouches: [point] }, 0)
    t.mock.timers.tick(64)
    await flush()
    assert.equal(panels[0].plan.value.top, top)
    assert.ok(panels[0].plan.value.height > height)
    child.onTouchEnd({ touches: [], changedTouches: [point] })
    child.onClick(0)
    assert.deepEqual(events, [1])
    // 按住首行跨过揭示末帧。下一次按下才恢复短菜单滑选。
    child.onTouchStart({ touches: [point], changedTouches: [point] }, 0)
    t.mock.timers.tick(128)
    await flush()
    assert.equal(child.tapOnly.value, false)
    child.onTouchEnd({ touches: [], changedTouches: [point] })
    child.onClick(0)
    assert.deepEqual(events, [1, 1])
})

test('二级加载行替换默认文案，长列表到达后面板跟随展开并启用滚动', async t => {
    const { root, menus, panels, prefix, events, expanded, choose, listHeight } = await fixture(t)
    let lookups = 0
    prefix.value = [
        { get key() { lookups++; return 'local' }, label: '本地片单' },
        { key: 'cloud', label: '云端片单', children: [{ key: 'pending', loading: true }] }
    ]
    await flush()
    await choose(0, 2)
    const id = root.ids.value[0]
    const child = menus[1]
    assertLoadingRow(child)
    assert.equal(child.model.value.height, 52)
    assert.equal(panels[0].plan.value.height, 104)
    assert.equal(child.scrollable.value, false)
    child.onClick(0)
    prefix.value[1].children[0].label = '正在同步'
    await flush()
    assertLoadingRow(child, '正在同步')
    prefix.value[1].children = Array.from({ length: 24 }, (_, key) => ({ key, label: '片单' + key }))
    await flush()
    assert.deepEqual(root.ids.value, [id])
    assert.equal(menus[1], child)
    assert.equal(elements(child.list.value, node => node.tag === 'mio-loading').length, 0)
    assert.equal(panels[0].plan.value.height, 104)
    lookups = 0
    t.mock.timers.tick(16)
    await flush()
    const expanding = panels[0].plan.value.height
    assert.ok(expanding > 104)
    assert.equal(expanding, 52 + listHeight(1))
    t.mock.timers.tick(416)
    await flush()
    assert.equal(listHeight(1), 24 * 52)
    assert.equal(lookups, 0, '只有子面板高度变化时不重扫父菜单入口')
    assert.ok(panels[0].plan.value.height > expanding)
    assert.equal(child.scrollable.value, true)
    assert.deepEqual(expanded, ['cloud'])
    assert.deepEqual(events, [])
    await choose(1, 23)
    assert.deepEqual(events, [23])
})

test('二级加载完成展开途中返回，剩余动画帧不会恢复子层或提交选项', async t => {
    const { root, panels, prefix, events, expanded, choose, back } = await fixture(t)
    prefix.value = [{ key: 'cloud', label: '云端片单', children: [{ key: 'pending', loading: true }] }]
    await flush()
    await choose(0, 1)
    prefix.value[0].children = Array.from({ length: 4 }, (_, key) => ({ key, label: '片单' + key }))
    await flush()
    t.mock.timers.tick(32)
    await flush()
    assert.ok(panels[0].plan.value.height > 104 && panels[0].plan.value.height < 260)
    back()
    await flush()
    t.mock.timers.tick(128)
    await flush()
    assert.equal(panels.length, 0)
    t.mock.timers.tick(416)
    await flush()
    assert.deepEqual(root.ids.value, [])
    assert.equal(root.interactive.value, true)
    assert.deepEqual(expanded, ['cloud'])
    assert.deepEqual(events, [])
})

test('二级等待时可以返回，迟到的片单不重新展开或提交', async t => {
    const { root, prefix, events, expanded, choose, back } = await fixture(t)
    prefix.value = [{ key: 'cloud', label: '云端片单', children: [{ key: 'pending', loading: true }] }]
    await flush()
    await choose(0, 1)
    back()
    await flush()
    t.mock.timers.tick(144)
    await flush()
    prefix.value[0].children = [{ key: 'week', label: '本周追番' }]
    await flush()
    assert.deepEqual(root.ids.value, [])
    assert.equal(root.interactive.value, true)
    assert.deepEqual(expanded, ['cloud'])
    assert.deepEqual(events, [])
})

test('微信开关子层不重测根面板，根菜单异步插行仍会重测', async t => {
    const { root, choose, back, prefix } = await fixture(t, new Set(['MP-WEIXIN']))
    let reads = 0
    root.body.value.getBoundingClientRectAsync = async () => {
        reads++
        return rect(148, 156 + 52 * prefix.value.length)
    }
    await choose(0, 1)
    await choose(1, 1)
    for (let i = 0; i < 2; i++) {
        back()
        await flush()
        t.mock.timers.tick(128)
        await flush()
    }
    assert.equal(reads, 0)
    prefix.value = [{ key: 'new', label: '新片单' }]
    await flush()
    assert.ok(reads > 0)
    assert.equal(root.ctx.placement.value.height, 208)
})

test('根菜单跨过横排换行临界宽度，子面板高度和实际行数同步更新', async t => {
    const { root, menus, panels, choose } = await fixture(t, undefined, [
        { key: 'reminder', label: '提醒', icon: 'bell' },
        { key: 'hidden', label: '隐藏', icon: 'eye-off' }
    ])
    await choose(0, 1)
    for (const [width, columns] of [[192, [3]], [180, [2, 1]], [192, [3]]]) {
        root.body.value.getBoundingClientRectAsync = async () => ({ ...rect(148), width })
        root.refresh()
        await flush()
        const plan = panels[0].plan.value
        const model = menus[1].model.value
        assert.equal(plan.width, width)
        assert.equal(plan.left, root.ctx.placement.value.left)
        assert.deepEqual(model.rows.filter(row => row.horizontal).map(row => row.cells.length), columns)
        assert.equal(plan.height, 52 + model.height)
    }
})

test('返回一级保留父列表和定位，替换失效入口时自动回到有效层级', async t => {
    const { root, menus, panels, disabled, events, choose, back } = await fixture(t)
    await choose(0, 1)
    const list = menus[1].list.value
    await choose(1, 1)
    back()
    await flush()
    t.mock.timers.tick(144)
    await flush()
    assert.equal(panels.length, 1)
    assert.equal(menus[1].list.value, list)
    assert.equal(menus[1].interactive.value, true)
    await choose(1, 1)
    disabled.value = true
    await flush()
    assert.equal(panels.length, 0)
    assert.equal(root.interactive.value, true)
    assert.deepEqual(events, [])
})

test('父面板在量测中移位，按新坐标复测列表并保留实际偏移', async t => {
    const { root, menus, panels } = await fixture(t)
    const first = Promise.withResolvers()
    let reads = 0
    menus[0].list.value.getBoundingClientRectAsync = async () => ++reads === 1
        ? first.promise : rect(root.ctx.placement.value.top + 6)
    menus[0].onClick(1)
    root.anchor.value.getBoundingClientRectAsync = async () => rect(188, 52)
    root.refresh()
    await flush()
    first.resolve(rect(148))
    await flush()
    assert.equal(panels.length, 1)
    assert.equal(panels[0].plan.value.top, root.ctx.placement.value.top + 6 + 52)
})

test('父层移位后的复测共用首次超时，迟到的第二次量测不会再展开', async t => {
    const { root, menus, panels } = await fixture(t)
    const first = Promise.withResolvers()
    const second = Promise.withResolvers()
    let reads = 0
    menus[0].list.value.getBoundingClientRectAsync = () => ++reads === 1 ? first.promise : second.promise
    menus[0].onClick(1)
    t.mock.timers.tick(120)
    root.anchor.value.getBoundingClientRectAsync = async () => rect(188, 52)
    root.refresh()
    await flush()
    first.resolve(rect(148))
    await flush()
    assert.equal(reads, 2)
    assert.equal(panels.length, 0)
    t.mock.timers.tick(40)
    await flush()
    assert.equal(panels.length, 1)
    second.resolve(rect(300))
    await flush()
    assert.equal(panels.length, 1)
    assert.equal(panels[0].plan.value.top, root.ctx.placement.value.top + 52)
})

test('二级按住期间父菜单插入一行，松手与补发点击均不按旧坐标提交', async t => {
    const { menus, panels, prefix, events, choose } = await fixture(t)
    await choose(0, 1)
    const child = menus[1]
    child.list.value.getBoundingClientRectAsync = async () => rect(panels[0].plan.value.top + 52, 116)
    const point = (clientY, end = false) => {
        const touch = { identifier: 1, clientX: 80, clientY }
        return { touches: end ? [] : [touch], changedTouches: [touch] }
    }
    child.onTouchStart(point(275), 0)
    await flush()
    assert.equal(child.activeIndex.value, 0)
    prefix.value = [{ key: 'added', label: '新增项' }]
    await flush()
    assert.equal(panels[0].plan.value.top, 252)
    // 新的收藏行位于 304–368，旧坐标下同一触点会打开「选集」。
    child.onTouchMove(point(333))
    child.onTouchEnd(point(333, true))
    child.onClick(0)
    await flush()
    assert.equal(panels.length, 1)
    assert.deepEqual(events, [])
})

test('菜单关闭后不消费迟到的展开量测，超时回退后不重复入栈', async t => {
    const { root, menus, panels, expanded } = await fixture(t)
    const pending = Promise.withResolvers()
    menus[0].list.value.getBoundingClientRectAsync = () => pending.promise
    menus[0].onClick(1)
    assert.deepEqual(expanded, [])
    t.mock.timers.tick(170)
    await flush()
    assert.equal(panels.length, 1)
    assert.deepEqual(expanded, [2])
    pending.resolve(rect(260))
    await flush()
    assert.equal(panels.length, 1)
    root.dismiss()
    await flush()
    root.open()
    await flush()
    t.mock.timers.tick(416)
    const stale = Promise.withResolvers()
    menus[0].list.value.getBoundingClientRectAsync = () => stale.promise
    menus[0].onClick(1)
    root.close()
    stale.resolve(rect(300))
    await flush()
    assert.equal(panels.length, 0)
    assert.deepEqual(expanded, [2])
})

test('父层剩余区域仅返回一级，触发按钮的短菜单选中后默认关闭', async t => {
    const { root, menus, panels, events, choose, tapParent } = await fixture(t)
    await choose(0, 1)
    await choose(1, 1)
    for (const count of [1, 0]) {
        tapParent()
        await flush()
        t.mock.timers.tick(128)
        await flush()
        assert.equal(panels.length, count)
        assert.equal(menus[count].interactive.value, true)
        assert.deepEqual(events, [])
    }
    await choose(0, 0)
    assert.deepEqual(events, [1])
    assert.equal(root.phase.value, 'hidden')
})

test('独立使用按键保留子菜单，禁用或删除父项时返回，进入和返回均不提交', async t => {
    const items = [{ key: 1, label: '分支', children: [{ key: 2, label: '子项' }] }]
    const { state, props, events } = await mount(t, 'menu', { options: items }, { onPageHide: noop, onPageShow: noop })
    state.onClick(0)
    assert.equal(state.parent.value.key, 1)
    state.back()
    assert.deepEqual(events, [['expand', items[0]]])
    state.onClick(0)
    props.options.unshift({ key: 0, label: '头插' })
    await flush()
    state.onClick(0)
    assert.deepEqual(events, [['expand', items[1]], ['expand', items[1]], ['select', items[1].children[0]]])
    props.options.splice(1, 1)
    await flush()
    assert.equal(state.parent.value, null)
    assert.equal(state.model.value.cells[0].option.key, 0)
})

test('自绘菜单打开后加载结束，当前层保留至退出，下一次打开可恢复原生', async t => {
    const props = ref({ useNative: true, text: '更多', menuOptions: [
        { key: 'cloud', label: '共享', children: [{ key: 'pending', loading: true, label: '加载中' }] }
    ] })
    const { wrapper, choose, menus, events } = await fixture(t, new Set(['APP', 'APP-IOS']), [], props)
    assert.equal(wrapper.nativeActive.value, false)
    await choose(0, 0)
    const item = { key: 'group', label: '社团放映' }
    props.value.menuOptions[0].children = [item]
    await flush()
    assert.equal(wrapper.nativeActive.value, false)
    assert.equal(menus.length, 2)
    await choose(1, 0, 32)
    assert.equal(wrapper.nativeActive.value, false)
    t.mock.timers.tick(512)
    await flush()
    assert.deepEqual(events, [item])
    assert.equal(menus.length, 0)
    assert.equal(wrapper.nativeActive.value, true)
})
