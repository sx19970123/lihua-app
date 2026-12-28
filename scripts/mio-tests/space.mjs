import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { loadComponent, mioSource } from './runtime.mjs'
import { view } from './motion-view.mjs'
import { readLane } from '../../laboratory/space-gap.ts'

const Space = await loadComponent(mioSource('components/mio-space/mio-space.uvue'), {})

function box(left, top = 0, width = 52, height = 28) {
    return { left, top, width, height }
}

test('Space 实验区分零间距、整体错位、像素取整和测量失败', () => {
    const row = [box(0, 0, 216), box(0), box(64), box(128)]
    assert.deepEqual(readLane(row, 'row', 12), { ok: true, detail: '12 / 12 px' })
    const flush = [row[0], box(0), box(52), box(104)]
    assert.equal(readLane(flush, 'row', 12).ok, false)
    assert.equal(readLane(flush, 'row', 0).ok, true)
    assert.equal(readLane([row[0], box(-12), box(52), box(116)], 'row', 12).ok, false)
    assert.equal(readLane([...row.slice(0, 3), box(129)], 'row', 12).ok, true)
    for (const missing of [[], [null], [box(NaN)], [box(128, 0, 52, 0)]]) {
        assert.equal(readLane([...row.slice(0, 3), ...missing], 'row', 12), null)
    }
})

test('Space 实验校验换行起点、行距、竖排和 1 ∶ 2 ∶ 1 分宽', () => {
    const wrap = [box(0, 0, 216, 62), box(0, 0, 80), box(92, 0, 80)]
    assert.deepEqual(readLane([...wrap, box(0, 34, 80)], 'wrap', 12), { ok: true, detail: '横 12 · 纵 6 px' })
    assert.equal(readLane([...wrap, box(12, 34, 80)], 'wrap', 12).ok, false)
    assert.equal(readLane([...wrap, box(0, 28, 80)], 'wrap', 12).ok, false)
    assert.equal(readLane([box(0, 0, 216, 108), box(0), box(0, 40), box(0, 80)], 'column', 12).ok, true)
    const area = box(0, 0, 216)
    assert.deepEqual(readLane([area, box(0, 0, 48), box(60, 0, 96), box(168, 0, 48)], 'weight', 12),
        { ok: true, detail: '48 / 96 / 48 px' })
    assert.equal(readLane([area, box(0, 0, 64), box(76, 0, 64), box(152, 0, 64)], 'weight', 12).ok, false)
})

function checkGap(group, x, y) {
    assert.deepEqual(group.state.spacing.value, { columnGap: x + 'px', rowGap: y + 'px' })
}

for (const [name, flags] of [
    ['Web', ['WEB']], ['Web Vapor', ['WEB', 'VUE3-VAPOR']], ['微信', ['MP-WEIXIN']],
    ...['IOS', 'ANDROID', 'HARMONY'].map(os => [os, ['APP', 'APP-' + os, 'VUE3-VAPOR']])
]) {
    test(name + ' Space 只有一个布局节点，直接排列普通节点与自定义组件', async t => {
        const group = await view('mio-space/mio-space', {}, {}, new Set(flags))
        const child = { render: () => h('tag') }
        const visible = ref(true), gap = ref([12, 6]), styled = ref(true)
        const instance = ref()
        const elements = mountConfigTree(t, () => h(group, {
            ref: instance, gap: gap.value, wrap: true, inline: true,
            rootClass: styled.value ? 'custom' : undefined,
            rootStyle: styled.value ? ['width:60%', { padding: '4px' }] : undefined
        }, () => [h('text'), visible.value ? h(child) : null]))
        const root = () => instance.value.$.subTree.props
        assert.deepEqual(elements, ['view', 'text', 'tag'])
        assert.match(root().class, /mio-space-inline/)
        assert.match(root().class, /custom/)
        assert.deepEqual(root().style, { width: '60%', padding: '4px', columnGap: '12px', rowGap: '6px' })
        styled.value = visible.value = false
        gap.value[0] = 0
        await nextTick()
        assert.doesNotMatch(root().class, /custom/)
        assert.deepEqual(root().style, { columnGap: '0px', rowGap: '6px' })
        visible.value = true
        await nextTick()
        assert.deepEqual(elements, ['view', 'text', 'tag', 'tag'])
    })
}

test('Space 默认横排，六档间距、零值和小数只在需要的方向生效', async t => {
    const group = configNode(Space, {})
    mountConfigTree(t, group.render)
    checkGap(group, 8, 0)
    assert.deepEqual(group.state.layoutClasses.value.filter(Boolean), [
        'mio-space-horizontal', 'mio-space-align-start', 'mio-space-justify-start'
    ])
    for (const [gap, px] of [
        ['none', 0], ['xs', 4], ['sm', 8], ['md', 12], ['lg', 16], ['xl', 20],
        [0, 0], [11, 11], [2.5, 2.5], [-1, 0], [NaN, 8], [Infinity, 8], ['unknown', 8]
    ]) {
        group.props.gap = gap
        await nextTick()
        checkGap(group, px, 0)
    }
})

test('Space 双轴间距按水平、垂直取值，方向切换清除换行和闲置轴间距', async t => {
    const group = configNode(Space, { gap: [11, 'xs'], wrap: true, justify: 'around' })
    mountConfigTree(t, group.render)
    checkGap(group, 11, 4)
    assert.ok(group.state.layoutClasses.value.includes('mio-space-wrap'))
    assert.ok(group.state.layoutClasses.value.includes('mio-space-justify-around'))
    group.props.gap[1] = 0
    await nextTick()
    checkGap(group, 11, 0)
    Object.assign(group.props, { direction: 'vertical', align: 'stretch', justify: 'evenly', gap: ['md', 5.5] })
    await nextTick()
    checkGap(group, 0, 5.5)
    assert.deepEqual(group.state.layoutClasses.value.filter(Boolean), [
        'mio-space-vertical', 'mio-space-align-stretch', 'mio-space-justify-evenly'
    ])
    Object.assign(group.props, { direction: 'horizontal', wrap: false })
    await nextTick()
    checkGap(group, 12, 0)
})

test('Space 逐层覆盖与撤销，平台覆盖生效，成对间距整体替换且不影响兄弟', async t => {
    const app = ref({ space: { gap: 'xs', platform: { app: { gap: 13 }, 'app-ios': { gap: [12, 6] } } } })
    const outer = ref({ space: { gap: 'lg' } })
    const inner = ref({ space: { gap: [0, 'md'] } })
    const group = configNode(Space, { wrap: true })
    const sibling = configNode(Space, { wrap: true })
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: outer.value }, () => h(Provider, { config: inner.value }, group.render)),
        sibling.render()
    ]), app)
    checkGap(group, 0, 12)
    checkGap(sibling, 12, 6)
    for (const gap of ['none', 0, ['none', 0]]) {
        group.props.gap = gap
        await nextTick()
        checkGap(group, 0, 0)
    }
    const previous = group.state.spacing.value
    inner.value.space.gap[0] = 'xl'
    await nextTick()
    assert.equal(group.state.spacing.value, previous)
    delete group.props.gap
    await nextTick()
    checkGap(group, 20, 12)
    inner.value.space.gap[1] = 2.5
    await nextTick()
    checkGap(group, 20, 2.5)
    inner.value = undefined
    await nextTick()
    checkGap(group, 16, 16)
    outer.value = {}
    await nextTick()
    checkGap(group, 12, 6)
    delete app.value.space.platform['app-ios']
    await nextTick()
    checkGap(group, 13, 13)
    app.value = undefined
    await nextTick()
    checkGap(group, 8, 8)
    checkGap(sibling, 8, 8)
})

test('嵌套 Space 独立读取最近的配置，只更新各自容器', async t => {
    const inner = configNode(Space)
    const local = ref({ space: { gap: 7 } })
    const outer = configNode(Space, { direction: 'vertical', gap: 'lg' },
        () => h(Provider, { config: local.value }, inner.render))
    mountConfigTree(t, outer.render, { space: { gap: 10 } })
    checkGap(outer, 0, 16)
    checkGap(inner, 7, 0)
    local.value = undefined
    outer.props.gap = 0
    await nextTick()
    checkGap(outer, 0, 0)
    checkGap(inner, 10, 0)
})
