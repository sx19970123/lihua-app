import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { loadComponent, mioSource } from './runtime.mjs'

const Space = await loadComponent(mioSource('components/mio-space/mio-space.uvue'), {})
const Item = await loadComponent(mioSource('components/mio-space-item/mio-space-item.uvue'), {})

test('Web Vapor 只测一次真实 Flex 间距，只有 Grid 支持 gap 时沿用补偿', async t => {
    const { CSS, document } = globalThis
    t.after(() => {
        if (CSS === undefined) delete globalThis.CSS
        else globalThis.CSS = CSS
        if (document === undefined) delete globalThis.document
        else globalThis.document = document
    })
    globalThis.CSS = { supports: () => true }
    for (const flex of [true, false]) {
        let reads = 0, nodes = 0
        globalThis.document = {
            createElement: () => ({
                style: {}, append() {}, remove() { nodes-- },
                get clientHeight() {
                    assert.match(this.style.cssText, /display:flex/)
                    assert.equal(nodes, 1)
                    reads++
                    return flex ? 1 : 0
                }
            }),
            body: { appendChild() { nodes++ } }
        }
        const targets = new Set(['WEB', 'VUE3-VAPOR', 'gap-' + flex])
        const { resolveSpaceLayout } = await import(mioSource('shared/mio/space-context.ts', targets))
        resolveSpaceLayout(5, {})
        assert.equal(reads, 0)
        for (const gap of [8, 16, 0]) {
            const { layout } = resolveSpaceLayout(gap, { nativeGap: true })
            assert.equal(flex ? layout.columnGap : layout.marginLeft, (flex ? gap : -gap) + 'px')
        }
        assert.deepEqual([nodes, reads], [0, 1])
    }
})

for (const [platform, version, native] of [
    ['APP-IOS', 5.38, false], ['APP-IOS', 5.41, true],
    ['APP-ANDROID', 5.41, true], ['APP-HARMONY', 5.41, false], ['MP-WEIXIN', 5.41, false]
]) {
    test(platform + ' ' + version + ' Space 原生间距按基座选择，开关撤销恢复外边距', async t => {
        const targets = new Set(['VUE3-VAPOR', platform, 'version-' + version])
        if (platform.startsWith('APP-')) targets.add('APP')
        const info = t.mock.method(uni, 'getAppBaseInfo', () => ({ uniRuntimeVersionCode: version }))
        const { resolveSpaceLayout } = await import(mioSource('shared/mio/space-context.ts', targets))
        const props = { wrap: true }
        const plain = resolveSpaceLayout([10, 6], props)
        assert.deepEqual(plain.item, { marginLeft: '10px', marginTop: '6px', flexShrink: 1 })
        assert.equal(info.mock.callCount(), 0)
        props.nativeGap = true
        const first = resolveSpaceLayout([10, 6], props)
        if (native) {
            assert.deepEqual(first.layout, { columnGap: '10px', rowGap: '6px' })
            const other = resolveSpaceLayout([0, 1.5], props)
            assert.deepEqual(other.layout, { columnGap: '0px', rowGap: '1.5px' })
            assert.equal(first.item, other.item)
            assert.deepEqual(other.item, { flexShrink: 1 })
            const vertical = resolveSpaceLayout([9, 8], { ...props, direction: 'vertical' })
            assert.deepEqual(vertical.layout, { columnGap: '0px', rowGap: '8px' })
            assert.deepEqual(vertical.item, { flexShrink: 0 })
            assert.equal(info.mock.callCount(), 1)
        } else assert.deepEqual(first, plain)
        props.nativeGap = false
        assert.deepEqual(resolveSpaceLayout([10, 6], props), plain)
    })
}

/** 同时检查布局层的起始补偿和插槽子项实际收到的间距。 */
function checkGap(group, item, x, y, shrink = 0) {
    assert.deepEqual(group.state.spacing.value.layout, { marginLeft: -x + 'px', marginTop: -y + 'px' })
    assert.deepEqual(item.state.resolvedRootStyle.value, { marginLeft: x + 'px', marginTop: y + 'px', flexShrink: shrink })
}

test('Space 默认横排，六档间距、零值和小数只在需要的方向生效', async t => {
    const item = configNode(Item)
    const group = configNode(Space, {}, item.render)
    mountConfigTree(t, group.render)
    checkGap(group, item, 8, 0)
    assert.deepEqual(group.state.layoutClasses.value.filter(Boolean), [
        'mio-space-horizontal', 'mio-space-align-start', 'mio-space-justify-start'
    ])
    for (const [gap, px] of [
        ['none', 0], ['xs', 4], ['sm', 8], ['md', 12], ['lg', 16], ['xl', 20],
        [0, 0], [11, 11], [2.5, 2.5], [-1, 0], [NaN, 8], [Infinity, 8], ['unknown', 8]
    ]) {
        group.props.gap = gap
        await nextTick()
        checkGap(group, item, px, 0)
    }
})

test('间距组件换行和改方向时，保留和新插入的子项都与外侧补偿同步变化', async t => {
    const items = [configNode(Item), configNode(Item), configNode(Item)]
    const order = ref([0])
    const group = configNode(Space, {}, () => order.value.map(index => items[index].render()))
    mountConfigTree(t, group.render)
    checkGap(group, items[0], 8, 0)
    group.props.wrap = true
    order.value = [1, 0, 2]
    await nextTick()
    for (const item of items) checkGap(group, item, 8, 8, 1)
    group.props.direction = 'vertical'
    order.value = [2, 1]
    await nextTick()
    for (const index of order.value) checkGap(group, items[index], 0, 8)
    order.value = []
    await nextTick()
    group.props.gap = 0
    order.value = [0]
    await nextTick()
    checkGap(group, items[0], 0, 0)
})

test('Space 双轴间距按水平、垂直取值，方向切换清除换行和对应补偿', async t => {
    const first = configNode(Item), second = configNode(Item)
    const group = configNode(Space, { gap: [11, 'xs'], wrap: true, justify: 'around' }, () => [first.render(), second.render()])
    mountConfigTree(t, group.render)
    checkGap(group, first, 11, 4, 1)
    assert.equal(first.state.resolvedRootStyle.value, second.state.resolvedRootStyle.value)
    assert.ok(group.state.layoutClasses.value.includes('mio-space-wrap'))
    assert.ok(group.state.layoutClasses.value.includes('mio-space-justify-around'))
    group.props.gap[1] = 0
    await nextTick()
    checkGap(group, second, 11, 0, 1)
    Object.assign(group.props, { direction: 'vertical', align: 'stretch', justify: 'evenly', gap: ['md', 5.5] })
    await nextTick()
    checkGap(group, first, 0, 5.5)
    assert.deepEqual(group.state.layoutClasses.value.filter(Boolean), [
        'mio-space-vertical', 'mio-space-align-stretch', 'mio-space-justify-evenly'
    ])
    Object.assign(group.props, { direction: 'horizontal', wrap: false })
    await nextTick()
    checkGap(group, second, 12, 0)
})

test('Space 逐层覆盖与撤销，平台覆盖生效，成对间距整体替换且不影响兄弟', async t => {
    const app = ref({ space: { gap: 'xs', platform: { app: { gap: 13 }, 'app-ios': { gap: [12, 6] } } } })
    const outer = ref({ space: { gap: 'lg' } })
    const inner = ref({ space: { gap: [0, 'md'] } })
    const item = configNode(Item), siblingItem = configNode(Item)
    const group = configNode(Space, { wrap: true }, item.render)
    const sibling = configNode(Space, { wrap: true }, siblingItem.render)
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: outer.value }, () => h(Provider, { config: inner.value }, group.render)),
        sibling.render()
    ]), app)
    checkGap(group, item, 0, 12, 1)
    checkGap(sibling, siblingItem, 12, 6, 1)
    for (const gap of ['none', 0, ['none', 0]]) {
        group.props.gap = gap
        await nextTick()
        checkGap(group, item, 0, 0, 1)
    }
    const previous = item.state.resolvedRootStyle.value
    inner.value.space.gap[0] = 'xl'
    await nextTick()
    assert.equal(item.state.resolvedRootStyle.value, previous)
    delete group.props.gap
    await nextTick()
    checkGap(group, item, 20, 12, 1)
    inner.value.space.gap[1] = 2.5
    await nextTick()
    checkGap(group, item, 20, 2.5, 1)
    inner.value = undefined
    await nextTick()
    checkGap(group, item, 16, 16, 1)
    outer.value = {}
    await nextTick()
    checkGap(group, item, 12, 6, 1)
    delete app.value.space.platform['app-ios']
    await nextTick()
    checkGap(group, item, 13, 13, 1)
    app.value = undefined
    await nextTick()
    checkGap(group, item, 8, 8, 1)
    checkGap(sibling, siblingItem, 8, 8, 1)
})

test('SpaceItem 只用所属 Space 的间距，插槽内 Provider 只影响下一个 Space', async t => {
    const nested = configNode(Item)
    const inner = configNode(Space, {}, nested.render)
    const outerItem = configNode(Item, {}, inner.render)
    const local = ref({ space: { gap: 7 } })
    const outer = configNode(Space, { direction: 'vertical', gap: 'lg' },
        () => h(Provider, { config: local.value }, outerItem.render))
    const standalone = configNode(Item)
    mountConfigTree(t, () => h('view', [outer.render(), standalone.render()]), { space: { gap: 10 } })
    assert.equal(standalone.state.resolvedRootStyle.value, undefined)
    checkGap(outer, outerItem, 0, 16)
    checkGap(inner, nested, 7, 0)
    local.value = undefined
    outer.props.gap = 0
    await nextTick()
    checkGap(outer, outerItem, 0, 0)
    checkGap(inner, nested, 10, 0)
})

test('SpaceItem 等分、样式覆盖和撤销不改共享间距或其他子项', async t => {
    const a = configNode(Item, { flex: 1, rootStyle: ['padding: 3px', { flexGrow: 2 }] })
    const b = configNode(Item)
    const group = configNode(Space, { rootStyle: 'width: 60%' }, () => [a.render(), b.render()])
    mountConfigTree(t, group.render)
    assert.deepEqual(group.state.resolvedRootStyle.value, { width: '60%' })
    const base = b.state.resolvedRootStyle.value
    checkGap(group, b, 8, 0)
    assert.deepEqual(a.state.resolvedRootStyle.value, { ...base, flexGrow: 2, flexBasis: '0px', padding: '3px' })
    delete group.props.rootStyle
    delete a.props.rootStyle
    await nextTick()
    assert.deepEqual(group.state.resolvedRootStyle.value, {})
    assert.deepEqual(a.state.resolvedRootStyle.value, { ...base, flexGrow: 1, flexBasis: '0px' })
    for (const flex of [undefined, 0, -1, NaN, Infinity]) {
        a.props.flex = flex
        await nextTick()
        assert.equal(a.state.resolvedRootStyle.value, base)
        checkGap(group, a, 8, 0)
        checkGap(group, b, 8, 0)
    }
})

test('SpaceItem 按权重分宽，换行、竖排或按内容定宽时先保留内容尺寸', async t => {
    const item = configNode(Item, { flex: 2 })
    const group = configNode(Space, {}, item.render)
    mountConfigTree(t, group.render)
    for (const [direction, wrap, inline, basis] of [
        ['horizontal', false, false, '0px'],
        ['horizontal', true, false, 'auto'],
        ['vertical', false, false, 'auto'],
        ['horizontal', false, true, 'auto'],
        ['horizontal', false, false, '0px']
    ]) {
        Object.assign(group.props, { direction, wrap, inline })
        await nextTick()
        const style = item.state.resolvedRootStyle.value
        assert.equal(style.flexGrow, 2)
        assert.equal(style.flexBasis, basis)
    }
})

test('Space 单项改样式或整组切换对齐时，其他项复用原样式，撤销后恢复共享', async t => {
    const items = Array.from({ length: 24 }, () => configNode(Item))
    const group = configNode(Space, { gap: ['md', 6], wrap: true }, () => items.map(item => item.render()))
    mountConfigTree(t, group.render)
    const styles = () => items.map(item => item.state.resolvedRootStyle.value)
    const shared = styles()[0]
    assert.ok(styles().every(style => style === shared))
    items[0].props.rootStyle = { marginLeft: '1px', padding: '3px' }
    group.props.justify = 'end'
    await nextTick()
    const [first, ...others] = styles()
    assert.deepEqual(first, { ...shared, marginLeft: '1px', padding: '3px' })
    assert.ok(others.every(style => style === shared))
    checkGap(group, items[1], 12, 6, 1)
    delete items[0].props.rootStyle
    await nextTick()
    assert.ok(styles().every(style => style === shared))
})
