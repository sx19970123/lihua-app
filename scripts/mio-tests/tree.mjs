import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { mount } from './runtime.mjs'
import { mountMotionView, view } from './motion-view.mjs'

// 等节点提交和收起方向的 nextTick 都执行完。
async function render() {
    await nextTick()
    await nextTick()
}

function branch(key, count = 1) {
    return { key, title: key, children: Array.from({ length: count }, (_, i) => ({ key: key + i, title: key + i })) }
}

test('树收展复用标题，视口受限时只安排一次行收尾，离页后不再补帧', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const timer = t.mock.method(globalThis, 'setTimeout')
    let reads = 0
    const data = Array.from({ length: 100 }, (_, i) => branch('组' + i + '-', 9))
    for (const item of data) {
        for (const node of [item, ...item.children]) {
            Object.defineProperty(node, 'title', { get() { reads++; return node.key } })
        }
    }
    const { state, unmount } = await mount(t, 'tree', { data, defaultExpandAll: true })
    const { ctx, allStates, rows } = state
    const resized = []
    ctx.notifyResize = (...args) => resized.push(args)
    const toggle = () => state.onArrowClick(allStates.value[0])
    assert.equal(state.visibleCount.value, 1000)
    assert.equal(timer.mock.callCount(), 0)
    reads = 0
    toggle()
    await render()
    assert.equal(state.visibleCount.value, 991)
    assert.equal(state.scrollHeight.value, 210)
    assert.match(allStates.value[1].nodeCls, /collapsed-anim/)
    assert.equal(timer.mock.callCount(), 1)
    t.mock.timers.tick(260)
    await render()
    assert.equal(allStates.value[1].nodeCls, 'mio-tree-node mio-tree-node-collapsed')
    assert.equal(timer.mock.callCount(), 1)
    toggle()
    await render()
    assert.equal(state.visibleCount.value, 1000)
    assert.deepEqual(resized, [])
    assert.equal(reads, 0)
    const previous = rows.value
    for (const text of ['组', '组0', '组0-']) {
        ctx.filter.filter(text)
        await render()
        if (text === '组') assert.equal(rows.value, previous)
        if (text === '组0') assert.equal(state.visibleCount.value, 10)
    }
    assert.equal(reads, 0)
    const pending = allStates.value[1]
    const before = pending.nodeCls
    unmount()
    t.mock.timers.tick(500)
    assert.equal(pending.nodeCls, before)
    assert.deepEqual(resized, [])
})

test('树按原曲线收起，中途解除上限对齐原帧，快速反向只通知实际高度增量', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const data = [branch('a', 3), branch('b', 3)]
    const { state, props, unmount } = await mount(t, 'tree', { data, defaultExpandAll: true, maxHeight: 200 })
    const { allStates, scrollHeight, ctx } = state
    const calls = []
    ctx.notifyResize = (...args) => calls.push(args)
    const height = ms => 416 - 156 * Math.sin((ms - 16) / 180 * Math.PI / 2)
    const toggle = () => state.onArrowClick(allStates.value[0])
    toggle()
    await render()
    t.mock.timers.tick(71)
    assert.equal(scrollHeight.value, 200)
    props.maxHeight = 520
    await render()
    assert.equal(scrollHeight.value, height(64))
    assert.deepEqual(calls, [])
    t.mock.timers.tick(9)
    assert.equal(scrollHeight.value, height(80))
    assert.deepEqual(calls, [[height(80) - height(64), 0]])
    toggle()
    await render()
    assert.equal(scrollHeight.value, 416)
    assert.deepEqual(calls.at(-1), [416 - height(80), 180])
    assert.match(allStates.value[2].nodeCls, /entering/)
    t.mock.timers.tick(225)
    props.data[0].title = '更名'
    await render()
    assert.equal(allStates.value[2].nodeCls, 'mio-tree-node')
    toggle()
    await render()
    t.mock.timers.tick(16)
    assert.equal(scrollHeight.value, 416)
    t.mock.timers.tick(64)
    assert.equal(scrollHeight.value, height(80))
    const count = calls.length
    unmount()
    t.mock.timers.tick(1000)
    assert.equal(calls.length, count)
})

test('搜索保留命中项的祖先和全部后代，原地改名和重排后仍恢复各自的展开态', async t => {
    const data = [branch('根'), branch('旁')]
    data[0].children.push(branch('A甲甲'), branch('B'))
    data[1].children[0].title = '甲'
    const { state, props } = await mount(t, 'tree', { data })
    const { ctx, allStates, rows } = state
    const visible = () => allStates.value.filter(s => s.shown).map(s => s.key)
    assert.deepEqual(visible(), ['根', '旁'])
    assert.doesNotMatch(allStates.value[1].nodeCls, /anim/)
    state.onArrowClick(allStates.value[0])
    await render()
    ctx.filter.filter('甲')
    await render()
    assert.deepEqual(visible(), ['根', 'A甲甲', 'A甲甲0', '旁', '旁0'])
    assert.deepEqual(rows.value.dividers, [48, 68, 88, 48, 68])
    const hit = allStates.value[2]
    assert.deepEqual([hit.segBefore, hit.segHit, hit.segAfter], ['A', '甲', '甲'])
    const layout = rows.value
    props.data[0].children[1].title = 'B甲'
    await render()
    assert.equal(rows.value, layout)
    assert.deepEqual([hit.segBefore, hit.segHit, hit.segAfter], ['B', '甲', ''])
    props.data[1].children[0].title = '乙'
    props.data.reverse()
    await render()
    assert.deepEqual(visible(), ['根', 'A甲甲', 'A甲甲0'])
    ctx.filter.filter('')
    await render()
    assert.deepEqual(visible(), ['旁', '根', '根0', 'A甲甲', 'B'])
    assert.equal(allStates.value[4].segBefore, 'B甲')
    props.data[1].children = []
    await render()
    props.data[1].children = [branch('新')]
    await render()
    assert.deepEqual(visible(), ['旁', '根'])
})

test('Web 树复用未变化的行，选中、加载、收起及同键换项均使用最新内容和回调', async t => {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    const web = new Set(['WEB', 'TREE_RENDER'])
    const CellGroup = await view('../shared/mio/cell/cell-group', {}, {}, web)
    const Tree = await view('mio-tree/mio-tree', {}, { CellGroup }, web)
    const props = ref({ data: [branch('甲'), branch('乙')], defaultExpandAll: true })
    const selected = []
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Tree, { ...props.value, onSelect: (key, item) => selected.push([key, item.title]) })
    }))
    const nodes = find('mio-cell-group').children.filter(row => row.class === 'mio-tree-node')
    const click = find('mio-tree-hit', nodes[3]).onClick
    props.value.current = '甲0'
    await render()
    assert.ok(find('mio-tree-check', nodes[1]))
    assert.equal(find('mio-tree-hit', nodes[3]).onClick, click)
    Object.assign(props.value, { loading: true, loadingKey: '甲0' })
    await render()
    assert.equal(find('mio-tree-check', nodes[1]), null)
    assert.equal(find('mio-tree-loading', nodes[1]).paused, false)
    find('mio-tree-arrow', nodes[0]).onClick({ stopPropagation() {} })
    await render()
    assert.equal(find('mio-tree-loading', nodes[1]).paused, true)
    const item = { ...branch('乙'), title: '已替换' }
    Object.assign(props.value, { loading: false, data: [item, branch('甲')] })
    await render()
    find('mio-tree-hit', nodes[2]).onClick()
    assert.deepEqual(selected, [['乙', '已替换']])
})
