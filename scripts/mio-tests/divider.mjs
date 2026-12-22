import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'

const Divider = await view('mio-divider/mio-divider')

/** 在同一个分割线上切换内容与插槽，保留真实模板的分支和传给 Text 的属性。 */
async function preview(t, initial = {}) {
    const props = reactive(initial)
    const slot = ref(false)
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Divider, { ...props }, slot.value ? { default: () => h('custom-label') } : undefined)
    }))
    const lines = () => find('mio-divider').children.filter(child => child.class?.includes('mio-divider-line-'))
    return { props, slot, find, lines }
}

test('Divider 纯线、空白文案和竖线均不创建文字，恢复横线后重新读取内容', async t => {
    const { props, find, lines } = await preview(t, { overflow: 'marquee' })
    for (const text of [undefined, '', ' \t\n　', '一条消息', '']) {
        props.text = text
        await nextTick()
        assert.equal(lines().length, text === '一条消息' ? 2 : 1)
        assert.equal(!!find('mio-text'), text === '一条消息')
        assert.equal(!!find('mio-divider-content'), text === '一条消息')
    }
    Object.assign(props, { text: '未读消息', vertical: true, type: 'dashed' })
    await nextTick()
    assert.equal(lines().length, 1)
    assert.match(lines()[0].class, /mio-divider-dashed-vertical/)
    assert.match(find('mio-divider').class, /mio-divider-margin-x/)
    assert.equal(find('mio-text'), null)
    props.vertical = false
    await nextTick()
    assert.equal(find('mio-text').text, '未读消息')
    assert.match(find('mio-divider').class, /mio-divider-margin-y/)
})

test('Divider 保留原文与两侧线段，三种溢出策略都交给居中的小号 Text', async t => {
    const text = ' 第一行\n第二行的内容更长一些 '
    const { props, find, lines } = await preview(t, { text })
    for (const overflow of [undefined, 'ellipsis', 'marquee', 'wrap']) {
        props.overflow = overflow
        await nextTick()
        const label = find('mio-text')
        assert.equal(label.text, text)
        assert.equal(label.overflow, overflow ?? 'wrap')
        assert.equal(label.align, 'center')
        assert.equal(label.size, 'sm')
        assert.equal(label.color, 'var(--mio-tertiary-color)')
        assert.ok('static-ellipsis' in label)
        assert.equal(lines().length, 2)
        for (const line of lines()) assert.match(line.class, /mio-divider-segment/)
    }
    for (const [position, short] of [['left', 0], ['right', 1], ['center', -1]]) {
        props.position = position
        await nextTick()
        assert.deepEqual(lines().map(line => line.class.includes('mio-divider-short')), [short === 0, short === 1])
    }
})

test('Divider 默认插槽优先于文本，竖线忽略插槽，撤销插槽恢复文字', async t => {
    const { props, slot, find, lines } = await preview(t, { text: '内置', overflow: 'marquee' })
    slot.value = true
    await nextTick()
    assert.ok(find('custom-label'))
    assert.equal(find('mio-text'), null)
    props.vertical = true
    await nextTick()
    assert.equal(find('custom-label'), null)
    assert.equal(lines().length, 1)
    props.vertical = false
    slot.value = false
    await nextTick()
    assert.equal(find('mio-text').text, '内置')
})

test('Divider 按字段继承线型与细线开关，显式 false 和逐层撤销同步更新绘制方式', async t => {
    const app = ref({ divider: { type: 'dashed', platform: { 'app-ios': { type: 'dotted' } } } })
    const local = ref({ divider: { hairline: false } })
    const item = configNode(Divider, { rootStyle: { borderColor: 'red' } })
    const sibling = configNode(Divider)
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: local.value }, item.render), sibling.render()
    ]), app)
    const { state, props } = item
    assert.ok(state.lineClasses.value.includes('mio-divider-dotted-horizontal'))
    assert.deepEqual(state.lineColorStyle.value, { borderColor: 'red' })
    assert.ok(!state.lineClasses.value.includes('mio-divider-hairline-horizontal'))
    assert.ok(sibling.state.lineClasses.value.includes('mio-divider-hairline-horizontal'))
    local.value = { divider: { type: 'solid', hairline: true } }
    await nextTick()
    assert.deepEqual(state.lineColorStyle.value, { backgroundColor: 'red' })
    Object.assign(props, { type: 'dashed', hairline: false, vertical: true })
    await nextTick()
    assert.ok(state.lineClasses.value.includes('mio-divider-dashed-vertical'))
    assert.ok(!state.lineClasses.value.includes('mio-divider-hairline-vertical'))
    assert.deepEqual(state.lineColorStyle.value, { borderColor: 'red' })
    delete props.type
    delete props.hairline
    await nextTick()
    assert.ok(state.lineClasses.value.includes('mio-divider-solid'))
    assert.ok(state.lineClasses.value.includes('mio-divider-hairline-vertical'))
    local.value = undefined
    await nextTick()
    assert.ok(state.lineClasses.value.includes('mio-divider-dotted-vertical'))
    app.value = undefined
    await nextTick()
    assert.deepEqual(state.lineColorStyle.value, { backgroundColor: 'red' })
    assert.ok(state.lineClasses.value.includes('mio-divider-hairline-vertical'))
})

test('Divider 线色支持嵌套样式和透明值，撤销后恢复主题与默认边距', async t => {
    const item = configNode(Divider, {
        rootStyle: ['border-color: red', [{ borderColor: 'blue' }, 'border-color: transparent']], noMargin: true
    })
    mountConfigTree(t, item.render)
    const { state, props } = item
    assert.deepEqual(state.lineColorStyle.value, { backgroundColor: 'transparent' })
    assert.equal(state.marginClass.value, '')
    Object.assign(props, { type: 'dashed', rootStyle: ['border-color: blue', { borderColor: 'red' }] })
    await nextTick()
    assert.deepEqual(state.lineColorStyle.value, { borderColor: 'red' })
    delete props.rootStyle
    delete props.noMargin
    await nextTick()
    assert.deepEqual(state.lineColorStyle.value, {})
    assert.equal(state.marginClass.value, 'mio-divider-margin-y')
})
