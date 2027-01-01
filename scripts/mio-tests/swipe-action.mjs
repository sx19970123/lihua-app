import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { listView } from './list-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const mp = new Set(['MP-WEIXIN'])
const deletion = { text: '删除', event: 'delete', type: 'danger', confirm: true, confirmText: '确认删除' }

/** 保留真实 Motion 引擎，手动推进所有在途轨道。 */
async function timer(t, targets) {
    const time = frameClock()
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts', targets))
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return { frames: time.frames, async advance(ms) { time.advance(ms); await flush() } }
}

/** 在实际入口上执行手势、点按和外部回写。 */
async function setup(t, actions, sharedTime) {
    const page = {}
    const resize = ref(0)
    const time = sharedTime ?? await timer(t, mp)
    const vm = await mount(t, 'swipe-action', { actions }, {
        useFormFactor: () => ({ events: resize }),
        getCurrentPages: () => [page], onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn }
    }, {}, mp)
    const { state, props } = vm
    const open = () => state.ctx.gear.openBy()
    const tap = (index = 0) => {
        const item = state.buttons.value.find(item => item.action === props.actions[index])
        state.onBtnTouchStart({ touches: [{ identifier: 1 }], changedTouches: [], stopPropagation() {} }, item)
        state.endActionRipple({ touches: [], changedTouches: [] })
        state.onActionClick(item)
    }
    return { ...vm, ...time, open, tap, page, resize }
}

test('SwipeAction 点按立即提交，静止 80ms 后才通知关闭并开始回位', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const row = await setup(t, both())
    row.open()
    await row.advance(400)
    row.tap(2)
    assert.deepEqual(commits(row), ['later'])
    assert.equal(row.state.guardAxis.value, '')
    await nextTick()
    t.mock.timers.tick(79)
    row.tap(2)
    assert.equal(row.state.ctx.currentX, -124)
    assert.equal(row.frames.size, 0)
    assert.deepEqual(row.events.map(([name]) => name), ['open', 'action'])
    t.mock.timers.tick(1)
    assert.deepEqual(row.events.map(([name]) => name), ['open', 'action', 'close'])
    assert.equal(row.frames.size, 1)
    assert.equal(row.state.guardAxis.value, '')
    await row.advance(260)
    assert.equal(row.state.ctx.currentX, 0)
    assert.equal(row.frames.size, 0)
    assert.equal(row.state.guardAxis.value, 'x')
})

test('SwipeAction 直点回传同一操作和 data，异步加载结束后再停留 80ms', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const row = await setup(t, [{ text: '标星', event: 'star', data: { id: 9 } }])
    row.open()
    await row.advance(400)
    const position = row.state.ctx.currentX
    assert.ok(position < 0)
    const { ctx } = row.state
    const emit = ctx.emit
    ctx.emit = (...args) => {
        emit(...args)
        if (args[0] === 'action') row.props.loading = true
    }
    row.tap()
    await nextTick()
    row.tap()
    row.state.ctx.gear.closeSelf()
    t.mock.timers.tick(1200)
    await row.advance(400)
    assert.equal(row.state.ctx.currentX, position)
    assert.equal(row.state.appearance.value[0].loading, true)
    assert.equal(row.events[1][1], row.props.actions[0])
    row.props.loading = false
    await nextTick()
    assert.equal(row.state.appearance.value[0].loading, false)
    t.mock.timers.tick(79)
    assert.equal(row.frames.size, 0)
    assert.equal(row.events.length, 2)
    t.mock.timers.tick(1)
    await row.advance(400)
    assert.equal(ctx.currentX, 0)
    assert.deepEqual(row.events, [['open', 'right'], ['action', row.props.actions[0]], ['close']])
})

test('SwipeAction 等待中可手动收起或重开，重新加载、离页与卸载取消旧计时', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const row = await setup(t, both())
    const { gear, ctx } = row.state
    row.props.motion = 'essential'
    await nextTick()
    row.open()
    row.tap(2)
    await nextTick()
    t.mock.timers.tick(40)
    gear.closeSelf()
    assert.equal(ctx.currentX, 0)
    row.open()
    row.tap(2)
    await nextTick()
    t.mock.timers.tick(40)
    assert.equal(ctx.currentX, -124)
    row.props.loading = true
    await nextTick()
    t.mock.timers.tick(20)
    row.props.loading = false
    await nextTick()
    t.mock.timers.tick(79)
    assert.equal(ctx.currentX, -124)
    t.mock.timers.tick(1)
    assert.equal(ctx.currentX, 0)
    row.open()
    row.tap(2)
    await nextTick()
    row.page.hide()
    row.page.show()
    gear.openBy('left')
    t.mock.timers.tick(80)
    assert.equal(ctx.currentX, 124)
    row.tap(0)
    await nextTick()
    row.unmount()
    const count = row.events.length
    t.mock.timers.tick(80)
    assert.equal(row.events.length, count)
    assert.equal(row.frames.size, 0)
})

test('SwipeAction 二次确认期间替换同名操作不沿用旧确认，连点确认也仅提交一次', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const row = await setup(t, [{ ...deletion, data: 1 }])
    row.open()
    await row.advance(400)
    row.tap()
    await row.advance(700)
    assert.deepEqual(row.events, [['open', 'right']])
    row.props.actions = [{ ...deletion, data: 2 }]
    await flush()
    assert.equal(row.state.ctx.currentX, 0)
    row.open()
    await row.advance(400)
    row.tap()
    await row.advance(700)
    assert.equal(row.events.filter(([name]) => name === 'action').length, 0)
    row.tap()
    row.tap()
    await flush()
    assert.equal(row.events.at(-1)[0], 'action')
    t.mock.timers.tick(80)
    assert.deepEqual(row.events, [['open', 'right'], ['close'], ['open', 'right'], ['action', row.props.actions[0]], ['close']])
})

test('侧滑仅一帧移动即可展开，轻点不重复通知，追加动作后仍完全展开', async t => {
    const vm = await setup(t, [{ ...deletion }])
    const { props, events } = vm
    const row = vm.state.ctx
    const touch = (x, end = false) => {
        const finger = { identifier: -1, screenX: x, screenY: 0 }
        return { touches: end ? [] : [finger], changedTouches: [finger], preventDefault() {} }
    }
    row.gesture.onTouchStart(touch(100))
    await vm.advance(22)
    row.gesture.onTouchMove(touch(54))
    await vm.advance(21)
    row.gesture.onTouchEnd(touch(54, true))
    await vm.advance(400)
    const initial = row.layout.value.sides[1].total
    assert.ok(initial > 0)
    assert.equal(row.currentX, -initial)
    row.gesture.onTouchStart(touch(100))
    row.gesture.onTouchEnd(touch(100, true))
    props.actions.push({ text: '置顶', event: 'pin' })
    await nextTick()
    await nextTick()
    const final = row.layout.value.sides[1].total
    assert.ok(final > initial)
    assert.equal(row.currentX, -final)
    assert.deepEqual(events, [['open', 'right']])
})

const both = () => [
    { text: '完成', event: 'done', side: 'left', fullSwipe: 'execute' },
    { text: '标星', event: 'star', side: 'left', icon: 'star' },
    { text: '延后', event: 'later' },
    { ...deletion, icon: 'trash', fullSwipe: 'execute' }
]

/** 支持负触点编号、纵滚、换向及不同手指的结束事件。 */
function touch(x, y = 0, end = false, identifier = -1) {
    const finger = { identifier, clientX: x, clientY: y }
    return { touches: end ? [] : [finger], changedTouches: [finger], preventDefault() {} }
}

function swipe(row, ...offsets) {
    const { state } = row
    state.onTouchStart(touch(0))
    for (const offset of offsets) state.onTouchMove(touch(offset))
    state.onTouchEnd(touch(offsets.at(-1), 0, true))
}

const commits = row => row.events.filter(([key]) => key === 'action').map(([, action]) => action.event)

/** 真实插槽与行节点，手势分别交给正文和外层的冒泡处理。 */
async function listParts(targets) {
    const hooks = { onPageHide() {}, onPageShow() {}, getCurrentPages: () => [{}], useFormFactor: () => ({ events: ref(0) }) }
    const collapse = await view('mio-collapse/mio-collapse', hooks, {}, targets)
    const List = await listView(targets)
    const Item = await view('mio-list-item/mio-list-item', {}, {}, targets)
    const Swipe = await view('mio-swipe-action/mio-swipe-action', hooks, { 'mio-collapse': collapse }, targets)
    return { List, Item, Swipe }
}

test('普通列表内侧滑行共用组间线，正文按压融合，横滑后线留在原位并取消点击', async t => {
    const { List, Item, Swipe } = await listParts()
    const events = [], actions = both()
    const { find } = await mountMotionView(t, () => ({
        render: () => h(List, {}, () => [1, 2, 3].map(key =>
            h(Swipe, { key, actions, motion: 'essential', onOpen: side => events.push(side) },
                () => h(Item, { title: key, icon: 'bell', onClick: () => events.push(key) }))))
    }))
    await flush()
    const grid = find('mio-cell-group')
    const tracks = () => grid.children.filter(child => child.class?.includes('mio-cell-track'))
    const lines = tracks()
    assert.equal(lines.length, 2)
    assert.equal(find('mio-swipe-line'), null)
    assert.equal(find('mio-list-item-line'), null)
    const rows = grid.children.filter(child => child.tag && find('mio-swipe-action', child))
    assert.equal(rows.length, 3)
    assert.ok(rows.every(node => node.class.includes('mio-swipe-grid')))
    assert.match(rows[0].class, /mio-swipe-first/)
    assert.match(rows[2].class, /mio-swipe-last/)
    const row = rows[1], item = find('mio-list-item', row), outer = find('mio-swipe-action', row)
    assert.doesNotMatch(row.class, /mio-swipe-first|mio-swipe-last/)
    assert.doesNotMatch(item.class, /mio-list-item-grid/)
    item.onTouchstart(touch(90))
    outer.onTouchstart(touch(90))
    await nextTick()
    assert.ok(lines.every(track => find('mio-cell-part', track)))
    item.onTouchmove(touch(50))
    outer.onTouchmove(touch(50))
    await nextTick()
    assert.equal(find('mio-pressed-row'), null)
    assert.ok(lines.every((track, i) => tracks()[i] === track && find('mio-cell-line', track)))
    assert.equal(find('mio-swipe-content', row).style.transform, 'translateX(-40px)')
    item.onTouchend(touch(50, 0, true))
    outer.onTouchend(touch(50, 0, true))
    item.onClick()
    assert.deepEqual(events, ['right'])
    item.onTouchstart(touch(90))
    await nextTick()
    assert.ok(find('mio-pressed-row', item))
    assert.equal(find('mio-cell-part'), null)
    item.onTouchend(touch(90, 0, true))
    item.onClick()
    assert.deepEqual(events, ['right', 2])
})

test('侧滑底线按实例和配置开关，跟随下一行标题缩进，兼容内层关闭顶线与自定义正文', async t => {
    const { List, Item, Swipe } = await listParts()
    const local = ref(), custom = ref(false), visible = ref(true)
    const first = configNode(Item)
    const old = configNode(Item, { divider: false, icon: 'bell' })
    const a = configNode(Swipe, { actions: [] }, first.render)
    const b = configNode(Swipe, { actions: [] }, () => custom.value ? h('view') : old.render())
    const last = configNode(Item, { dividerInset: 0 })
    const list = configNode(List, {}, () => [a.render(), visible.value && b.render(), last.render()])
    mountConfigTree(t, () => h(Provider, { config: local.value }, list.render))
    const layout = list.state.layout
    assert.equal(layout.order.value.length, 3)
    assert.equal(old.state.line, b.state.line)
    assert.deepEqual(layout.dividers.value, [52, 0])
    local.value = { swipeAction: { divider: false } }
    await nextTick()
    assert.deepEqual(layout.dividers.value, [false, false])
    a.props.divider = true
    await nextTick()
    assert.deepEqual(layout.dividers.value, [52, false])
    local.value = undefined
    delete a.props.divider
    b.props.divider = false
    old.props.dividerInset = 27
    await nextTick()
    assert.deepEqual(layout.dividers.value, [27, false])
    old.state.start(touch(90))
    assert.equal(layout.activeIndex.value, 1)
    custom.value = true
    await nextTick()
    assert.equal(layout.activeIndex.value, -1)
    assert.deepEqual(layout.dividers.value, [16, false])
    custom.value = false
    await nextTick()
    assert.deepEqual(layout.dividers.value, [27, false])
    visible.value = false
    await flush()
    assert.deepEqual(layout.dividers.value, [0])
    assert.equal(last.state.line.last, true)
})

test('单行侧滑自动省略末线，独立行和虚拟列表保留自己的底线', async t => {
    const original = uni.getElementById
    uni.getElementById = () => null
    t.after(() => { if (original) uni.getElementById = original; else delete uni.getElementById })
    const { List, Item, Swipe } = await listParts()
    const standalone = ref(true), virtual = ref(false), divider = ref()
    const body = () => h(Swipe, { actions: [], divider: divider.value }, () => h(Item, { divider: false }))
    const { find } = await mountMotionView(t, () => ({
        render: () => standalone.value ? body() : h(List, { items: ['甲'], virtual: virtual.value }, { item: body })
    }))
    assert.ok(find('mio-swipe-line'))
    divider.value = false
    await nextTick()
    assert.equal(find('mio-swipe-line'), null)
    divider.value = true
    standalone.value = false
    await flush()
    assert.equal(find('mio-swipe-line'), null)
    assert.equal(find('mio-cell-track'), null)
    assert.match(find('mio-swipe-first').class, /mio-swipe-last/)
    virtual.value = true
    await flush()
    assert.ok(find('mio-swipe-line'))
    assert.equal(find('mio-cell-group'), null)
    assert.equal(find('mio-swipe-grid'), null)
})

test('微信按住侧滑行换序时按外壳标识重定位，旧位置不再继承底线开关', async t => {
    const { List, Item, Swipe } = await listParts(mp)
    const row = configNode(Item, { icon: 'bell' })
    const details = configNode(Item, { divider: false })
    const swipe = configNode(Swipe, { actions: [], divider: false }, () => [row.render(), details.render()])
    const a = configNode(Item, { dividerInset: 0 }), b = configNode(Item, { dividerInset: 28 })
    const list = configNode(List, {}, () => [a.render(), swipe.render(), b.render()])
    mountConfigTree(t, list.render)
    await flush()
    const layout = list.state.layout
    assert.deepEqual(layout.dividers.value, [52, false])
    assert.ok(swipe.state.rowClass.value['mio-list-anchor'])
    const original = uni.createSelectorQuery
    t.after(() => { if (original) uni.createSelectorQuery = original; else delete uni.createSelectorQuery })
    uni.createSelectorQuery = () => ({
        in() { return this },
        selectAll(selector) { assert.ok(selector.endsWith('.mio-list-anchor')); return this },
        fields() {},
        exec(run) { run([[swipe, a, b].map(node => ({ dataset: { mioCell: node.state.line.id } }))]) }
    })
    row.state.start(touch(90))
    layout.sync()
    assert.equal(layout.activeIndex.value, 0)
    assert.deepEqual(layout.dividers.value, [false, 28])
    row.state.cancelTouch(touch(90, 0, true))
    assert.equal(layout.activeIndex.value, -1)
})

test('SwipeAction 圆钮和文字依次浮起，半程仍有明显缩放，回拉复现同一帧，减动只裁切', async t => {
    const row = await setup(t, both())
    const { onTouchStart, onTouchMove, onTouchCancel, buttonStyles } = row.state
    const [, , remove, later] = row.state.buttons.value
    const style = item => buttonStyles.value[item.slot]
    onTouchStart(touch(0))
    onTouchMove(touch(-34))
    const halfway = { ...style(remove) }
    assert.match(halfway.transform, /translateY\(5px\) scale\(0\.8\)/)
    assert.equal(+halfway.opacity, 0.75)
    assert.equal(+style(later).opacity, 0)
    onTouchMove(touch(-83))
    assert.equal(style(remove).transform, 'translateX(-4px)')
    assert.match(style(later).transform, /translateY\(5px\) scale\(0\.8\)/)
    onTouchMove(touch(-124))
    assert.equal(style(later).transform, 'translateX(-52px)')
    onTouchMove(touch(-34))
    assert.deepEqual(style(remove), halfway)
    assert.equal(row.frames.size, 0)
    row.props.motion = 'essential'
    await flush()
    assert.equal(style(remove).transform, 'translateX(-4px)')
    assert.equal(+style(remove).opacity, 1)
    assert.equal(row.state.ctx.currentX, -34)
    onTouchCancel()
})

test('SwipeAction 手势直接揭示，外缘固定，图标和文字不随越界延展，回拉可在松手帧取消', async t => {
    const row = await setup(t, both())
    const { ctx, onTouchStart, onTouchMove, onTouchEnd, buttonStyles, appearance } = row.state
    const [done, star, remove, later] = row.state.buttons.value
    assert.deepEqual([done, star, remove, later].map(item => item.action.event), ['done', 'star', 'delete', 'later'])
    assert.deepEqual(ctx.layout.value.sides.map(side => side.total), [124, 124])
    const style = item => buttonStyles.value[item.slot]
    onTouchStart(touch(0))
    onTouchMove(touch(-41))
    assert.ok(+style(remove).opacity > 0 && +style(remove).opacity < 1)
    assert.equal(+style(later).opacity, 0)
    onTouchMove(touch(-64))
    assert.ok(+style(later).opacity > 0 && +style(later).opacity < 1)
    onTouchMove(touch(-124))
    assert.deepEqual([style(remove).width, style(later).width], ['48px', '68px'])
    const tint = appearance.value[remove.slot].background
    onTouchMove(touch(-187))
    assert.equal(ctx.armed.value, null)
    assert.equal(style(remove).width, '111px')
    assert.equal(style(remove).transform, 'translateX(-4px)')
    assert.equal(style(later).transform, 'translateX(-115px)')
    assert.equal(row.frames.size, 0)
    onTouchMove(touch(-188))
    assert.equal(ctx.armed.value, remove)
    assert.notEqual(appearance.value[remove.slot].background, tint)
    onTouchMove(touch(-179))
    assert.equal(ctx.armed.value, remove)
    onTouchEnd(touch(-178, 0, true))
    assert.equal(ctx.armed.value, null)
    assert.deepEqual(row.events, [['open', 'right']])
    assert.equal(row.frames.size, 1)
    await row.advance(80)
    assert.ok(ctx.currentX > -178 && ctx.currentX < -124)
    await row.advance(400)
    assert.equal(ctx.currentX, -124)
    assert.equal(style(remove).width, '48px')
    assert.equal(row.frames.size, 0)
})

test('SwipeAction 全滑直达只触发一次，折返越线只震一次，松手后的合成点击无效', async t => {
    const row = await setup(t, both())
    const vibrate = t.mock.method(globalThis.uni, 'vibrateShort', () => {})
    const { state } = row
    swipe(row, -188, -178, -203)
    state.onTouchEnd(touch(-203, 0, true))
    state.onActionClick(state.buttons.value[2])
    assert.equal(vibrate.mock.callCount(), 1)
    assert.deepEqual(commits(row), ['delete'])
    assert.equal(row.events[1][1], row.props.actions[3])
    await flush()
    await row.advance(400)
    assert.equal(state.ctx.currentX, 0)
    row.props.haptic = false
    await flush()
    swipe(row, 190)
    assert.equal(vibrate.mock.callCount(), 1)
    assert.deepEqual(commits(row), ['delete', 'done'])
    await flush()
    assert.deepEqual(row.events.map(([name]) => name), ['open', 'action', 'close', 'open', 'action', 'close'])
})

test('SwipeAction 全滑确认和点按确认互相独立，进入途中和取消后不能提交', async t => {
    const row = await setup(t, [{ ...deletion, icon: 'trash', confirm: false, fullSwipe: 'confirm' }])
    const { state } = row
    swipe(row, -120)
    assert.ok(state.confirmation.value)
    assert.deepEqual(commits(row), [])
    row.tap()
    assert.deepEqual(commits(row), [])
    await row.advance(450)
    assert.ok(Math.abs(state.ctx.currentX) >= 100)
    state.onTouchStart(touch(0))
    state.onTouchEnd(touch(0, 0, true))
    await row.advance(450)
    assert.equal(state.confirmation.value, null)
    swipe(row, -120)
    await row.advance(450)
    row.tap()
    row.tap()
    await flush()
    assert.deepEqual(commits(row), ['delete'])
    await row.advance(450)
    row.open()
    await row.advance(450)
    row.tap()
    assert.deepEqual(commits(row), ['delete', 'delete'])
})

test('SwipeAction 无全滑策略、禁用外侧或只在内侧配置时均只展开，禁用项不接收点击', async t => {
    const row = await setup(t, [{ text: '已读', event: 'read', fullSwipe: 'execute' }, { ...deletion }])
    swipe(row, -450)
    await row.advance(400)
    assert.deepEqual(row.events, [['open', 'right']])
    assert.equal(row.state.ctx.currentX, -144)
    Object.assign(row.props.actions[1], { disabled: true, fullSwipe: 'execute' })
    await flush()
    row.tap(1)
    swipe(row, -180)
    await row.advance(400)
    assert.deepEqual(commits(row), [])
    assert.equal(row.state.confirmation.value, null)
    row.tap(0)
    assert.deepEqual(commits(row), ['read'])
})

test('SwipeAction 纵滚、越线取消、第二指松手、已展开行反向跨侧都不能提交', async t => {
    const row = await setup(t, both())
    const { state } = row
    state.onTouchStart(touch(0))
    state.onTouchMove(touch(1, 11))
    state.onTouchMove(touch(-204, 30))
    state.onTouchEnd(touch(-204, 30, true))
    assert.equal(state.ctx.currentX, 0)
    state.onTouchStart(touch(0))
    state.onTouchMove(touch(-219))
    state.onTouchEnd(touch(-219, 0, true, 8))
    assert.equal(state.ctx.dragTouchId, -1)
    state.onTouchCancel(touch(-219, 0, true))
    await row.advance(400)
    assert.deepEqual(row.events, [])
    row.open()
    await row.advance(400)
    swipe(row, 380)
    await row.advance(400)
    assert.deepEqual(row.events, [['open', 'right'], ['close']])
    assert.equal(state.ctx.currentX, 0)
})

test('SwipeAction 判定纵滚后不再读取横坐标，横滑到行宽上限后仍可越线和回拉', async t => {
    const row = await setup(t, both())
    const { ctx, onTouchStart, onTouchMove, onTouchEnd } = row.state
    ctx.width.value = 160
    await flush()
    onTouchStart(touch(0))
    onTouchMove(touch(1, 16))
    const scroll = touch(0, 40)
    Object.defineProperty(scroll.changedTouches[0], 'clientX', { get: assert.fail })
    onTouchMove(scroll)
    onTouchEnd(touch(0, 40, true))
    onTouchStart(touch(0))
    onTouchMove(touch(-165))
    assert.equal(ctx.currentX, -160)
    assert.equal(ctx.armed.value, null)
    const place = t.mock.method(ctx.surface, 'place')
    onTouchMove(touch(-211))
    assert.equal(ctx.armed.value.action.event, 'delete')
    onTouchMove(touch(-165))
    assert.equal(ctx.armed.value, null)
    assert.equal(place.mock.callCount(), 0)
    onTouchEnd(touch(-165, 0, true))
    await row.advance(400)
    assert.deepEqual(row.events, [['open', 'right']])
})

test('SwipeAction 次指取消且主指仍在，继续跟手；主指取消后不提交', async t => {
    const row = await setup(t, both())
    const { state } = row
    state.onTouchStart(touch(0))
    state.onTouchMove(touch(-25))
    state.onTouchCancel({ ...touch(-25), changedTouches: [] })
    state.onTouchMove(touch(-202))
    assert.ok(state.ctx.armed.value)
    state.onTouchCancel({ touches: [], changedTouches: [] })
    state.onTouchEnd(touch(-202, 0, true))
    await row.advance(410)
    assert.equal(state.ctx.currentX, 0)
    assert.deepEqual(row.events, [])
})

test('SwipeAction 按住按钮或确认时关停再展开，原指松开不保留按压、不重新确认', async t => {
    const row = await setup(t, both())
    const { state } = row
    for (const confirming of [false, true]) {
        row.open()
        await row.advance(410)
        if (confirming) {
            row.tap(3)
            await row.advance(410)
        }
        const item = state.buttons.value[confirming ? 2 : 3]
        const start = { ...touch(40), stopPropagation() {} }
        state.onBtnTouchStart(start, item)
        if (!confirming) state.onTouchStart(start)
        assert.equal(state.press.pressed.value, true)
        state.gear.closeSelf()
        row.open()
        await row.advance(410)
        assert.equal(state.press.pressed.value, false)
        state.endActionRipple(touch(40, 0, true))
        state.onActionClick(item)
        assert.equal(state.confirmation.value, null)
        assert.deepEqual(commits(row), [])
    }
    row.tap(2)
    assert.deepEqual(commits(row), ['later'])
})

test('SwipeAction 展开不足一半时反向接手，只能收起，不能触发对侧全滑', async t => {
    const row = await setup(t, both())
    for (const side of ['left', 'right']) {
        row.state.gear.openBy(side)
        await row.advance(16)
        const x = row.state.ctx.currentX
        assert.ok(Math.abs(x) > 0 && Math.abs(x) < 62)
        swipe(row, side === 'left' ? -230 : 230)
        await row.advance(400)
        assert.deepEqual(commits(row), [])
        assert.equal(row.state.ctx.currentX, 0)
    }
    assert.deepEqual(row.events, [['open', 'left'], ['close'], ['open', 'right'], ['close']])
})

test('SwipeAction 改动操作、禁用整行或隐藏页面会立即撤销全滑，停用时钟并释放互斥', async t => {
    const row = await setup(t, both())
    const { state } = row
    const change = [
        () => { row.props.actions[3].disabled = true },
        () => { row.props.actions[3] = { ...deletion, icon: 'trash', fullSwipe: 'execute', data: 'other' } },
        () => { row.props.disabled = true },
        () => { row.props.loading = true },
        () => row.page.hide()
    ]
    for (const mutate of change) {
        state.onTouchStart(touch(0))
        state.onTouchMove(touch(-192))
        assert.ok(state.ctx.armed.value)
        mutate()
        await flush()
        state.onTouchEnd(touch(-192, 0, true))
        await row.advance(400)
        assert.equal(state.ctx.currentX, 0)
        assert.equal(state.ctx.armed.value, null)
        assert.deepEqual(commits(row), [])
        row.page.show()
        row.props.actions[3].disabled = false
        row.props.disabled = false
        row.props.loading = false
        await flush()
    }
    row.open()
    assert.equal(row.frames.size, 1)
    row.page.hide()
    assert.equal(row.frames.size, 0)
    row.page.show()
    assert.equal(state.ctx.currentX, 0)
})

test('SwipeAction 动画中再抓取从当前帧接续，必要动效即时落位，卸载释放所有帧', async t => {
    const row = await setup(t, both())
    const { state } = row
    row.open()
    await row.advance(65)
    const x = state.ctx.currentX
    assert.ok(x < 0 && x > -124)
    state.onTouchStart(touch(200))
    assert.equal(row.frames.size, 1)
    state.onTouchMove(touch(185))
    assert.equal(state.ctx.currentX, x - 15)
    assert.equal(row.frames.size, 0)
    state.onTouchEnd(touch(185, 0, true))
    row.props.motion = 'essential'
    await flush()
    assert.equal(state.ctx.currentX, -124)
    assert.equal(row.frames.size, 0)
    row.tap(3)
    assert.ok(state.confirmation.value)
    assert.equal(row.frames.size, 0)
    state.gear.closeSelf()
    assert.equal(state.ctx.currentX, 0)
    row.props.motion = 'full'
    await flush()
    row.open()
    row.unmount()
    assert.equal(row.frames.size, 0)
    await state.gear.remove()
})

test('SwipeAction 删除完成依赖 collapsed，反复调用共用 Promise，卸载和离页均结算', async t => {
    const time = await timer(t, mp)
    const row = await setup(t, both(), time)
    const { gear } = row.state
    row.open()
    let count = 0
    const first = gear.remove()
    assert.equal(first, gear.remove())
    first.then(() => count++)
    await row.advance(2000)
    assert.equal(count, 0)
    assert.equal(row.frames.size, 0)
    assert.equal(row.state.removing.value, true)
    gear.removed()
    gear.removed()
    await first
    assert.equal(count, 1)
    row.unmount()
    const next = await setup(t, both(), time)
    const pending = next.state.gear.remove()
    next.unmount()
    await pending
    const hidden = await setup(t, both(), time)
    const exit = hidden.state.gear.remove()
    hidden.page.hide()
    await exit
})

test('SwipeAction 各层偏好逐项撤销，实例 false 优先，展开后继承禁用会关闭且不影响同页兄弟', async t => {
    const page = {}
    const component = await loadComponent(mioSource('components/mio-swipe-action/mio-swipe-action.uvue'), {
        getCurrentPages: () => [page], onPageHide() {}, onPageShow() {}
    })
    const child = configNode(component, { actions: both() })
    const sibling = configNode(component, { actions: both() })
    const app = ref({ haptic: false, disabled: true, swipeAction: {
        divider: true, platform: { app: { divider: false }, 'app-ios': { motion: 'essential' } }
    } })
    const local = ref()
    mountConfigTree(t, () => [h(Provider, { config: local.value }, child.render), sibling.render()], app)
    const values = ({ state }) => [state.disabled, state.divider, state.essential, state.haptic].map(x => x.value)
    const inherited = [true, false, true, false]
    assert.deepEqual(values(child), inherited)
    child.state.gear.openBy()
    assert.deepEqual(child.events, [])
    local.value = { swipeAction: { disabled: false, divider: true, motion: 'full', haptic: true } }
    await nextTick()
    assert.deepEqual(values(child), [false, true, false, true])
    Object.assign(child.props, { divider: false, motion: 'essential', haptic: false })
    await nextTick()
    assert.deepEqual(values(child), [false, false, true, false])
    assert.deepEqual(values(sibling), inherited)
    child.state.gear.openBy()
    assert.equal(child.state.ctx.currentX, -124)
    delete child.props.motion
    delete child.props.haptic
    delete child.props.divider
    await nextTick()
    assert.deepEqual(values(child), [false, true, false, true])
    local.value = undefined
    await flush()
    assert.deepEqual(values(child), inherited)
    assert.deepEqual(child.events, [['open', 'right'], ['close']])
    assert.equal(child.state.ctx.currentX, 0)
    app.value = {}
    await nextTick()
    assert.deepEqual(values(child), [false, true, false, true])
})

test('SwipeAction 量测晚到不打断手势，缺失末坐标不提交，渐变只在越线后切入', async t => {
    const gradient = 'linear-gradient(to right,#235def,#125acc)'
    const row = await setup(t, [{ ...deletion, icon: 'trash', fullSwipe: 'execute', color: gradient }])
    const { state } = row
    state.onTouchStart(touch(0))
    state.onTouchMove(touch(-80))
    assert.equal(state.appearance.value[0].image, '')
    state.ctx.width.value = 280
    await flush()
    assert.equal(state.ctx.currentX, -80)
    state.onTouchMove(touch(-135))
    assert.match(state.appearance.value[0].image, /^linear-gradient/)
    state.onTouchEnd({ changedTouches: [], touches: [] })
    await row.advance(450)
    assert.equal(state.ctx.currentX, -56)
    assert.equal(state.appearance.value[0].image, '')
    assert.deepEqual(commits(row), [])
})

test('SwipeAction 长确认随行宽收放，保留正文取消区和同一个确认目标', async t => {
    const row = await setup(t, [{ ...deletion, icon: 'trash', confirmText: '确认从该项目中移除此成员吗？' }])
    const { ctx, confirmation, buttonStyles } = row.state
    ctx.width.value = 320
    row.open()
    await row.advance(400)
    row.tap()
    await row.advance(400)
    const item = confirmation.value
    const original = ctx.currentX
    assert.ok(original < -166)
    ctx.width.value = 166
    await flush()
    assert.equal(ctx.currentX, -122)
    assert.equal(buttonStyles.value[0].width, '114px')
    assert.equal(confirmation.value, item)
    ctx.width.value = 320
    await flush()
    assert.equal(ctx.currentX, original)
    assert.deepEqual(row.events, [['open', 'right']])
    row.state.dismiss()
    await row.advance(400)
    assert.equal(ctx.currentX, 0)
    assert.deepEqual(commits(row), [])
})

test('SwipeAction 重排长按钮不丢加载和 80ms 停留，也不重复开关', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const row = await setup(t, [{ text: '同步全部联系人和本周的待办事项', event: 'sync' }])
    const { ctx, appearance } = row.state
    ctx.width.value = 320
    row.open()
    await row.advance(400)
    row.tap()
    row.props.loading = true
    await flush()
    ctx.width.value = 166
    await flush()
    assert.equal(appearance.value[0].loading, true)
    assert.ok(ctx.currentX < 0 && ctx.currentX >= -166)
    assert.equal(row.frames.size, 0)
    row.props.loading = false
    await flush()
    t.mock.timers.tick(60)
    ctx.width.value = 320
    await flush()
    assert.deepEqual(row.events.map(([key]) => key), ['open', 'action'])
    t.mock.timers.tick(20)
    await row.advance(400)
    assert.equal(ctx.currentX, 0)
    assert.deepEqual(row.events.map(([key]) => key), ['open', 'action', 'close'])
})

test('SwipeAction 对侧宽度晚到不抢手势，极窄行仍能看到两项，确认可缩到原组以内', async t => {
    const row = await setup(t, [...both(), { side: 'left', text: '同步全部联系人和本周的待办事项', event: 'sync' }])
    const { ctx, onTouchStart, onTouchMove, onTouchEnd, buttonStyles } = row.state
    onTouchStart(touch(0))
    onTouchMove(touch(-61))
    ctx.width.value = 290
    await flush()
    assert.equal(ctx.currentX, -61)
    assert.equal(ctx.dragTouchId, -1)
    onTouchEnd(touch(-61, 0, true))
    await row.advance(400)
    ctx.width.value = 99
    await flush()
    assert.ok(ctx.currentX >= -99)
    assert.ok(buttonStyles.value.slice(-2).every(style => parseFloat(style.width) >= 44))
    row.tap(3)
    await row.advance(400)
    assert.equal(ctx.currentX, -55)
    assert.equal(buttonStyles.value.at(-2).width, '47px')
    assert.deepEqual(row.events, [['open', 'right']])
})

test('SwipeAction 拖动中缩窄不能降低本次全滑门槛，下一次手势按新宽度判定', async t => {
    const row = await setup(t, [{ text: '移除全部联系人和本周的待办事项', event: 'delete', fullSwipe: 'execute' }])
    const { ctx, onTouchStart, onTouchMove, onTouchEnd } = row.state
    ctx.width.value = 360
    await flush()
    onTouchStart(touch(0))
    onTouchMove(touch(-206))
    assert.equal(ctx.armed.value, null)
    ctx.width.value = 166
    await flush()
    assert.ok(Math.abs(ctx.currentX) <= 166)
    onTouchEnd(touch(-207, 0, true))
    await row.advance(400)
    assert.deepEqual(commits(row), [])
    assert.equal(ctx.currentX, -122)
    swipe(row, -65)
    assert.deepEqual(commits(row), ['delete'])
})

test('SwipeAction 微信行宽随窗口和行样式刷新，旧测量、后台和卸载后的回调均无效', async t => {
    const previous = uni.createSelectorQuery
    t.after(() => { if (previous) uni.createSelectorQuery = previous; else delete uni.createSelectorQuery })
    const callbacks = []
    uni.createSelectorQuery = () => ({
        in() { return this },
        select() { return this },
        boundingClientRect() {},
        exec(done) { callbacks.push(width => done([{ width }])) }
    })
    const row = await setup(t, both())
    const { ctx } = row.state
    await flush()
    assert.equal(callbacks.length, 1)
    row.resize.value++
    await flush()
    assert.equal(callbacks.length, 2)
    callbacks[1](180)
    callbacks[0](360)
    assert.equal(ctx.width.value, 180)
    swipe(row, -22, -78, -99)
    await row.advance(400)
    assert.equal(callbacks.length, 2)
    row.props.rootStyle = { width: '152px' }
    await flush()
    assert.equal(callbacks.length, 3)
    row.props.rootStyle = [{ width: '152px' }]
    await flush()
    assert.equal(callbacks.length, 3)
    row.page.hide()
    row.resize.value++
    await flush()
    callbacks[2](152)
    assert.equal(ctx.width.value, 180)
    assert.equal(callbacks.length, 3)
    row.page.show()
    await flush()
    assert.equal(callbacks.length, 4)
    row.props.actions = []
    await flush()
    row.resize.value++
    await flush()
    assert.equal(callbacks.length, 4)
    row.props.actions = both()
    await flush()
    assert.equal(callbacks.length, 5)
    row.unmount()
    callbacks[4](144)
    assert.equal(ctx.width.value, 180)
})

test('SwipeAction 行宽观察随页面和操作区启停，恢复后丢弃上一轮尺寸', async t => {
    const before = globalThis.UniResizeObserver
    const live = new Set(), reports = []
    globalThis.UniResizeObserver = class {
        constructor(send) { this.send = send }
        observe() {
            live.add(this)
            reports.push(width => this.send([{ contentRect: { width } }]))
        }
        disconnect() { live.delete(this) }
    }
    t.after(() => {
        if (before) globalThis.UniResizeObserver = before
        else delete globalThis.UniResizeObserver
    })
    const hidden = ref(false), shown = ref(true), handle = ref()
    const entry = await view('mio-swipe-action/mio-swipe-action', {
        usePageHidden: () => hidden, onPageHide() {}, onPageShow() {}, getCurrentPages: () => [{}]
    })
    const actions = ref(both())
    const { find } = await mountMotionView(t, () => ({
        render: () => shown.value ? h(entry, { actions: actions.value, ref: handle, motion: 'essential' }) : null
    }))
    assert.equal(live.size, 1)
    reports[0](280)
    hidden.value = true
    await flush()
    assert.equal(live.size, 0)
    hidden.value = false
    await flush()
    assert.equal(live.size, 1)
    reports[1](320)
    reports[0](90)
    await flush()
    handle.value.open()
    assert.equal(find('mio-swipe-clip').style.width, '124px')
    actions.value = []
    await flush()
    assert.equal(live.size, 0)
    actions.value = both()
    await flush()
    assert.equal(live.size, 1)
    shown.value = false
    await flush()
    assert.equal(live.size, 0)
})

test('SwipeAction 微信转发确认触区的父层事件不会撤销确认，收起途中重开无残余', async t => {
    const row = await setup(t, both())
    const { state } = row
    row.open()
    await row.advance(350)
    row.tap(3)
    await row.advance(400)
    state.onClipTouchStart(touch(0))
    assert.ok(state.confirmation.value)
    assert.equal(state.ctx.motion.moving, false)
    state.gear.closeSelf()
    await row.advance(75)
    row.open()
    await row.advance(350)
    assert.equal(state.confirmation.value, null)
    assert.deepEqual(state.buttonStyles.value.slice(2).map(x => x.opacity), ['1', '1'])
    assert.deepEqual(commits(row), [])
})

test('SwipeAction 同一轮更新中换源并松手，旧手指不能将新操作拖过阈值', async t => {
    const row = await setup(t, both())
    const { state, props } = row
    state.onTouchStart(touch(320))
    state.onTouchMove(touch(154))
    props.actions[3] = { text: '归档', event: 'archive', icon: 'star', fullSwipe: 'execute' }
    state.onTouchEnd(touch(117, 0, true))
    await flush()
    assert.deepEqual(row.events, [])
    assert.equal(state.ctx.currentX, 0)
    assert.equal(row.frames.size, 0)
    swipe(row, -212)
    assert.deepEqual(commits(row), ['archive'])
})

test('SwipeAction 动画中切换系统减动立即落位，恢复完整动效后取消回抓沿用先前目标', async t => {
    const original = globalThis.matchMedia
    const media = Object.assign(new EventTarget(), { matches: false })
    globalThis.matchMedia = () => media
    t.after(() => {
        if (original) globalThis.matchMedia = original
        else delete globalThis.matchMedia
    })
    const row = await setup(t, both())
    const { state, props } = row
    props.motion = 'full'
    row.open()
    await row.advance(30)
    assert.equal(row.frames.size, 1)
    media.matches = true
    media.dispatchEvent(new Event('change'))
    await flush()
    assert.equal(row.frames.size, 0)
    assert.equal(state.ctx.currentX, -124)
    state.gear.closeSelf()
    assert.equal(state.ctx.currentX, 0)
    media.matches = false
    media.dispatchEvent(new Event('change'))
    await flush()
    row.open()
    await row.advance(20)
    assert.ok(state.ctx.currentX < 0 && state.ctx.currentX > -62)
    state.onTouchStart(touch(140))
    state.onTouchMove(touch(125))
    state.onTouchCancel()
    await row.advance(400)
    assert.equal(state.ctx.currentX, -124)
    assert.deepEqual(commits(row), [])
})

test('SwipeAction 普通操作拉过边缘后再抓取，从当前画面延续阻尼，手指向外时不能回跳', async t => {
    const row = await setup(t, [{ ...deletion }])
    swipe(row, -224)
    await row.advance(18)
    const before = row.state.ctx.currentX
    assert.ok(before < -100)
    row.state.onTouchStart(touch(200))
    row.state.onTouchMove(touch(192))
    const after = row.state.ctx.currentX
    assert.ok(after < before && after >= before - 8, before + ' → ' + after)
    row.state.onTouchCancel()
    await row.advance(400)
    assert.equal(row.state.ctx.currentX, -76)
    assert.deepEqual(commits(row), [])
})

test('SwipeAction 真实模板按事件绑定节点，重排和换向后只写当前侧，Collapse 退场按实际行高完成', async t => {
    const time = await timer(t)
    const hooks = { onPageHide() {}, onPageShow() {}, getCurrentPages: () => [{}] }
    const collapse = await view('mio-collapse/mio-collapse', hooks)
    const entry = await view('mio-swipe-action/mio-swipe-action', hooks, { 'mio-collapse': collapse })
    const handle = ref(), actions = ref(both())
    const { find } = await mountMotionView(t, () => ({
        render: () => h(entry, { ref: handle, actions: actions.value }, () => h('view', { class: 'row' }))
    }))
    find('mio-collapse-content').getBoundingClientRectAsync = async () => ({ width: 310, height: 74 })
    await flush()
    const clip = find('mio-swipe-clip')
    const button = event => clip.children.find(node => node.id?.endsWith('-' + event))
    handle.value.open()
    await time.advance(400)
    assert.equal(clip.style.width, '124px')
    assert.equal(find('mio-swipe-content').style.transform, 'translateX(-124px)')
    assert.equal(button('delete').style.width, '48px')
    assert.equal(button('later').style.transform, 'translateX(-52px)')
    assert.equal(button('star').style.width, undefined)
    actions.value.reverse()
    await flush()
    assert.equal(button('delete').style.transform, 'translateX(-72px)')
    assert.equal(button('later').style.transform, 'translateX(-4px)')
    handle.value.open('left')
    await time.advance(400)
    assert.equal(button('star').style.transform, 'translateX(4px)')
    assert.equal(button('done').style.transform, 'translateX(52px)')
    let removed = false
    const done = handle.value.remove().then(() => { removed = true })
    await flush()
    const shell = find('mio-collapse')
    assert.equal(shell.style.height, '74px')
    assert.equal(time.frames.size, 1)
    await time.advance(150)
    assert.ok(parseFloat(shell.style.height) > 0 && parseFloat(shell.style.height) < 74)
    assert.equal(removed, false)
    await time.advance(150)
    assert.equal(shell.style.height, '0px')
    assert.equal(time.frames.size, 0)
    assert.equal(removed, true)
    await done
})
