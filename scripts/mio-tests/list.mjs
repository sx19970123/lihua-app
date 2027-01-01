import assert from 'node:assert/strict'
import { listView } from './list-view.mjs'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs, reactive, ref, watch } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const List = await loadComponent(mioSource('components/mio-list/mio-list.uvue'), {})
const VirtualCell = await view('mio-list/parts/virtual-cell')
const Item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue'), {})

// 最后一次位移可能只出现在松手事件中。
function touch(y, ended = false) {
    const point = { identifier: -1, clientX: 20, clientY: y }
    return { touches: ended ? [] : [point], changedTouches: [point] }
}

test('列表行轻触只提交一次，滑动、折返、缺少 move 和系统取消后的合成点击均无效', async t => {
    const { state: row, events } = await mount(t, 'list-item')
    row.start(touch(0))
    row.end(touch(5, true))
    row.onClick()
    for (const cancel of [
        () => row.end(touch(6, true)),
        () => { row.move(touch(10)); row.end(touch(0, true)) },
        () => row.cancelTouch(touch(0, true)),
        () => row.start({ ...touch(0), touches: [...touch(0).touches, { identifier: 2 }] })
    ]) {
        row.start(touch(0))
        cancel()
        row.onClick()
    }
    assert.deepEqual(events, [['click']])
    row.start(touch(2))
    row.end(touch(2, true))
    row.onClick()
    assert.equal(events.length, 2)
})

test('禁用、触摸中途禁用和回收均结束行反馈，关闭 hover 仍可正常点击', async t => {
    let recycle, reuse
    const { state, events, props } = await mount(t, 'list-item', { disabled: true }, {
        onRecycle: fn => { recycle = fn }, onReuse: fn => { reuse = fn }
    })
    assert.equal(state.hoverClass.value, 'none')
    state.onClick()
    props.disabled = false
    await nextTick()
    state.start(touch(0))
    props.disabled = true
    await nextTick()
    props.disabled = false
    await nextTick()
    state.end(touch(1, true))
    state.onClick()
    assert.equal(events.length, 0)
    state.start(touch(0))
    recycle()
    state.onClick()
    assert.equal(events.length, 0)
    reuse()
    state.onClick()
    assert.equal(events.length, 0)
    state.start(touch(1))
    state.end(touch(2, true))
    state.onClick()
    props.hover = false
    await nextTick()
    assert.equal(state.start(touch(3)), false)
    state.onClick()
    assert.equal(events.length, 2)
})

function mountWebRow(t, props = {}) {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    return mount(t, 'list-item', props, {}, {}, new Set(['WEB']))
}

test('空闲时禁用再启用不吞掉下一次点击，鼠标按住时禁用则取消这次操作', async t => {
    const { state, props, events } = await mountWebRow(t)
    const toggle = async () => {
        props.disabled = true
        await nextTick()
        props.disabled = false
        await nextTick()
    }
    await toggle()
    state.onClick()
    assert.deepEqual(events, [['click']])
    const down = { pointerType: 'mouse', button: 0, pointerId: 3, clientX: 15, clientY: 10 }
    state.press.pointerDown(down)
    await toggle()
    state.press.pointerChange({ ...down, type: 'pointerup' })
    state.onClick()
    assert.equal(events.length, 1)
})

test('列表分组外观和行偏好分别继承、覆盖、撤销，保留 false 和 0', async t => {
    const app = ref({ list: { variant: 'plain' }, listItem: { dividerInset: 26, hover: false } })
    const local = ref({ list: { variant: 'transparent' }, listItem: { motion: 'essential', divider: false, hover: true } })
    const row = configNode(Item)
    const sibling = configNode(Item)
    const leading = configNode(Item)
    const group = configNode(List, {}, () => [leading.render(), row.render()])
    mountConfigTree(t, () => h('view', [h(Provider, { config: local.value }, group.render), sibling.render()]), app)
    function check(variant, hover, divider, inset, essential) {
        assert.equal(group.state.variant.value, variant)
        assert.equal(row.state.hover.value, hover)
        assert.equal(row.state.divider.value, divider)
        assert.equal(row.state.iconLineStyle.value.left, inset + 'px')
        assert.equal(row.state.essential.value, essential)
    }
    check('transparent', true, false, 26, true)
    assert.equal(sibling.state.hover.value, false)
    assert.equal(sibling.state.divider.value, true)
    group.props.variant = 'card'
    Object.assign(row.props, { dividerInset: 0, divider: true, hover: false, motion: 'full' })
    await nextTick()
    check('card', false, true, 0, false)
    delete group.props.variant
    for (const key of Object.keys(row.props)) delete row.props[key]
    await nextTick()
    check('transparent', true, false, 26, true)
    local.value = undefined
    await nextTick()
    check('plain', false, true, 26, false)
    app.value = undefined
    await nextTick()
    check('card', true, true, 52, false)
})

test('整行长按沿用分组和行偏好，保留图标缩进、显式首线和嵌套分组边界', async t => {
    const Trigger = await loadComponent(mioSource('components/mio-popover-trigger/mio-popover-trigger.uvue'), {
        onPageHide() {}, onPageShow() {}
    })
    const popover = { open() { return true }, cancel() {} }
    const local = ref()
    const leading = configNode(Item)
    const row = configNode(Item, { icon: 'bell' })
    const nestedRow = configNode(Item)
    const nestedList = configNode(List, {}, nestedRow.render)
    const nested = configNode(Trigger, { popover, value: 3 }, nestedList.render)
    const first = configNode(Trigger, { popover, value: 1 }, leading.render)
    const second = configNode(Trigger, { popover, value: 2 }, () => h(Provider, { config: local.value }, row.render))
    const group = configNode(List, {}, () => [first.render(), second.render(), nested.render()])
    mountConfigTree(t, group.render)
    assert.equal(first.state.divider.value, null)
    assert.equal(group.state.cellDividers.value[0] + 'px', '52px')
    assert.equal(row.state.hover.value, false)

    assert.equal(nestedRow.state.hover.value, true)
    assert.equal(nested.state.divider.value, undefined)
    group.props.variant = 'plain'
    local.value = { listItem: { hover: true, divider: false, dividerInset: 27 } }
    leading.props.divider = true
    await nextTick()
    assert.equal(first.state.divider.value.left, '16px')
    assert.equal(first.state.divider.value.plain, true)
    assert.equal(group.state.cellDividers.value[0], false)
    assert.equal(second.state.divider.value, null)
    assert.equal(row.state.hover.value, true)

    Object.assign(row.props, { divider: true, dividerInset: 0, hover: false })
    await nextTick()
    assert.equal(group.state.cellDividers.value[0] + 'px', '0px')
    assert.equal(row.state.hover.value, false)
    delete row.props.dividerInset
    delete row.props.hover
    await nextTick()
    assert.equal(group.state.cellDividers.value[0] + 'px', '27px')
    assert.equal(row.state.hover.value, true)
    local.value = undefined
    delete leading.props.divider
    await nextTick()
    assert.equal(group.state.cellDividers.value[0] + 'px', '52px')
    assert.equal(first.state.divider.value, null)
    assert.equal(row.state.hover.value, false)
})

test('首行由列表决定，切换行底色、圆角、组样式和局部配置都不会露出顶线', async t => {
    const head = configNode(Item, { title: '个人资料' })
    const second = configNode(Item, { title: '账号安全' })
    const show = ref(true)
    const local = ref({ listItem: { divider: true } })
    const group = configNode(List, {}, () => [
        show.value && head.render(), h(Provider, { config: local.value }, second.render)
    ])
    mountConfigTree(t, group.render, ref({ listItem: { divider: true } }))
    for (const variant of ['card', 'plain', 'transparent']) {
        group.props.variant = variant
        for (const style of [{}, { rootClass: 'tint' }, { rootStyle: { borderRadius: '12px' } }]) {
            head.props.rootClass = style.rootClass
            head.props.rootStyle = style.rootStyle
            await nextTick()
            assert.equal(head.state.divider.value, false)

            assert.equal(second.state.divider.value, true)
            assert.equal(second.state.plain.value, variant === 'plain')
        }
    }
    head.props.divider = true
    local.value = { listItem: { divider: false } }
    await nextTick()
    assert.equal(head.state.divider.value, true)
    assert.equal(second.state.divider.value, false)
    delete head.props.divider
    local.value = undefined
    await nextTick()
    assert.equal(head.state.divider.value, false)
    assert.equal(second.state.divider.value, true)
    show.value = false
    await nextTick()
    assert.equal(second.state.divider.value, false)
})

test('独立行保留自己的顶线。无行插槽时直接按下标绘制，不登记按压或复用状态', async t => {
    const single = await mount(t, 'list-item', { title: '独立' })
    assert.equal(single.state.line, undefined)
    assert.equal(single.state.gridWidth, '')
    assert.equal(single.state.divider.value, true)
    const template = parse(preprocess(mioSource('components/mio-list/mio-list.uvue'))).descriptor.template.content
    const render = compile(template, { comments: false, isCustomElement: tag => tag !== 'slot' })
    const config = ref({})
    const list = configNode(List, { items: [0, '次项', { title: '末项' }] })
    mountConfigTree(t, list.render, config)
    const draw = () => renderToString(h(() => render(proxyRefs({
        ...list.state.props, ...list.state, $slots: list.state.slots
    }), [])))
    for (const virtual of [false, true]) {
        list.props.virtual = virtual
        await nextTick()
        const html = await draw()
        assert.doesNotMatch(html, /mio-list-item|mio-ripple|hover-class/)
        assert.match(html, />0<.*次项.*末项/)
        if (virtual) {
            assert.doesNotMatch(html, /CellGroup/)
            assert.equal(html.match(/mio-list-label-line/g).length, 2)
            assert.match(html, /left:16px;right:16px/)
        } else {
            assert.match(html, /<CellGroup[^>]+count="3"[^>]+end-inset="16" inset="16"/)
            assert.doesNotMatch(html, /mio-row-line/)
        }
        config.value = { listItem: { divider: false } }
        await nextTick()
        const hidden = await draw()
        assert.doesNotMatch(hidden, /mio-list-label-line/)
        if (!virtual) assert.match(hidden, /thickness="0"/)
        config.value = { listItem: { dividerInset: 0 } }
        list.props.variant = 'plain'
        await nextTick()
        assert.match(await draw(), virtual ? /left:0px;right:0px/ : /end-inset="0" inset="0"/)
        config.value = {}
        delete list.props.variant
        await nextTick()
        assert.match(await draw(), virtual ? /left:16px;right:16px/ : /end-inset="16" inset="16"/)
    }
})

test('整组关线后只开一条顶线，仅对应行重绘，按住邻行时维持反馈', async t => {
    const config = ref({ listItem: { divider: false } })
    const enabled = ref(false)
    const renders = new Set()
    const rows = []
    const Row = await view('mio-list-item/mio-list-item')
    const tracked = { ...Row, setup(props, ctx) {
        const state = Row.setup(props, ctx)
        rows.push(state)
        return () => {
            renders.add(props.title)
            return Row.render(proxyRefs({ ...props, ...state, $slots: state.slots }), [])
        }
    } }
    const group = configNode(List, {}, () => Array.from({ length: 100 }, (_, index) =>
        h(tracked, { title: index, key: index, divider: index === 50 && enabled.value ? true : undefined })))
    mountConfigTree(t, group.render, config)
    await nextTick()
    assert.equal(rows.length, 100)
    assert.ok(rows.every(row => !row.divider.value))
    const previous = rows[49]
    previous.start(touch(0))
    await nextTick()
    for (const value of [true, false]) {
        renders.clear()
        enabled.value = value
        await nextTick()
        assert.deepEqual([...renders], [50])
        assert.equal(rows[50].divider.value, value)
        assert.equal(previous.pressedClass.value, 'mio-pressed-row')
    }
    previous.end(touch(0, true))
    assert.equal(previous.pressedClass.value, '')
})

test('App 实底分组与平铺行按压使用实际行色，融合不改行的顶线偏好', async t => {
    const theme = (await import(mioSource('utils/mio/theme.ts'))).useMioTheme()
    const original = theme.isDark
    t.after(() => { theme.isDark = original })
    const rows = [configNode(Item), configNode(Item), configNode(Item, {}, { action: () => h('view') })]
    const group = configNode(List, {}, () => rows.map(row => row.render()))
    mountConfigTree(t, group.render)
    const [first, middle, last] = rows.map(row => row.state)
    const lines = () => rows.map(row => row.state.divider.value)
    for (const variant of ['card', 'plain']) {
        group.props.variant = variant
        for (const dark of [false, true]) {
            theme.isDark = dark
            await nextTick()
            const color = dark ? 'mio-pressed-row-dark' : 'mio-pressed-row'
            const lineColor = dark ? 'mio-row-solid-dark' : 'mio-row-solid'
            assert.ok(rows.every(row => row.state.lineColor.value === lineColor))
            assert.ok(rows.every(row => row.state.hoverClass.value === 'none'))
            first.start(touch(0))
            assert.equal(first.pressedClass.value, color)
            first.end(touch(0, true))
            assert.equal(first.pressedClass.value, '')
            middle.start(touch(0))
            last.start(touch(0))
            assert.equal(middle.pressedClass.value, color)
            assert.equal(last.pressedClass.value, color)
            assert.deepEqual(lines(), [false, true, true])
            middle.move(touch(10))
            assert.equal(middle.pressedClass.value, '')
            assert.equal(last.pressedClass.value, color)
            middle.end(touch(10, true))
            last.end(touch(0, true))
            assert.equal(last.pressedClass.value, '')
            assert.deepEqual(lines(), [false, true, true])
        }
    }
})

test('透明组和自定义底色按表面明暗反馈，首行、带线和关线行使用相同的整行按压层', async t => {
    const rows = [configNode(Item), configNode(Item), configNode(Item, { divider: false })]
    const group = configNode(List, { variant: 'transparent' }, () => rows.map(row => row.render()))
    mountConfigTree(t, group.render)
    for (const surface of [{ variant: 'transparent' }, { variant: 'card', rootStyle: 'background-color:#abc' },
        { variant: 'plain', rootStyle: undefined, rootClass: 'tinted' }]) {
        Object.assign(group.props, surface)
        await nextTick()
        assert.deepEqual(rows.map(row => row.state.divider.value), [false, true, false])
        for (const { state } of rows) {
            assert.equal(state.hoverClass.value, 'none')
            assert.equal(state.lineColor.value, 'mio-row-tint')
            state.start(touch(0))
            assert.equal(state.pressedClass.value, 'mio-pressed-block')
            state.cancelTouch(touch(0, true))
            assert.equal(state.pressedClass.value, '')
        }
    }
    group.props.rootStyle = { backgroundColor: '#111' }
    rows[0].props.rootStyle = { backgroundColor: '#fff' }
    await nextTick()
    assert.equal(rows[0].state.lineColor.value, 'mio-row-tint')
    assert.equal(rows[1].state.lineColor.value, 'mio-row-tint-dark')
    rows[1].state.start(touch(0))
    assert.equal(rows[1].state.pressedClass.value, 'mio-pressed-block-dark')
})

test('自定义行取消、禁用、关闭反馈和卸载都只清除本行底色', async t => {
    const rows = ['甲', '乙', '丙'].map(title => configNode(Item, { title, rootClass: 'tinted' }))
    const show = ref(true)
    const group = configNode(List, {}, () => rows.filter((_, i) => i !== 1 || show.value).map(r => r.render()))
    mountConfigTree(t, group.render)
    const check = (...active) => {
        assert.deepEqual(rows.map(row => row.state.divider.value), [false, true, true])
        for (const [i, row] of rows.entries()) {
            assert.equal(row.state.pressedClass.value, active.includes(i) ? 'mio-pressed-block' : '')
        }
    }
    const [first, second, last] = rows.map(row => row.state)
    second.start(touch(0))
    check(1)
    second.move(touch(10))
    check()
    second.end(touch(10, true))
    second.start(touch(0))
    last.start(touch(0))
    check(1, 2)
    second.cancelTouch(touch(0, true))
    check(2)
    rows[2].props.disabled = true
    await nextTick()
    check()
    rows[0].props.hover = false
    await nextTick()
    first.start(touch(0))
    check()
    first.end(touch(0, true))
    second.start(touch(0))
    check(1)
    show.value = false
    await nextTick()
    check()
})

// 由 Vue 负责挂载和更新，在 DOM 提交阶段提供已排好序的行和虚拟单元。
function listWithNodes(t, elements, options = {}) {
    const order = ref(elements.map((_, i) => i))
    const indices = ref([...order.value])
    const content = { children: elements }
    const lookups = []
    if (options.virtual) {
        const original = uni.getElementById
        uni.getElementById = id => {
            lookups.push(id)
            return elements.find(e => e.parentElement.id === id)?.parentElement ?? null
        }
        t.after(() => { if (original) uni.getElementById = original; else delete uni.getElementById })
    }
    const rows = elements.map((element, i) => configNode({
        ...Item,
        setup(props, context) {
            const state = Item.setup(props, context)
            state.row.value = element
            return state
        }
    }, { title: i, rootClass: 'tinted' }))
    const group = configNode({
        ...List,
        setup(props, context) {
            const state = List.setup(props, context)
            state.content.value = content
            for (const [index, element] of elements.entries()) {
                if (element.parentElement) element.parentElement.id = state.prefix + index
            }
            return state
        }
    }, options, {
        default: () => order.value.map(i => options.virtual
            ? h(VirtualCell, { index: indices.value[i] }, () => rows[i].render()) : rows[i].render()),
        item: () => null
    })
    mountConfigTree(t, group.render)
    return { group, rows, content, order, lookups, indices }
}

test('App 自定义底色行在登记前保留四角，登记后中间行回到直边', async t => {
    const Group = await listView()
    const Row = await view('mio-list-item/mio-list-item')
    for (const props of [{ rootClass: 'tint' }, { rootStyle: { backgroundColor: '#563bc433' } }]) {
        const markup = await renderToString(h(Group, {}, () => h(Row, props)))
        for (const name of ['mio-list-item', 'mio-list-item-feedback']) {
            const classes = markup.match(new RegExp('class="[^"]*\\b' + name + ' [^"]*"'))?.[0] ?? ''
            assert.match(classes, /mio-list-item-first/)
            assert.match(classes, /mio-list-item-last/)
        }
    }
    const { rows } = listWithNodes(t, [{}, {}, {}])
    assert.deepEqual(rows[1].state.groupCorners.value, { 'mio-list-item-first': false, 'mio-list-item-last': false })
})

test('App 只有普通网格直属 ListItem 默认占满列宽，展开、改宽和撤销样式均保留原节点', async t => {
    const Group = await listView()
    const Row = await view('mio-list-item/mio-list-item')
    const style = ref()
    const value = ref('简介')
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Group, { variant: 'plain' }, () => [
            h(Row, { layout: 'vertical', value: value.value, rootStyle: style.value }),
            h('wrapper', [h(Row, { title: '包装内的行' })])
        ])
    }))
    await nextTick()
    const first = find('mio-list-item')
    const full = node => node.class.split(' ').includes('mio-list-item-grid')
    assert.ok(full(first))
    assert.equal(full(find('mio-list-item', find('wrapper'))), false)
    value.value = '长文'.repeat(40)
    for (const [rootStyle, expected] of [
        [{ paddingTop: '6px' }, true], [{ width: '85%' }, false], [{ width: 0 }, false],
        ['margin-left: 8px', false], [{ marginRight: '4px' }, false], [undefined, true]
    ]) {
        style.value = rootStyle
        await nextTick()
        assert.ok(find('mio-list-item') === first)
        assert.equal(full(first), expected)
    }
})

test('App 卡片首尾行只圆外侧，按住换序、单行和关闭分隔线都保留外缘', async t => {
    const a = {}, b = {}, c = {}
    const { group, rows, content, order } = listWithNodes(t, [a, b, c])
    for (const row of rows) delete row.props.rootClass
    await nextTick()
    const [first, middle, last] = rows.map(row => row.state)
    const corners = row => [!!row.groupCorners.value['mio-list-item-first'], !!row.groupCorners.value['mio-list-item-last']]
    assert.deepEqual(corners(first), [true, false])
    assert.deepEqual(corners(middle), [false, false])
    assert.deepEqual(corners(last), [false, true])

    first.start(touch(0))
    assert.equal(group.state.activeIndex.value, 0)
    assert.equal(first.pressedClass.value, 'mio-pressed-row')
    content.children = [b, c, a]
    order.value = [1, 2, 0]
    await nextTick()
    assert.equal(group.state.activeIndex.value, 2)
    assert.deepEqual(corners(middle), [true, false])
    assert.deepEqual(corners(last), [false, false])
    assert.deepEqual(corners(first), [false, true])
    assert.equal(first.pressedClass.value, 'mio-pressed-row')
    rows[0].props.divider = false
    await nextTick()

    content.children = [a]
    order.value = [0]
    await nextTick()
    assert.deepEqual(corners(first), [true, true])
    assert.equal(group.state.activeIndex.value, 0)

    assert.equal(first.pressedClass.value, 'mio-pressed-row')
    first.end(touch(0, true))
    assert.equal(group.state.activeIndex.value, -1)
    assert.equal(first.pressedClass.value, '')
    group.props.rootStyle = 'border-radius: 10px'
    await nextTick()
    assert.equal(group.state.resolvedRootStyle.value['--mio-list-radius'], '10px')
    group.props.rootStyle = { borderRadius: 0 }
    await nextTick()
    assert.equal(group.state.resolvedRootStyle.value['--mio-list-radius'], '0px')
    delete group.props.rootStyle
    await nextTick()
    assert.equal(group.state.resolvedRootStyle.value['--mio-list-radius'], '20px')
    for (const variant of ['plain','transparent']) {
        group.props.variant = variant
        await nextTick()
        assert.equal(first.groupCorners.value, '')
        assert.equal(group.state.resolvedRootStyle.value['--mio-list-radius'], undefined)
    }
})

test('按住一行时头插、换序、删除或混入非行内容，仅按实际位置重算首线', async t => {
    const a = {}, b = {}, c = {}
    const { rows, content, order } = listWithNodes(t, [a, b, c])
    const first = rows[0].state
    first.start(touch(0))
    const check = expected => {
        assert.deepEqual(rows.slice(0, expected.length).map(row => row.state.divider.value), expected)
        assert.equal(first.pressedClass.value, 'mio-pressed-block')
    }
    check([false, true, true])
    content.children = [c, a, b]
    order.value = [2, 0, 1]
    await nextTick()
    check([true, true, false])
    content.children = [a, b]
    order.value = [0, 1]
    await nextTick()
    check([false, true])
    const block = {}
    content.children = [block, a, block, b]
    order.value = [0, 1]
    await nextTick()
    check([true, true])
    assert.equal(first.groupCorners.value['mio-list-item-first'], false)
    content.children = [a, b, block]
    order.value = [0, 1]
    await nextTick()
    assert.equal(rows[1].state.line.last, false)
    content.children = [c, a, b]
    order.value = [2, 0, 1]
    await nextTick()
    check([true, true, false])
    first.cancelTouch(touch(0, true))
    assert.equal(first.pressedClass.value, '')
})

test('普通分组行间线跟随下一行标题、显式零和开关，按住的行被移除时释放高亮', async t => {
    const a = {}, b = {}, c = {}
    const { group, rows, content, order } = listWithNodes(t, [a, b, c])
    const layout = group.state.layout
    rows[1].props.icon = 'bell'
    rows[2].props.dividerInset = 0
    await nextTick()
    assert.deepEqual(layout.dividers.value, [52, 0])
    assert.ok(rows.every(row => !row.state.localDivider.value))
    const edges = layout.dividers.value
    rows[1].state.start(touch(0))
    assert.equal(layout.activeIndex.value, 1)
    assert.equal(layout.activeClass.value, rows[1].state.pressedClass.value)
    assert.equal(layout.dividers.value, edges)
    rows[2].props.divider = false
    await nextTick()
    assert.deepEqual(layout.dividers.value, [52, false])
    content.children = [a, c]
    order.value = [0, 2]
    await nextTick()
    assert.equal(layout.activeIndex.value, -1)
    assert.equal(layout.activeClass.value, '')
    assert.deepEqual(layout.dividers.value, [false])
})

test('微信普通插槽只按本组标识校正顺序，迟到的旧查询不能恢复旧位置', async t => {
    const targets = new Set(['MP-WEIXIN', 'LIST_ORDER'])
    const List = await loadComponent(mioSource('components/mio-list/mio-list.uvue', targets), {}, targets)
    const Row = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', targets), {}, targets)
    const pending = []
    const original = uni.createSelectorQuery
    t.after(() => { if (original) uni.createSelectorQuery = original; else delete uni.createSelectorQuery })
    uni.createSelectorQuery = () => ({
        in() { return this }, selectAll() { return this },
        fields(options) { assert.deepEqual(options, { dataset: true }) },
        exec(callback) { pending.push(callback) }
    })
    const rows = [0, 30, 72].map(dividerInset => configNode(Row, { dividerInset }))
    const group = configNode(List, {}, () => rows.map(row => row.render()))
    mountConfigTree(t, group.render)
    const layout = group.state.layout
    const initial = rows.map(row => ({ dataset: { mioCell: row.state.line.id } }))
    rows[1].state.start(touch(0))
    layout.sync()
    pending.at(-1)([[initial[1], { dataset: { mioCell: 'nested' } }, initial[2], initial[0]]])
    pending[0]([initial])
    assert.deepEqual(layout.dividers.value, [72, 0])
    assert.equal(layout.activeIndex.value, 0)
    rows[1].state.end(touch(0, true))
    assert.equal(layout.activeIndex.value, -1)
})

test('原生虚拟行在视口中段按压时不再查找相邻锚点', async t => {
    const elements = Array.from({ length: 3 }, () => {
        const cell = { getAttribute(name) { return name === 'id' ? this.id : null } }
        const row = { parentElement: cell }
        cell.children = [row]
        return row
    })
    const { group, rows, lookups, indices } = listWithNodes(t, elements, {
        items: Array.from({ length: 10000 }, (_, i) => i), virtual: true
    })
    indices.value = [5002, 5001, 5000]
    await nextTick()
    lookups.length = 0
    rows[1].state.start(touch(0))
    assert.equal(rows[1].state.pressedClass.value, 'mio-pressed-block')
    const { feedback } = group.state.virtualCells.value
    assert.deepEqual(Object.keys(feedback), ['5000', '5001'])
    assert.ok(rows.every(row => row.state.divider.value))
    rows[1].state.cancelTouch(touch(0, true))
    assert.equal(rows[1].state.pressedClass.value, '')
    assert.deepEqual(Object.keys(feedback), [])
    assert.deepEqual(lookups, [])
})

test('一万条虚拟数据按压只更新相邻两条线，滚动不查邻行或重算开关', async t => {
    let reads = 0
    const cells = Array.from({ length: 32 }, (_, i) => ({
        get nextElementSibling() { reads++; return cells[i + 1] ?? null }
    }))
    const elements = cells.map(parentElement => {
        const element = { parentElement, nextElementSibling: null }
        parentElement.children = [element]
        return element
    })
    const items = Array.from({ length: 10000 }, (_, i) => i)
    const { group, rows, lookups } = listWithNodes(t, elements, { items, virtual: true })
    await nextTick()
    lookups.length = 0
    const changes = []
    for (const [i, row] of rows.entries()) {
        t.after(watch(() => row.state.divider.value, () => changes.push(i), { flush: 'sync' }))
        assert.equal(row.state.divider.value, i !== 0)
    }
    for (let i = 0; i < 1000; i++) group.state.handleScroll({ detail: { scrollTop: i * 8 } })
    await nextTick()
    assert.equal(reads, 0)
    assert.deepEqual(lookups, [])
    assert.deepEqual(changes, [])
    const { feedback } = group.state.virtualCells.value
    rows[7].state.start(touch(0))
    assert.deepEqual(Object.keys(feedback), ['6', '7'])
    assert.equal(rows[7].state.pressedClass.value, 'mio-pressed-block')
    rows[7].state.move(touch(10))
    assert.equal(rows[7].state.pressedClass.value, '')
    assert.deepEqual(Object.keys(feedback), [])
    rows[31].state.start(touch(0))
    rows[31].state.end(touch(0, true))
    await nextTick()
    assert.equal(reads, 0)
    assert.deepEqual(lookups, [])
    assert.deepEqual(changes, [])
})

test('虚拟单元重排和复用直接取数据下标，中段保留顶线，不再查询旧锚点', async t => {
    const { group, rows, lookups, indices } = listWithNodes(t, Array.from({ length: 4 }, () => ({})), {
        items: Array.from({ length: 10000 }, (_, i) => i), virtual: true
    })
    const shown = () => rows.map(row => row.state.divider.value)
    await nextTick()
    assert.deepEqual(shown(), [false, true, true, true])
    assert.ok(rows.every(row => !row.state.line.last && !row.state.card.value))
    assert.ok(rows.every(row => row.state.gridWidth === ''))
    rows[0].state.start(touch(0))
    group.props.items.splice(0, 4, 3, 1, 2, 0)
    indices.value = [3, 1, 2, 0]
    await nextTick()
    assert.deepEqual(shown(), [true, true, true, false])
    assert.deepEqual(Object.keys(group.state.virtualCells.value.feedback), [])
    rows[0].state.onClick()
    assert.deepEqual(rows[0].events, [])
    for (const start of [5000, 0]) {
        indices.value = rows.map((_, i) => i + start)
        await nextTick()
        assert.deepEqual(lookups, [])
        assert.deepEqual(shown(), [start !== 0, true, true, true])
    }
})

test('虚拟插槽只画实际存在的分割线，按住末行追加、局部关线、换源和卸载都能恢复', async t => {
    for (const targets of [new Set(['APP', 'APP-IOS']), new Set(['APP', 'APP-HARMONY']), new Set(['MP-WEIXIN'])]) {
        const Group = await listView(targets)
        const Row = await view('mio-list-item/mio-list-item', {}, {}, targets)
        const items = ref([1, 2, 3])
        const source = ref(1), divider = ref(false)
        const clicks = []
        const { find } = await mountMotionView(t, () => ({
            render: () => h(Group, { virtual: true, items: items.value, sourceKey: source.value }, {
                item: ({ item }) => item === 2 ? h('view', { class: 'custom' }) :
                    h(Row, { title: String(item), rootClass: 'row-' + item,
                        divider: item === 4 ? divider.value : undefined, onClick: () => clicks.push(item) })
            })
        }))
        await nextTick()
        const viewport = find('mio-list-window') ?? find('mio-list-viewport')
        const cells = () => viewport.children.filter(node => node.class?.includes('mio-list-cell'))
        const track = i => find('mio-cell-track', cells()[i])
        const active = () => cells().map(cell => !!find('mio-cell-part', cell))
        assert.equal(cells().length, 3)
        assert.equal(track(0), null)
        assert.equal(track(1), null)
        assert.ok(track(2))
        assert.equal(find('mio-list-item-line'), null)
        const row = find('row-3')
        row.onTouchstart(touch(0))
        await nextTick()
        assert.deepEqual(active(), [false, false, true])
        items.value.push(4)
        await nextTick()
        assert.equal(track(3), null)
        divider.value = true
        await nextTick()
        assert.deepEqual(active(), [false, false, true, true])
        source.value++
        await nextTick()
        assert.deepEqual(active(), [false, false, false, false])
        row.onTouchend(touch(0, true))
        row.onClick()
        assert.deepEqual(clicks, [])
        row.onTouchstart(touch(0))
        await nextTick()
        items.value.splice(2, 1)
        await nextTick()
        assert.deepEqual(active(), [false, false, false])
        assert.ok(track(2))
    }
})

test('列表普通插槽、空数据和虚拟模式切换，按稳定键识别排序、头插和换项', async t => {
    const { state, props } = await mount(t, 'list')
    assert.equal(state.dataMode.value, false)
    props.items = []
    props.virtual = true
    await nextTick()
    assert.equal(state.dataMode.value, true)
    assert.equal(state.virtual.value, true)
    assert.deepEqual(state.rows.value, [])
    props.items.push({ id: 0 }, { id: 1 }, { id: '1' })
    await nextTick()
    const keys = () => state.rows.value.map(row => row.key)
    const before = keys()
    assert.equal(new Set(before).size, 3)
    props.items.reverse()
    props.items.unshift({ id: 42 })
    await nextTick()
    assert.deepEqual(keys().slice(1), before.reverse())
    assert.deepEqual(state.rows.value.map(row => row.index), [0, 1, 2, 3])
    props.virtual = false
    props.itemKey = 'uid'
    props.items = [{ uid: 'x' }, { uid: 'y' }]
    await nextTick()
    const first = keys()[0]
    props.items[0] = { uid: 'x', title: '替换' }
    await nextTick()
    assert.equal(keys()[0], first)
    assert.equal(state.rows.value[0].item.title, '替换')
    props.virtual = true
    delete props.items
    await nextTick()
    assert.equal(state.virtual.value, false)
    assert.equal(state.dataMode.value, false)
})

// 实际模板共用 Vue 作用域插槽，子组件只核对接收的属性，原生布局由独立示例验证。
async function preview(t, name, input, slots = {}) {
    const template = parse(preprocess(mioSource('components/mio-' + name + '/mio-' + name + '.uvue'))).descriptor.template.content
    const render = compile(template, { comments: false, isCustomElement: tag => tag !== 'slot' })
    const { state, props } = await mount(t, name, input, {}, slots)
    const draw = () => {
        const ctx = proxyRefs({ ...state.props, ...state, $slots: state.slots })
        return renderToString(h(() => render(ctx, [])))
    }
    return {
        draw,
        async set(changes) { Object.assign(props, changes); await nextTick() }
    }
}

test('ListItem 仅有展开插槽时创建 Collapse，普通行忽略 expanded，折返复用同一实例', async t => {
    let instances = 0
    const Collapse = {
        props: ['expanded', 'duration', 'stiffness', 'damping', 'motion'],
        setup(props, { slots }) {
            instances++
            return () => h('detail-motion', { ...props }, slots.default())
        }
    }
    const Row = await view('mio-list-item/mio-list-item', {}, { 'mio-collapse': Collapse })
    const enabled = ref(false), expanded = ref(true), motion = ref()
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Row, { title: '个人简介', expanded: expanded.value, motion: motion.value },
            enabled.value ? { expand: () => h('detail-text') } : {})
    }))
    assert.equal(instances, 0)
    assert.equal(find('mio-list-item-detail'), null)
    assert.equal(find('mio-list-item-expandable'), null)
    enabled.value = true
    expanded.value = false
    await nextTick()
    const detail = find('detail-motion')
    assert.ok(find('detail-text', detail))
    assert.deepEqual([detail.expanded, detail.duration, detail.stiffness, detail.damping], [false, 288, 562.5, 47.5])
    for (const value of [true, false, true]) {
        expanded.value = value
        await nextTick()
        assert.equal(detail.expanded, value)
    }
    motion.value = 'essential'
    await nextTick()
    assert.equal(detail.motion, 'essential')
    assert.equal(instances, 1)
    enabled.value = false
    await nextTick()
    assert.equal(find('detail-motion'), null)
    assert.equal(find('mio-list-item-summary'), null)
})

test('行可同时展示数值零、必填、上下布局、说明和辅助文字，独立操作和自定义箭头分别渲染', async t => {
    const { draw, set } = await preview(t, 'list-item', {
        title: 0, value: 0, description: '姓名下', extra: '值下', layout: 'vertical',
        align: 'top', required: true, arrow: true, arrowDirection: 'up'
    }, { action: () => h('button', '操作') })
    const html = await draw()
    assert.match(html, /mio-list-item-required[^>]*>\*<\/text>/)
    assert.equal(html.match(/>0<\/text>/g)?.length, 2)
    assert.match(html, /mio-list-item-top.*mio-list-item-vertical.*姓名下.*值下.*操作/)
    assert.match(html, /chevron-down.*rotate="180"/)
    await set({ value: '', title: undefined, description: '', extra: '', required: false, arrowDirection: 'left' })
    assert.doesNotMatch(await draw(), /mio-list-item-(required|title|value)/)
    assert.match(await draw(), /chevron-left/)
    const custom = await preview(t, 'list-item', { icon: 'star', title: '原文', value: '旧值', arrow: true }, {
        icon: () => h('text', '头像'), title: () => h('text', '新标题'), description: () => h('text', '新说明'),
        value: () => h('text', '新值'), extra: () => h('text', '状态'), arrow: () => h('text', '方向')
    })
    assert.match(await custom.draw(), /头像.*mio-list-item-slot-line.*新标题.*新说明.*新值.*状态.*方向/)
    assert.doesNotMatch(await custom.draw(), /原文|旧值|chevron|star/)
    await custom.set({ dividerInset: 0 })
    assert.doesNotMatch(await custom.draw(), /mio-list-item-slot-line/)
})

test('列表内容裁切与允许溢出互斥，实例和局部配置撤销后逐层恢复', async t => {
    const Group = await listView()
    const app = ref()
    const local = ref()
    const props = reactive({})
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Provider, { config: app.value }, () =>
            h(Provider, { config: local.value }, () => h(Group, props)))
    }))
    async function check(visible) {
        await nextTick()
        const classes = find('mio-list-content').class.split(' ')
        assert.equal(classes.includes('mio-list-clipped'), !visible)
        assert.equal(classes.includes('mio-overflow-visible'), visible)
    }
    await check(true)
    app.value = { list: { overflowVisible: false } }
    await check(false)
    local.value = { list: { overflowVisible: true } }
    await check(true)
    props.overflowVisible = false
    await check(false)
    delete props.overflowVisible
    await check(true)
    local.value = undefined
    await check(false)
    app.value = undefined
    await check(true)
})

test('列表标题右侧的开关可伸出插槽，行操作保留在组的裁剪边界内', async t => {
    const Group = await listView()
    const Row = await view('mio-list-item/mio-list-item')
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Group, { overflowVisible: false }, {
            title: () => h('title-control'), extra: () => h('group-switch'), footer: () => h('footer-control'),
            default: () => h(Row, { title: '消息' }, {
                action: () => h('row-switch'), extra: () => h('extra-control'), description: () => h('description-control')
            })
        })
    }))
    for (const name of ['title-control', 'group-switch', 'footer-control']) {
        for (let node = find(name).parent; node.tag; node = node.parent) assert.match(node.class, /mio-overflow-visible/)
    }
    for (const name of ['extra-control', 'description-control']) assert.match(find(name).parent.class, /mio-overflow-visible/)
    assert.equal(find('row-switch').parent, find('mio-list-item-action'))
    assert.equal(find('mio-list-item').parent, find('mio-cell-group'))
    assert.equal(find('mio-cell-group').parent, find('mio-list-content'))
    assert.doesNotMatch(find('mio-list-content').class, /mio-overflow-visible/)
})

test('普通与虚拟模式传递相同的原始行、下标和空状态，标题页脚在视口外，单个视口负责刷新与翻页', async t => {
    const { draw, set } = await preview(t, 'list', { title: '旧标题', footer: '旧页脚' }, {
        default: () => h('text', '任意内容'), empty: () => h('text', '没有记录'),
        title: () => h('text', '新标题'), extra: () => h('text', '标题右'), footer: () => h('text', '新页脚'),
        item: ({ item, index }) => h('text', index + '-' + item.name)
    })
    assert.match(await draw(), /新标题.*标题右.*任意内容.*新页脚/)
    await set({ items: [] })
    assert.match(await draw(), /没有记录/)
    await set({ items: [{ name: '第一' }, { name: '第二' }] })
    assert.match(await draw(), /0-第一.*1-第二/)
    assert.doesNotMatch(await draw(), /没有记录|任意内容|<list-view/)
    await set({ virtual: true, refresh: async () => {}, loadMore: async () => {} })
    const html = await draw()
    assert.match(html, /新标题.*<list-view.*0-第一.*1-第二.*mio-load-more.*<\/list-view>.*新页脚/)
    assert.match(html, /refresher-default-style="none".*<list-item[^>]*slot="refresher"[^>]*><RefreshHeader/i)
    assert.doesNotMatch(html, /scroll-view|item-height|旧标题|旧页脚/)
    await set({ items: [], loadMore: undefined })
    assert.match(await draw(), /<list-view.*没有记录.*<\/list-view>/)
    assert.doesNotMatch(await draw(), /mio-load-more/)
})

test('关闭按压仍拦截拖动，鼠标折返、离开、取消后下一次正常点击不受影响', async t => {
    const { state, events } = await mountWebRow(t, { hover: false })
    state.start(touch(0))
    state.end(touch(22, true))
    state.onClick()
    const down = { pointerType: 'mouse', button: 0, pointerId: 4, clientX: 8, clientY: 4 }
    for (const type of ['pointermove', 'pointerleave', 'pointercancel']) {
        state.press.pointerDown(down)
        state.press.pointerChange({ ...down, type, clientX: type === 'pointermove' ? 15 : 8 })
        state.press.pointerChange({ ...down, type: 'pointerup' })
        state.onClick()
    }
    assert.deepEqual(events, [])
    state.press.pointerDown(down)
    state.press.pointerChange({ ...down, type: 'pointerup' })
    state.onClick()
    assert.deepEqual(events, [['click']])
})

test('Web 普通行在鼠标离开、折返或失焦时立即结束按压，重新启用 hover 不恢复旧高亮', async t => {
    const { state, events, props } = await mountWebRow(t)
    const down = { pointerType: 'mouse', button: 0, pointerId: 3, clientX: 12, clientY: 4 }
    assert.equal(state.hoverClass.value, 'none')
    for (const type of ['pointermove', 'pointerleave', 'pointercancel', 'blur']) {
        state.press.pointerDown(down)
        assert.match(state.pressedClass.value, /^mio-pressed-row/)
        if (type === 'blur') window.dispatchEvent(new Event('blur'))
        else state.press.pointerChange({ ...down, type, clientX: 26 })
        assert.equal(state.pressedClass.value, '')
        state.press.pointerChange({ ...down, type: 'pointerup' })
        state.onClick()
    }
    state.press.pointerDown(down)
    props.hover = false
    await nextTick()
    props.hover = true
    await nextTick()
    assert.equal(state.pressedClass.value, '')
    state.onClick()
    assert.deepEqual(events, [])
    state.press.pointerDown(down)
    assert.match(state.pressedClass.value, /^mio-pressed-row/)
    state.press.pointerChange({ ...down, type: 'pointerup' })
    state.onClick()
    assert.deepEqual(events, [['click']])
})

test('Web 鼠标和笔在独立层上按行底色反馈，取消或松手时立即还原', async t => {
    const target = new Set(['WEB'])
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    const list = await loadComponent(mioSource('components/mio-list/mio-list.uvue', target), {}, target)
    const item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', target), {}, target)
    for (const props of [{ rootClass: 'tint' }, { rootStyle: { paddingLeft: '4px' } }, {}]) {
        const row = configNode(item, props, Object.keys(props).length ? undefined : { action: () => h('view') })
        const group = configNode(list, {}, { default: row.render })
        mountConfigTree(t, group.render)
        const state = row.state
        for (const pointerType of ['mouse', 'pen']) {
            const down = { pointerType, pointerId: 2, button: 0, clientX: 4, clientY: 8 }
            for (const type of ['pointercancel', 'pointerleave', 'blur', 'pointerup']) {
                const count = row.events.length
                state.press.pointerDown(down)
                assert.equal(state.overlay.value, true)
                assert.equal(state.pressedClass.value, props.rootClass ? 'mio-pressed-block' : 'mio-pressed-row')
                assert.equal(state.lineColor.value, props.rootClass ? 'mio-row-tint' : 'mio-row-solid')
                assert.equal(state.divider.value, false)
                if (type === 'blur') window.dispatchEvent(new Event('blur'))
                else state.press.pointerChange({ ...down, type })
                state.onClick()
                assert.equal(state.pressedClass.value, '')
                assert.equal(state.divider.value, false)
                assert.equal(row.events.length, count + Number(type === 'pointerup'))
            }
        }
    }
})

test('跳转接受零键、拒绝错误下标，重复定位可取消，换源和卸载取消在途跳转', async t => {
    const { state, props, unmount } = await mount(t, 'list', {
        items: [{ uid: 12 }, { uid: 0 }, { uid: '0' }], virtual: true, itemKey: item => item.uid,
        itemType: (_, index) => index === 1 ? 2 : -10, scrollTop: Infinity, lowerThreshold: 0
    })
    assert.equal(state.scrollTop.value, 0)
    assert.equal(state.threshold.value, 0)
    assert.deepEqual(state.rows.value.map(r => r.type), [0, 2, 0])
    for (const bad of [-1, 3, NaN, 1.2]) assert.equal(state.scrollToIndex(bad), false)
    assert.equal(state.scrollToKey('invalid'), false)
    assert.equal(state.scrollToKey(0), true)
    await nextTick()
    assert.equal(state.anchor.value, state.prefix + '1')
    state.scrollToKey('0')
    state.interrupt()
    await nextTick()
    assert.equal(state.anchor.value, '')
    props.items.reverse()
    await nextTick()
    state.scrollToKey('0')
    await nextTick()
    assert.equal(state.anchor.value, state.prefix + '0')
    state.handleScroll({ detail: { scrollTop: 230 } })
    props.sourceKey = 'next'
    await nextTick()
    await nextTick()
    assert.equal(state.anchor.value, '')
    assert.equal(state.scrollTop.value, 0)
    props.virtual = false
    await nextTick()
    assert.equal(state.scrollToKey(0), false)
    props.virtual = true
    await nextTick()
    state.scrollToIndex(2)
    unmount()
    await nextTick()
    assert.equal(state.anchor.value, '')
})

test('Web 远距离定位会跟随占位高度更新，用户接管、卸载和超出帧数时停止', async t => {
    let nextFrame = null
    const save = name => {
        const old = globalThis[name]
        t.after(() => { if (old === undefined) delete globalThis[name]; else globalThis[name] = old })
    }
    save('requestAnimationFrame')
    save('cancelAnimationFrame')
    globalThis.requestAnimationFrame = fn => { nextFrame = fn; return 0 }
    globalThis.cancelAnimationFrame = id => { assert.equal(id, 0); nextFrame = null }
    function step() {
        const run = nextFrame
        nextFrame = null
        run()
    }
    const { state, unmount } = await mount(t, 'list', {
        virtual: true, items: Array.from({ length: 10000 }, (_, index) => index)
    }, {}, {}, new Set(['WEB']))
    let y = 0, heightReads = 0, scrollReads = 0, rectangles = 0
    const root = {
        isConnected: true, scrollHeight: 500000,
        get clientHeight() { heightReads++; return 320 },
        get scrollTop() { scrollReads++; return y },
        set scrollTop(value) { y = Math.min(value, this.scrollHeight - 320) },
        getBoundingClientRect() { rectangles++; return { top: 12 } },
        querySelector: selector => selector === '#' + state.prefix + '9999' && y >= 519680
            ? { getBoundingClientRect: () => ({ top: 12 + 519948 - y }) } : null,
        querySelectorAll: () => []
    }
    state.viewport.value = root
    state.scrollToIndex(9999)
    assert.equal(y, 499680)
    root.scrollHeight = 520000
    step()
    assert.equal(y, 519680)
    step()
    assert.equal(nextFrame, null)
    assert.deepEqual([heightReads, scrollReads, rectangles], [3, 1, 1])
    // 目标短暂对齐后，框架才将总高度替换成实测值。下一帧仍需重新定位。
    let top
    root.querySelector = () => top == null ? null : { getBoundingClientRect: () => ({ top: 12 + top - y }) }
    state.scrollToIndex(5000)
    top = 257000
    step()
    assert.equal(y, 257000)
    step()
    assert.ok(nextFrame)
    top = 260000
    step()
    assert.equal(y, 260000)
    step()
    step()
    assert.equal(nextFrame, null)
    top = undefined
    state.scrollToIndex(200)
    state.begin({ touches: [] })
    assert.equal(nextFrame, null)
    heightReads = rectangles = 0
    state.scrollToIndex(5000)
    assert.equal(y, 260000)
    for (let i = 0; i < 8 && nextFrame; i++) step()
    assert.equal(nextFrame, null)
    assert.deepEqual([heightReads, rectangles], [8, 0])
    state.scrollToIndex(3000)
    root.isConnected = false
    step()
    assert.equal(nextFrame, null)
    root.isConnected = true
    state.scrollToIndex(4000)
    assert.ok(nextFrame)
    unmount()
    assert.equal(nextFrame, null)
})

test('Web 虚拟列表取消下拉归位，换源和禁用截断旧手势，切回普通列表移除监听', async t => {
    let calls = 0
    const { state, props } = await mount(t, 'list', {
        virtual: true, items: [0], sourceKey: 1, refresh: async () => { calls++ }
    }, {}, {}, new Set(['WEB']))
    const root = new EventTarget()
    const start = () => state.begin({ currentTarget: root, touches: [{ pageY: 12 }] })
    const move = () => root.dispatchEvent(Object.assign(new Event('touchmove'), { touches: [{ pageY: 110 }] }))
    const counts = () => ['touchmove', 'touchend'].map(name => getEventListeners(root, name).length)
    assert.equal(state.triggered.value, false)
    start()
    move()
    assert.equal(state.triggered.value, null)
    state.cancelPull()
    assert.equal(state.triggered.value, false)
    assert.deepEqual(counts(), [0, 0])
    for (const action of ['source', 'disable']) {
        start()
        move()
        if (action === 'source') props.sourceKey++
        else props.refresherEnabled = false
        await nextTick()
        props.refresherEnabled = true
        await nextTick()
        state.refresh()
        assert.equal(calls, 0)
        root.dispatchEvent(new Event('touchend'))
        assert.equal(state.refreshEnabled.value, true)
        assert.equal(state.triggered.value, false)
    }
    state.handleScroll({ detail: { scrollTop: 12 } })
    start()
    assert.deepEqual(counts(), [0, 0])
    state.handleScroll({ detail: { scrollTop: 0 } })
    start()
    assert.deepEqual(counts(), [1, 1])
    props.virtual = false
    await nextTick()
    assert.deepEqual(counts(), [0, 0])
})

test('加载与下拉互斥，失败页脚仅主动重试，换源和切回普通列表丢弃迟到结果', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const loads = [], pulls = []
    const { state, props, events, unmount } = await mount(t, 'list', {
        virtual: true, items: [0], sourceKey: 0,
        loadMore: () => new Promise((resolve, reject) => loads.push({ resolve, reject })),
        refresh: () => new Promise(resolve => pulls.push(resolve))
    })
    const event = { detail: { direction: 'bottom' } }
    state.handleLower(event)
    state.handleLower(event)
    state.refresh()
    assert.equal(loads.length, 1)
    assert.equal(pulls.length, 0)
    assert.equal(state.refreshEnabled.value, false)
    assert.deepEqual(events[0], ['scrolltolower', event])
    loads[0].reject()
    await nextTick()
    assert.equal(state.status.value, 'error')
    state.handleLower(event)
    assert.equal(loads.length, 1)
    state.retry()
    assert.equal(loads.length, 2)
    props.sourceKey = 1
    await nextTick()
    state.refresh()
    state.refresh()
    state.handleLower(event)
    assert.equal(pulls.length, 1)
    assert.equal(loads.length, 2)
    loads[1].reject()
    await nextTick()
    assert.equal(state.status.value, 'idle')
    assert.equal(state.triggered.value, true)
    pulls[0]()
    await nextTick()
    t.mock.timers.tick(300)
    assert.equal(state.triggered.value, false)
    state.load()
    assert.equal(loads.length, 3)
    props.virtual = false
    await nextTick()
    loads[2].reject()
    assert.equal(state.refreshEnabled.value || state.canLoad.value, false)
    props.virtual = true
    props.hasMore = false
    await nextTick()
    assert.equal(state.status.value, 'complete')
    state.handleLower(event)
    assert.equal(loads.length, 3)
    state.refresh()
    unmount()
    pulls[1]()
    await nextTick()
    assert.equal(state.triggered.value, false)
})

test('List 和 RefreshScroll 使用同一刷新头，下拉不重绘列表，取消后可以立即分页', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const vibrate = t.mock.method(uni, 'vibrateShort', () => {})
    const header = await loadComponent(mioSource('shared/mio/refresh-header.uvue'), {})
    const render = compile(parse(preprocess(mioSource('shared/mio/refresh-header.uvue'))).descriptor.template.content,
        { comments: false, isCustomElement: () => true })
    for (const name of ['list', 'refresh-scroll']) {
        let loads = 0
        const { state, props } = await mount(t, name, {
            items: [0], virtual: true, refresh: async () => {}, loadMore: async () => { loads++ }
        })
        const feedback = configNode(header, { read: state.readHeader })
        mountConfigTree(t, feedback.render)
        const draw = () => renderToString(h(() => render(proxyRefs(feedback.state), [])))
        const before = vibrate.mock.callCount()
        const pull = dy => state.onPulling({ detail: { dy } })
        const lower = () => state.handleLower({ detail: {} })
        const refresh = state.refresh ?? state.onRefresh
        const rows = state.cells?.value
        assert.match(await draw(), /下拉刷新/)
        for (let dy = 1; dy <= 100; dy++) pull(dy)
        assert.match(await draw(), /松开刷新/)
        assert.equal(vibrate.mock.callCount(), before + 1)
        assert.equal(state.cells?.value, rows)
        lower()
        assert.equal(loads, 0)
        state.cancelPull()
        lower()
        assert.equal(loads, 1)
        await nextTick()
        refresh()
        assert.match(await draw(), /正在刷新/)
        await nextTick()
        assert.match(await draw(), /刷新完成/)
        t.mock.timers.tick(300)
        state.resetPull()
        props.refresh = async () => { throw new Error('模拟失败') }
        await nextTick()
        refresh()
        await nextTick()
        assert.match(await draw(), /刷新失败/)
        props.sourceKey = 'new'
        await nextTick()
        assert.match(await draw(), /下拉刷新/)
    }
})

const wxTarget = new Set(['MP-WEIXIN', 'LIST_WINDOW'])
const WxCell = await view('mio-list/parts/virtual-cell', {}, {}, wxTarget)

// 只挂载窗口中的样本，模拟微信按位置复用插槽。
function wxRows(group, rows) {
    return rows.map((row, i) => group.props.virtual
        ? h(WxCell, { index: group.state.cells.value[i].index }, () => row.render()) : row.render())
}

test('微信虚拟行只为自动缩进的图标查询宽度，换项和卸载后忽略旧回包', async t => {
    const { useSlotInset } = await import(mioSource('components/mio-list-item/slot-inset.ts', wxTarget))
    const original = uni.createSelectorQuery
    const pending = []
    uni.createSelectorQuery = () => ({
        in() { return this },
        select(name) { assert.equal(name, '.mio-list-item-icon'); return this },
        boundingClientRect() {},
        exec(callback) { pending.push(width => callback([{ width }])) }
    })
    t.after(() => {
        if (original) uni.createSelectorQuery = original
        else delete uni.createSelectorQuery
    })
    const position = ref(30), auto = ref(true), show = ref(true)
    const node = configNode({ setup: () => ({ inset: useSlotInset(ref(null), () => auto.value, () => position.value) }) })
    mountConfigTree(t, () => show.value ? node.render() : null)
    await nextTick()
    position.value++
    await nextTick()
    assert.equal(pending.length, 2)
    pending[1](36)
    pending[0](24)
    assert.equal(node.state.inset.value, 64)
    auto.value = false
    position.value++
    await nextTick()
    assert.equal(pending.length, 2)
    auto.value = true
    await nextTick()
    show.value = false
    await nextTick()
    pending[2](42)
    assert.equal(node.state.inset.value, 64)
})

test('微信虚拟窗口同位置换项重测图标，追加不重测，失败和旧响应不污染新行', async t => {
    const Group = await listView(wxTarget)
    const item = await view('mio-list-item/mio-list-item', {}, {}, wxTarget)
    let state
    const Row = { ...item, setup(props, ctx) {
        state = item.setup(props, ctx)
        return state
    } }
    const items = ref([{ id: 1 }, { id: 2, width: 20 }])
    const source = ref(0)
    const pending = []
    let fail = false
    const original = uni.createSelectorQuery
    uni.createSelectorQuery = () => ({
        in() { return this },
        select(name) {
            this.icon = name === '.mio-list-item-icon'
            if (this.icon && fail) throw new Error('图标尚未挂载')
            return this
        },
        selectAll() { return this },
        boundingClientRect() {},
        exec(fn) { if (this.icon) pending.push(width => fn([{ width }])); else fn([]) }
    })
    t.after(() => {
        if (original) uni.createSelectorQuery = original
        else delete uni.createSelectorQuery
    })
    await mountMotionView(t, () => ({
        render: () => h(Group, { virtual: true, items: items.value, sourceKey: source.value }, {
            item: ({ item, index }) => index !== 1 ? h('view') :
                h(Row, { title: String(item.id) }, { icon: () => h('view', { width: item.width }) })
        })
    }))
    await nextTick()
    pending.shift()(20)
    assert.equal(state.cellInset(), 48)
    items.value[1] = { id: 3, width: 38 }
    await nextTick()
    const stale = pending.shift()
    items.value[1] = { id: 3, width: 44 }
    await nextTick()
    pending.shift()(44)
    stale(38)
    assert.equal(state.cellInset(), 72)
    items.value.push({ id: 4 })
    await nextTick()
    assert.equal(pending.length, 0)
    fail = true
    source.value++
    await nextTick()
    assert.equal(state.cellInset(), 72)
    fail = false
    source.value++
    await nextTick()
    pending.shift()(16)
    assert.equal(state.cellInset(), 44)
})

test('微信数据行关闭按压反馈后仍跟踪项身份，换源重用同一键也撤销旧操作', async t => {
    const list = await loadComponent(mioSource('components/mio-list/mio-list.uvue', wxTarget), {}, wxTarget)
    const item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', wxTarget), {}, wxTarget)
    for (const virtual of [false, true]) {
        const rows = [configNode(item), configNode(item, { hover: false }), configNode(item)]
        const group = configNode(list, { virtual, sourceKey: 1, items: Array.from({ length: 300 }, (_, i) => i) }, {
            default: () => wxRows(group, rows), item: () => null
        })
        mountConfigTree(t, group.render)
        const second = rows[1].state
        const finish = () => { second.end(touch(0, true)); second.onClick() }
        second.start(touch(0))
        assert.ok(rows.every(row => !row.state.pressedClass.value))
        group.props.items.push(300)
        await nextTick()
        finish()
        assert.equal(rows[1].events.length, 1)
        second.start(touch(0))
        group.props.items[1] = 777
        await nextTick()
        finish()
        assert.equal(rows[1].events.length, 1)
        if (!virtual) continue
        second.start(touch(0))
        group.state.scrollToIndex(200)
        await nextTick()
        group.state.scrollToIndex(0)
        await nextTick()
        finish()
        for (const hover of [false, true]) {
            rows[1].props.hover = hover
            await nextTick()
            second.start(touch(0))
            group.props.sourceKey++
            group.props.items = [...group.props.items]
            await nextTick()
            finish()
            assert.equal(rows[1].events.length, 1)
            assert.equal(second.pressedClass.value, '')
            assert.deepEqual(rows.map(row => row.state.divider.value), [false, true, true])
        }
        second.start(touch(0))
        finish()
        assert.equal(rows[1].events.length, 2)
    }
})

test('普通插槽的自定义图标只留组间线，按压融合，滑动或抬手恢复', async t => {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    for (const target of [new Set(['WEB']), wxTarget, new Set(['APP', 'APP-IOS'])]) {
        const Group = await listView(target)
        const Row = await view('mio-list-item/mio-list-item', {}, {}, target)
        const { find } = await mountMotionView(t, () => ({
            render: () => h(Group, {}, { default: () => [
                h(Row, { title: '甲' }),
                h(Row, { title: '乙', divider: true }, { icon: () => h('icon') }),
                h(Row, { title: '丙' })
            ] })
        }))
        await nextTick()
        assert.equal(find('mio-list-item-line'), null)
        assert.equal(find('mio-list-item-slot-line'), null)
        const children = find('mio-cell-group').children
        const rows = children.filter(child => child.class?.split(' ').includes('mio-list-item'))
        const tracks = children.filter(child => child.class?.includes('mio-cell-track'))
        assert.equal(tracks.length, 2)
        assert.ok(rows[0].class.includes('mio-list-item-first'))
        assert.ok(rows[2].class.includes('mio-list-item-last'))
        const row = rows[1]
        for (const finish of ['onTouchmove', 'onTouchend', 'onTouchcancel']) {
            row.onTouchstart(touch(0))
            await nextTick()
            assert.ok(find('mio-pressed-row', row))
            assert.ok(tracks.every(track => find('mio-cell-part', track)))
            row[finish](touch(10, finish !== 'onTouchmove'))
            await nextTick()
            assert.equal(find('mio-pressed-row'), null)
            assert.ok(tracks.every(track => find('mio-cell-line', track)))
        }
    }
})

test('微信按窗口位置投影的行在换项时取消按压，追加无关内容保留本次操作', async t => {
    const list = await loadComponent(mioSource('components/mio-list/mio-list.uvue', wxTarget), {}, wxTarget)
    const item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', wxTarget), {}, wxTarget)
    for (const virtual of [false, true]) {
        const rows = [configNode(item), configNode(item), configNode(item)]
        const group = configNode(list, { virtual, items: ['甲', '乙', '丙'] }, {
            default: () => wxRows(group, rows), item: () => null
        })
        mountConfigTree(t, group.render)
        const lines = () => rows.map(row => row.state.divider.value)
        const second = rows[1].state
        second.start(touch(0))
        group.props.items.push('丁')
        await nextTick()
        assert.equal(second.press.suppressed.value, false)
        assert.deepEqual(lines(), [false, true, true])
        group.props.items.splice(1, 2, '丙', '乙')
        await nextTick()
        assert.equal(second.press.suppressed.value, true)
        assert.deepEqual(lines(), [false, true, true])
        second.end(touch(0, true))
        second.onClick()
        assert.deepEqual(rows[1].events, [])
    }
})

test('微信在非列表行与 ListItem 混排的窗口中不把登记顺序当成数据下标', async t => {
    const list = await loadComponent(mioSource('components/mio-list/mio-list.uvue', wxTarget), {}, wxTarget)
    const item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', wxTarget), {}, wxTarget)
    const row = configNode(item, { hover: false })
    const group = configNode(list, { virtual: true, items: ['标题', '甲'] }, {
        default: () => [h('view'), h(WxCell, { index: 1 }, () => row.render())], item: () => null
    })
    mountConfigTree(t, group.render)
    row.state.start(touch(0))
    group.props.items[1] = '乙'
    await nextTick()
    row.state.end(touch(0, true))
    row.state.onClick()
    assert.deepEqual(row.events, [])
})

test('微信投影行随渲染窗口复用，按住时远跳并返回会解除旧反馈和点击', async t => {
    const list = await loadComponent(mioSource('components/mio-list/mio-list.uvue', wxTarget), {}, wxTarget)
    const item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', wxTarget), {}, wxTarget)
    const rows = ['甲', '乙', '丙'].map(title => configNode(item, { title, rootClass: 'tinted' }))
    const group = configNode(list, { virtual: true, items: Array.from({ length: 10000 }, (_, i) => i) }, {
        default: () => wxRows(group, rows), item: () => null
    })
    mountConfigTree(t, group.render)
    const visible = () => rows.map(row => row.state.divider.value)
    const second = rows[1].state
    assert.deepEqual(visible(), [false, true, true])
    second.start(touch(0))
    assert.equal(second.pressedClass.value, 'mio-pressed-block')
    assert.deepEqual(visible(), [false, true, true])
    group.state.scrollToIndex(5000)
    await nextTick()
    assert.deepEqual(visible(), [true, true, true])
    assert.equal(second.pressedClass.value, '')
    group.state.scrollToIndex(0)
    await nextTick()
    assert.deepEqual(visible(), [false, true, true])
    second.end(touch(0, true))
    second.onClick()
    assert.deepEqual(rows[1].events, [])
    second.start(touch(0))
    second.end(touch(0, true))
    second.onClick()
    assert.deepEqual(rows[1].events, [['click']])
})

const { createHeightIndex } = await import(mioSource('components/mio-list/core/height-index.ts', wxTarget))
const { listRows, listLabel } = await import(mioSource('components/mio-list/core/rows.ts'))

test('字段、函数和原始值都可以作键，重复键和缺失值不产生相邻冲突，数字零有默认文本', () => {
    const data = [0, '0', 0, '', 'i2', undefined, null, {}, { key: 1 }, { id: '1' }, NaN]
    const rows = listRows({ items: data })
    assert.equal(new Set(rows.map(r => r.key)).size, data.length)
    assert.equal(listLabel({ title: 0 }), '0')
    assert.equal(listLabel(0), '0')
    assert.equal(listLabel({ title: [] }), '')
    assert.equal(listLabel('说明'), '说明')
    assert.equal(listRows({ items: [{ id: 0, key: 'old' }] })[0].key, rows[0].key)
    assert.equal(listRows({ items: [{ id: '0' }], itemKey: item => item.id })[0].key, rows[1].key)
})

test('仅非微信虚拟行消费 itemType，切回普通模式后不再订阅类型字段', async t => {
    for (const target of [undefined, new Set(['WEB']), wxTarget]) {
        if (target?.has('WEB')) {
            const old = globalThis.window
            globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) }
            t.after(() => { if (old === undefined) delete globalThis.window; else globalThis.window = old })
        }
        const calls = t.mock.fn(item => item.kind)
        const { props, state } = await mount(t, 'list', {
            items: Array.from({ length: 1000 }, (_, id) => ({ id, kind: 1 })), itemType: calls
        }, {}, {}, target)
        props.items.push({ id: 1000, kind: 2 })
        await nextTick()
        assert.equal(state.rows.value.length, 1001)
        assert.equal(calls.mock.callCount(), 0)
        props.virtual = true
        await nextTick()
        const mp = target === wxTarget
        assert.equal(state.rows.value.at(-1).type, mp ? 0 : 2)
        assert.equal(calls.mock.callCount(), mp ? 0 : 1001)
        props.virtual = false
        await nextTick()
        const ordinary = state.rows.value
        props.items[2].kind++
        await nextTick()
        assert.equal(state.rows.value, ordinary)
        assert.equal(calls.mock.callCount(), mp ? 0 : 1001)
    }
})

test('按住数据行期间，缺键或重复键的换项撤销旧点击，追加不影响已按住的行', async t => {
    const original = globalThis.window
    globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) }
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    for (const target of [undefined, new Set(['WEB']), wxTarget]) {
        const Item = await view('mio-list-item/mio-list-item', {}, {}, target)
        const List = await view('mio-list/mio-list', {}, {}, target)
        const clicks = []
        const items = reactive([{ id: 0, title: '甲' }, { id: 0, title: '乙' }, { title: '丙' }])
        const rows = new Map()
        const Row = { ...Item, setup(p, ctx) {
            const row = Item.setup(p, ctx)
            rows.set(p.title, row)
            return () => h('view')
        } }
        mountConfigTree(t, () => h(List, { items }, {
            item: ({ item }) => h(Row, { title: item.title, onClick: () => clicks.push(item.title) })
        }))
        for (const index of [1, 2]) {
            const old = rows.get(items[index].title)
            old.start(touch(0))
            items[index] = { ...items[index], title: '新' + index }
            await nextTick()
            old.end(touch(0, true))
            old.onClick()
            assert.deepEqual(clicks, [])
        }
        const first = rows.get('甲')
        first.start(touch(0))
        items.push({ title: '末项' })
        await nextTick()
        first.end(touch(0, true))
        first.onClick()
        assert.deepEqual(clicks, ['甲'])
    }
})

test('微信等高窗口首次变高、恢复、清空和换源后仍按同一条边界定位', () => {
    const sizes = createHeightIndex()
    const data = Array.from({ length: 10000 }, (_, i) => ({ key: String(i) }))
    sizes.replace(data)
    const start = 5000 * 52
    const initial = sizes.range(start, 260)
    assert.equal(sizes.indexAt(start), 5000)
    assert.equal(sizes.indexAt(start - 0.25), 4999)
    assert.equal(sizes.indexAt(-10), 0)
    assert.equal(sizes.indexAt(1e6), 9999)
    for (let i = 0; i < 3; i++) {
        assert.ok(sizes.measure(4999, 76.5))
        assert.equal(sizes.offset(5000), start + 24.5)
        assert.equal(sizes.indexAt(start), 4999)
        assert.equal(sizes.indexAt(start + 24.5), 5000)
        assert.ok(sizes.measure(4999, 52))
        assert.deepEqual(sizes.range(start, 260), initial)
    }
    sizes.replace([])
    assert.equal(sizes.indexAt(0), 0)
    sizes.replace(data)
    sizes.measure(4, 84)
    sizes.replace(data, true)
    assert.deepEqual(sizes.range(start, 260), initial)
})

test('不同高度、精确边界、重排和删除逐项对照累计高度，一万条只提交视口附近的数据', () => {
    const rows = Array.from({ length: 10000 }, (_, i) => ({ key: String(i) }))
    const sizes = createHeightIndex()
    const known = new Map()
    sizes.replace(rows)
    for (let i = 0; i < rows.length; i += 2) {
        const height = 21 + (i % 89) * 1.5
        sizes.measure(i, height)
        known.set(rows[i].key, height)
    }
    for (const height of [NaN, Infinity, -1, 0]) assert.equal(sizes.measure(0, height), false)
    const verify = data => {
        let offset = 0
        data.forEach((row, index) => {
            assert.equal(sizes.offset(index), offset)
            assert.equal(sizes.indexAt(offset), index)
            offset += known.get(row.key) ?? 52
            assert.equal(sizes.indexAt(offset - 0.25), index)
        })
        assert.equal(sizes.offset(data.length), offset)
        for (const top of [0, 240, offset * 0.43, offset - 20, offset + 800]) {
            const { start, end, before, after } = sizes.range(top, 320)
            assert.equal(before, sizes.offset(start))
            assert.equal(after, offset - sizes.offset(end))
            assert.ok(end > start && end - start < 64)
            assert.ok(before <= Math.min(offset - 320, top))
            assert.ok(offset - after >= Math.min(top + 320, offset))
        }
    }
    verify(rows)
    const reordered = [{ key: 'insert' }, ...rows.slice(0, 7985).reverse()]
    sizes.replace(reordered)
    verify(reordered)
    sizes.replace(reordered, true)
    assert.equal(sizes.offset(reordered.length), reordered.length * 52)
    sizes.replace([])
    assert.deepEqual(sizes.range(0, 320), { start: 0, end: 0, before: 0, after: 0 })
})

test('微信同轮追加、换序和头插后立即定位按新行高表执行，不再恢复旧锚点', async t => {
    const { props, state } = await mount(t, 'list', {
        items: Array.from({ length: 1000 }, (_, id) => ({ id })), virtual: true
    }, {}, {}, wxTarget)
    const check = async (key, index) => {
        assert.equal(state.scrollToKey(key), true)
        assert.equal(state.scrollTop.value, index * 52)
        await nextTick()
        await nextTick()
        assert.equal(state.scrollTop.value, index * 52)
        assert.ok(state.cells.value.some(row => row.item.id === key))
    }
    props.items.push({ id: 1000 }, { id: 1001 })
    await check(1001, 1001)
    props.items.reverse()
    await check(200, 801)
    props.items.unshift({ id: -1 })
    await check(200, 802)
    props.items.unshift({ id: -2 })
    await nextTick()
    assert.equal(state.scrollTop.value, 803 * 52)
})

test('微信只观察一处窗口高度，异步换高合并补测，同一位置替换上方高行仍锚定原项', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { useWeixinWindow } = await import(mioSource('components/mio-list/core/weixin.ts', wxTarget))
    const original = uni.createSelectorQuery
    const queries = []
    uni.createSelectorQuery = () => ({
        in(scope) { assert.equal(scope, owner.$scope); return this },
        select() { return this }, selectAll() { return this }, boundingClientRect() { return this },
        exec(fn) { queries.push(fn) }
    })
    t.after(() => { if (original) uni.createSelectorQuery = original; else delete uni.createSelectorQuery })
    const moves = [], observations = []
    let disconnected = 0
    const owner = { $nextTick: nextTick, $scope: { createIntersectionObserver() {
        return {
            relativeTo(selector) { assert.equal(selector, '.mio-list-sensor'); return this },
            observe(selector, onChange) { assert.equal(selector, '.mio-list-probe'); observations.push(onChange) },
            disconnect() { disconnected++ }
        }
    } } }
    const rows = ref(Array.from({ length: 10000 }, (_, key) => ({ key: String(key) })))
    const active = ref(true), mounted = ref(true)
    let win
    const fixture = { setup() {
        win = useWeixinWindow(owner, active, rows, 'test-', top => moves.push(top))
        win.reset(0)
        return () => h('view', [String(win.cells.value.length), String(win.probe.value)])
    } }
    mountConfigTree(t, () => mounted.value ? h(fixture) : null)
    const tick = async (ms = 0) => { t.mock.timers.tick(ms); await nextTick(); await nextTick() }
    const complete = async (firstHeight = 52) => {
        assert.equal(queries.length, 1)
        queries.shift()([{ width: 320, height: 260 }, win.cells.value.map(({ key }, index) => ({
            id: 'test-' + (win.range.value.start + index), height: key === '0' ? firstHeight : 52
        }))])
        await tick()
    }
    await tick()
    await complete()
    await complete()
    await tick(160)
    if (queries.length) await complete()
    assert.equal(observations.length, 1)
    for (let i = 0; i < 100; i++) {
        observations[0]({ intersectionRatio: 0.5 })
        win.scroll(i % 8, 520000)
    }
    await tick(1000)
    assert.equal(queries.length, 0)
    win.scroll(0)
    for (const height of [156, 52, 156]) {
        for (let i = 0; i < 10; i++) observations[0]({ intersectionRatio: height > 52 ? 1 : 0 })
        await tick(100)
        await complete(height)
        if (queries.length) await complete(height)
        assert.equal(win.offset(50), 49 * 52 + height)
    }
    win.scroll(win.offset(50) + 8)
    await tick()
    await complete()
    rows.value = [{ key: 'new' }, ...rows.value.slice(1)]
    await tick()
    assert.deepEqual(moves, [2608])
    if (queries.length) await complete()
    assert.equal(observations.length, 1)
    observations[0]({ intersectionRatio: 1 })
    active.value = false
    await tick()
    assert.equal(disconnected, 1)
    observations[0]({ intersectionRatio: 0 })
    await tick(200)
    assert.equal(queries.length, 0)
    active.value = true
    win.reset(0)
    await tick()
    assert.equal(observations.length, 2)
    mounted.value = false
    await tick()
    assert.equal(disconnected, 2)
})

test('微信批量量取可见行，头插和异步增高保持原位置，换源、切换模式和离页丢弃迟到回包', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const queries = []
    const original = uni.createSelectorQuery
    uni.createSelectorQuery = () => ({
        in() { return this }, select() { return this }, selectAll() { return this },
        boundingClientRect() { return this }, exec(fn) { queries.push(fn) }
    })
    t.after(() => { if (original) uni.createSelectorQuery = original; else delete uni.createSelectorQuery })
    // mount() 的空宿主不会订阅行窗口。这里让更新依赖与微信模板一致。
    const file = mioSource('components/mio-list/mio-list.uvue', wxTarget)
    const component = await loadComponent(file, {}, wxTarget)
    const render = compile(parse(preprocess(file, wxTarget)).descriptor.template.content, {
        comments: false, isCustomElement: tag => tag !== 'slot'
    })
    const props = reactive({
        items: Array.from({ length: 10000 }, (_, id) => ({ id })), virtual: true, sourceKey: 0
    })
    let state
    const active = ref(true)
    const list = { ...component, setup(input, ctx) {
        state = component.setup(input, ctx)
        return () => render(proxyRefs({ ...input, ...state, $slots: state.slots }), [])
    } }
    mountConfigTree(t, () => active.value ? h(list, { ...props }) : null)
    const settle = async () => { await nextTick(); await nextTick() }
    const boxes = (height, width = 375) => [
        { width, height: 260 },
        state.cells.value.map(({ index }) => ({ id: state.prefix + index, height }))
    ]
    await settle()
    assert.equal(queries.length, 1)
    assert.ok(state.cells.value.length < 36)
    queries.shift()(boxes(52))
    assert.equal(state.cells.value.length, 13)
    const range = state.range.value
    state.handleScroll({ detail: { scrollTop: 1 } })
    assert.equal(state.range.value, range)
    await settle()
    queries.shift()(boxes(52))
    await settle()
    // 同一窗口内的滚动命令、触底参数与无数据变更的请求无需重测行高。
    props.loadMore = async () => {}
    await settle()
    if (queries.length) queries.shift()(boxes(52))
    await settle()
    for (let i = 1; i <= 10; i++) {
        props.lowerThreshold = 50 + i
        await settle()
        props.scrollTop = i
        await settle()
    }
    state.load()
    await settle()
    assert.equal(queries.length, 0)
    assert.equal(state.range.value, range)
    props.scrollTop = 0
    props.rootStyle = { width: '320px' }
    await settle()
    assert.equal(queries.length, 1)
    queries.shift()(boxes(52, 320))
    await settle()
    // 反复重建等值样式不查询。原地修改和撤销仍按真实布局校准。
    for (let i = 0; i < 10; i++) {
        props.rootStyle = i % 2 ? ['width:320px'] : { width: '320px' }
        await settle()
    }
    assert.equal(queries.length, 0)
    props.rootStyle[0] = 'width: 350px'
    await settle()
    assert.equal(queries.length, 1)
    queries.shift()(boxes(52, 350))
    await settle()
    delete props.rootStyle
    await settle()
    assert.equal(queries.length, 1)
    queries.shift()(boxes(52))
    await settle()
    for (let i = 0; i < 100; i++) state.handleScroll({ detail: { scrollTop: 1, scrollHeight: 520000 } })
    t.mock.timers.tick(100)
    await settle()
    assert.equal(queries.length, 0)
    // 缺少相交监听时，内容高度变化仅触发一次窗口补测。
    for (let i = 1; i <= 20; i++) state.handleScroll({ detail: { scrollTop: 1, scrollHeight: 520000 + i } })
    t.mock.timers.tick(100)
    await settle()
    assert.equal(queries.length, 1)
    queries.shift()(boxes(52))
    assert.equal(state.scrollToKey(5000), true)
    assert.equal(state.scrollTop.value, 260000)
    assert.ok(state.cells.value.every(r => Math.abs(r.index - 5000) < 14 && r.item.id === r.index))
    props.items.unshift({ id: -1 })
    await settle()
    assert.equal(state.scrollTop.value, 260052)
    assert.equal(queries.length, 1)
    const taller = boxes(52)
    taller[1][0].height += 37
    queries.shift()(taller)
    assert.equal(state.scrollTop.value, 260089)
    assert.equal(state.range.value.before, state.range.value.start * 52)
    props.items[5001] = { id: 5000, text: '换行' }
    await settle()
    const stale = queries.shift()
    props.sourceKey = 2
    await settle()
    stale(boxes(140))
    await settle()
    assert.equal(state.scrollTop.value, 0)
    assert.equal(state.range.value.before, 0)
    assert.equal(queries.length, 1)
    queries.shift()(boxes(70, 320))
    assert.equal(state.scrollToIndex(2), true)
    assert.equal(state.scrollTop.value, 140)
    props.items = props.items.slice(0, 3)
    props.virtual = false
    await settle()
    assert.equal(state.rows.value.length, 3)
    assert.equal(state.cells.value.length, 0)
    assert.equal(queries.length, 0)
    props.virtual = true
    await settle()
    assert.equal(queries.length, 1)
    const delayed = queries.shift()
    const last = state.range.value
    active.value = false
    await settle()
    delayed(boxes(260))
    await settle()
    assert.equal(state.range.value, last)
    assert.equal(queries.length, 0)
})

test('虚拟列表按需启停请求，保留当前位置且旧结果不能结束下一次加载', async t => {
    const { state, props } = await mount(t, 'list', {
        virtual: true, items: Array.from({ length: 100 }, (_, id) => ({ id }))
    }, {}, {}, wxTarget)
    state.scrollToKey(20)
    await nextTick()
    for (let i = 0; i < 3; i++) {
        const old = Promise.withResolvers()
        const next = Promise.withResolvers()
        props.loadMore = () => old.promise
        await nextTick()
        state.load()
        assert.equal(state.status.value, 'loading')
        delete props.loadMore
        await nextTick()
        assert.equal(state.canLoad.value, false)
        assert.equal(state.status.value, 'idle')
        props.loadMore = () => next.promise
        await nextTick()
        state.load()
        old.reject(new Error('上轮请求已失效'))
        await nextTick()
        assert.equal(state.status.value, 'loading')
        next.resolve()
        await nextTick()
        assert.equal(state.status.value, 'idle')
        assert.equal(state.scrollTop.value, 20 * 52)
    }
})

test('撤掉分页回调后释放请求占用，重新启用时忽略旧失败', async t => {
    const old = Promise.withResolvers()
    const { state, props } = await mount(t, 'list', {
        virtual: true, items: [0], refresh: async () => {}, loadMore: () => old.promise
    })
    state.load()
    assert.equal(state.status.value, 'loading')
    delete props.loadMore
    await nextTick()
    assert.equal(state.refreshEnabled.value, true)
    props.loadMore = async () => {}
    await nextTick()
    old.reject(new Error('旧数据源已取消'))
    await nextTick()
    assert.equal(state.status.value, 'idle')
})

test('列表整行由 Trigger 处理轻点与长按，滚动取消，操作区独立拦截按下和点击', async t => {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
    const targets = new Set(['WEB'])
    const Group = await listView(targets)
    const Row = await view('mio-list-item/mio-list-item', {}, {}, targets)
    const Trigger = await view('mio-popover-trigger/mio-popover-trigger', { onPageHide() {}, onPageShow() {} }, {}, targets)
    const events = [], rowClicks = []
    let preview
    const popover = { open(request) { preview = request; events.push(['open', request.value]); return true }, cancel() {} }
    const { find, advance } = await mountMotionView(t, () => ({
        render: () => h(Group, {}, {
            default: () => ['群青列车', '落日邮局'].map((title, index) =>
                h(Trigger, { key: title, popover, value: index + 1, onClick: value => events.push(['click', value]) }, {
                    default: () => h(Row, { title, onClick: () => rowClicks.push(title) }, { action: () => h('switch') })
                }))
        })
    }))
    await nextTick()
    const content = find('mio-list-content')
    assert.match(content.class, /mio-list-card/)
    assert.doesNotMatch(content.class, /mio-list-clipped/)
    const rows = find('mio-cell-group').children.filter(node => node.class?.split(' ').includes('mio-popover-trigger'))
    assert.equal(rows.length, 2)
    assert.equal(find('mio-list-item-line'), null)
    assert.equal(find('mio-trigger-line'), null)
    const trigger = rows[1]
    const divider = find('mio-cell-track')
    assert.equal(divider.parent, find('mio-cell-group'))
    trigger.getBoundingClientRectAsync = async () => ({ left: 16, top: 140, width: 288, height: 64 })
    const surface = find('mio-list-item', trigger)
    assert.doesNotMatch(surface.class, /mio-list-item-grid/)
    assert.equal(surface.parent, find('mio-popover-trigger-content', trigger))
    assert.equal(surface['hover-class'], 'none')
    assert.equal(find('mio-row-flush'), null)
    for (let node = surface.parent; node.tag; node = node.parent) assert.match(node.class, /mio-overflow-visible/)
    const action = find('mio-list-item-action')
    for (const handler of ['onTouchstart', 'onMousedown', 'onClick']) {
        let stopped = false
        action[handler]({ stopPropagation() { stopped = true } })
        assert.ok(stopped)
    }
    for (const mode of ['tap', 'scroll', 'hold']) {
        surface.onTouchstart(touch(100))
        trigger.onTouchstart(touch(100))
        if (mode === 'scroll') trigger.onTouchmove(touch(120))
        if (mode !== 'tap') {
            t.mock.timers.tick(210)
            await advance(0)
            assert.equal(find('mio-trigger-row') != null, mode === 'hold')
            assert.equal(find('mio-trigger-row', rows[0]), null)
            t.mock.timers.tick(290)
        }
        await advance(0)
        surface.onTouchend(touch(100, true))
        trigger.onTouchend(touch(100, true))
        surface.onClick()
        trigger.onClick({ stopPropagation() {} })
    }
    assert.equal(preview.previewRow, true)
    preview.setHidden(true)
    await nextTick()
    assert.equal(find('mio-trigger-row'), null)
    assert.equal(find('mio-cell-track'), divider)
    preview.setHidden(false)
    await nextTick()
    assert.equal(find('mio-cell-track'), divider)
    assert.deepEqual(rowClicks, ['落日邮局'])
    assert.deepEqual(events, [['click', 2], ['open', 2]])
})
