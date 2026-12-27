import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, createRenderer, h, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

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
        node.parent = parent
        const list = parent.nodes ??= []
        list.splice(anchor == null ? list.length : list.indexOf(anchor), 0, node)
    },
    remove(node) {
        const list = node.parent.nodes
        list.splice(list.indexOf(node), 1)
    },
    patchProp(node, key, _previous, value) {
        if (node.tag === 'mio-button') (node.bindings ??= {})[key] = value
        if (key === 'onClick') node.click = value
        if (key === 'class') node.className = value
        if (key === 'style') node.opacity = value?.opacity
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
async function component(path, components, instances, targets) {
    const file = mioSource(path + '.uvue', targets)
    const source = await loadComponent(file, {
        attachContextMenu: assert.fail, prepareContextMenu: assert.fail, updateContextMenu: assert.fail,
        endContextMenuPress: assert.fail, dismissContextMenu: assert.fail, detachContextMenu: assert.fail,
        onPageHide: noop, useBackManager: noop, useFormFactor: () => ({ events: ref(0) }),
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
    const rows = await component('components/mio-menu/parts/menu-rows', { 'mio-list-item': item }, [], targets)
    const options = [{ key: 'reset', icon: 'trash', label: '清空筛选', danger: true }]
    const container = {}
    const app = renderer.createApp({ render: () => h(rows, {
        rows: layoutMenu(options, 216).rows, activeIndex: -1, interactive: true, scrollable: false
    }) })
    app.mount(container)
    t.after(() => app.unmount())
    const [title] = elements(container, node => node.className === 'mio-menu-title')
    assert.equal(elements(title, node => node.className === 'mio-menu-danger-icon').length, 1)
    assert.deepEqual(elements(title, node => node.tag === 'text').map(node => node.text), ['清空筛选'])
    const source = preprocess(mioSource('components/mio-menu/parts/menu-rows.uvue', targets), targets)
    assert.match(source, /\.mio-menu-title\s*\{[^}]*flex-direction:\s*row\b/)
})

test('横排多选独立显示底色，滑过、禁用和取消不会改变其他项，纵排保留对勾', async t => {
    const { layoutMenu } = await import(mioSource('components/mio-menu/core/layout.ts'))
    const item = { setup: (_, { slots }) => () => h('item', slots.value()) }
    const rows = await component('components/mio-menu/parts/menu-rows', { 'mio-list-item': item }, [])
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
        activeIndex: activeIndex.value, interactive: true, scrollable: false
    }) })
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
async function menuTree(t, targets) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const before = [uni.getWindowInfo, globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame]
    uni.getWindowInfo = () => ({ screenHeight: 760, windowTop: 0 })
    globalThis.requestAnimationFrame = callback => setTimeout(callback, 16)
    globalThis.cancelAnimationFrame = clearTimeout

    let app
    t.after(() => {
        app?.unmount()
        ;[uni.getWindowInfo, globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = before
    })
    const roots = [], menus = [], panels = [], transitions = []
    const surface = { setup: (_, { slots }) => () => h('view', slots.default()) }
    const item = { emits: ['click'], setup: (_, { emit }) => () => h('item', { onClick: () => emit('click') }) }
    const rows = await component('components/mio-menu/parts/menu-rows', { 'mio-list-item': item }, [], targets)
    const header = await component('shared/mio/menu-return', { 'mio-list-item': item }, [], targets)
    const resize = await component('components/mio-resize-transition/mio-resize-transition', {}, transitions, targets)
    const menu = await component('components/mio-menu/mio-menu', {
        'menu-rows': rows, 'menu-return': header, 'mio-resize-transition': resize
    }, menus, targets)
    const dim = await component('components/mio-popover/parts/popover-dim', {}, [], targets)
    const child = await component('components/mio-popover/parts/popover-submenu', {
        'mio-menu': menu, 'popover-surface': surface, 'menu-return': header, 'popover-dim': dim
    }, panels, targets)
    const popover = await component('components/mio-popover/mio-popover', {
        'popover-submenu': child, 'popover-surface': surface, 'popover-dim': dim
    }, roots, targets)
    function renderTree(render) {
        const container = {}
        app = renderer.createApp({ render })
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
    // 比较真实过渡盒的逐帧高度，微信通过模板下发，App 和 Web 直接写入元素。
    function listHeight(depth) {
        const { carrierStyle, boxEl } = transitions[depth]
        return parseFloat(targets?.has('MP-WEIXIN') ? carrierStyle.value.height : boxEl.value.style.height)
    }
    return { roots, menus, panels, menu, popover, renderTree, choose, listHeight }
}

// 每次插槽渲染都创建新选项。同一个 key 的勾选、文案和可用性可以在展开期间改变。
async function fixture(t, targets, extraShortcuts = [], buttonProps = null) {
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

test('独立菜单加载行左侧转圈，右侧默认文案可以替换', async t => {
    const { menu, menus, renderTree } = await menuTree(t)
    const options = reactive([{ key: 'pending', loading: true }])
    renderTree(() => h(menu, { options }))
    assertLoadingRow(menus[0])
    options[0].label = '同步片单'
    await flush()
    assertLoadingRow(menus[0], '同步片单')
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
        assert.equal(controller.open(request(b)), false)
        assert.deepEqual(calls, [b])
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
        root.refresh()
        await flush()
        const before = root.ctx.placement.value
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
        const [preview] = elements(container, node => node.className === 'mio-popover-preview')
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

test('二级加载行替换默认文案，长列表到达后面板跟随展开并启用滚动', async t => {
    const { root, menus, panels, prefix, events, expanded, choose, listHeight } = await fixture(t)
    prefix.value = [{ key: 'cloud', label: '云端片单', children: [{ key: 'pending', loading: true }] }]
    await flush()
    await choose(0, 1)
    const id = root.ids.value[0]
    const child = menus[1]
    assertLoadingRow(child)
    assert.equal(child.model.value.height, 52)
    assert.equal(panels[0].plan.value.height, 104)
    assert.equal(child.scrollable.value, false)
    child.onClick(0)
    prefix.value[0].children[0].label = '正在同步'
    await flush()
    assertLoadingRow(child, '正在同步')
    prefix.value[0].children = Array.from({ length: 24 }, (_, key) => ({ key, label: '片单' + key }))
    await flush()
    assert.deepEqual(root.ids.value, [id])
    assert.equal(menus[1], child)
    assert.equal(elements(child.list.value, node => node.tag === 'mio-loading').length, 0)
    assert.equal(panels[0].plan.value.height, 104)
    t.mock.timers.tick(16)
    await flush()
    const expanding = panels[0].plan.value.height
    assert.ok(expanding > 104)
    assert.equal(expanding, 52 + listHeight(1))
    t.mock.timers.tick(416)
    await flush()
    assert.equal(listHeight(1), 24 * 52)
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
    const { state, props, events } = await mount(t, 'menu', { options: items }, { onPageHide: noop })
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
