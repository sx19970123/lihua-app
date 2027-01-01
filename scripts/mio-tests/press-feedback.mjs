import assert from 'node:assert/strict'
import { listView } from './list-view.mjs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const card = 'components/mio-card/parts/card-surface.uvue'
const cardProps = { active: false, essential: false, disabled: false, interactive: false, tintColor: '', selectable: false, selected: false, hover: true, overflowVisible: true }
const { MIO_HOVER_STAY_MS } = await import(mioSource('utils/mio/tokens.ts'))
const { resolveRippleColor, rippleFill, lightPalette, darkPalette } = await import(mioSource('utils/mio/components/color.ts'))
const lifecycle = { onPageHide() {}, onPageShow() {} }

// 松手时只有 changedTouches 保留起始触点。
function touch(dy = 0, ended = false) {
    const point = { identifier: 1, clientX: 20, clientY: 30 + dy }
    return { touches: ended ? [] : [point], changedTouches: [point] }
}

// 只替代原生绘制，坐标、目标选择、回退与释放执行真实的 Android 分支。
function android(t) {
    const code = `
        export function pressDrawableRipple(layer, ...args) { return layer.press(...args) }
        export function releaseDrawableRipple(layer, cancelled) { layer.release(cancelled) }
        export function expandRipple() {}
        export function fadeRipple() {}
    `
    const hooks = registerHooks({
        resolve(id, context, next) {
            return id === '@/uni_modules/mio-native-ripple'
                ? { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true }
                : next(id, context)
        }
    })
    t.after(() => hooks.deregister())
    return new Set(['APP', 'APP-ANDROID', 'PRESS_TEST'])
}

// 在组件生命周期内使用工具，验证不依赖具体组件布局的调用。
async function feedback(t, options, targets) {
    const { usePressFeedback } = await import(mioSource('utils/mio/components/press-feedback.ts', targets))
    const node = configNode({ setup: () => usePressFeedback(options) })
    mountConfigTree(t, node.render)
    return node.state
}

test('列表按压随主题切换，滑动后覆盖原生 hover 直到下次按下，关闭反馈保留点击', async t => {
    const targets = new Set(['APP', 'APP-IOS', 'ROW_TEST'])
    const { state, props, events } = await mount(t, 'list-item', {}, {}, {}, targets)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    assert.equal(state.hoverClass.value, 'mio-pressed-row')
    assert.equal(state.hoverStayTime, MIO_HOVER_STAY_MS)
    theme.isDark = true
    assert.equal(state.hoverClass.value, 'mio-pressed-row-dark')
    assert.ok(state.start(touch()))
    state.move(touch(5))
    assert.equal(state.pressedClass.value, '')
    state.move(touch(6))
    state.end(touch(6, true))
    assert.equal(state.hoverClass.value, 'mio-pressed-row-dark')
    assert.equal(state.pressedClass.value, 'mio-pressed-none')
    assert.ok(state.start(touch()))
    assert.equal(state.pressedClass.value, '')
    state.end(touch(10, true))
    assert.equal(state.pressedClass.value, 'mio-pressed-none')
    props.hover = false
    await nextTick()
    assert.equal(state.hoverClass.value, 'none')
    assert.equal(state.pressedClass.value, '')
    assert.equal(state.start(touch()), false)
    state.onClick()
    assert.deepEqual(events, [['click']])
})

test('普通、玻璃与回退卡片默认允许四个插槽溢出，关闭时只裁剪外壳', async t => {
    for (const targets of [new Set(['APP', 'APP-IOS']), android(t)]) {
        const Surface = await view('mio-card/parts/card-surface', lifecycle, {}, targets)
        const Card = await view('mio-card/mio-card', {}, { 'card-surface': Surface }, targets)
        const glass = ref(false)
        const overflowVisible = ref()
        const slots = { cover: () => h('cover-image'), default: () => h('body-control'), title: () => h('title-control'),
            extra: () => h('extra-control'), footer: () => h('footer-control') }
        const { find } = await mountMotionView(t, () => ({
            render: () => h(Card, { hover: true, glass: { enabled: glass.value }, overflowVisible: overflowVisible.value }, slots)
        }))
        for (const enabled of [false, true, false]) {
            glass.value = enabled
            await nextTick()
            const native = enabled && targets.has('APP-IOS')
            assert.equal(!!find('glass-effect-view'), native)
            const outer = find('mio-card-shell')
            const shell = find('mio-card-body').parent
            assert.equal(shell, native ? find('glass-effect-view') : outer)
            const layer = find('mio-card-feedback')
            assert.equal(layer.parent, shell)
            const cover = find('cover-image').parent
            assert.equal(cover.parent, shell)
            assert.ok(shell.children.indexOf(cover) < shell.children.indexOf(layer))
            assert.ok(shell.children.indexOf(layer) < shell.children.indexOf(find('mio-card-header')))
            outer.onTouchstart(touch())
            await nextTick()
            assert.equal(find('mio-card-feedback'), layer)
            assert.match(layer.class, /mio-pressed-block/)
            for (const name of ['title', 'extra', 'body', 'footer']) {
                let node = find(name + '-control').parent
                while (node.tag) {
                    assert.ok(node.class.split(' ').includes('mio-overflow-visible'), node.class)
                    node = node.parent
                }
            }
            outer.onTouchend(touch(0, true))
            overflowVisible.value = false
            await nextTick()
            assert.equal(find('mio-card-shell'), outer)
            assert.match(outer.class, /mio-card-clipped/)
            assert.doesNotMatch(outer.class, /mio-overflow-visible/)
            assert.match(find('mio-card-extra').class, /mio-overflow-visible/)
            if (native) assert.match(shell.class, /mio-overflow-visible/)
            overflowVisible.value = undefined
            await nextTick()
            assert.match(outer.class, /mio-overflow-visible/)
            assert.doesNotMatch(outer.class, /mio-card-clipped/)
        }
    }
})

test('卡片单独裁剪按压层，切换和撤销外壳样式时只跟随圆角', async t => {
    const { state, props } = await mount(t, card, { ...cardProps }, lifecycle, {}, android(t))
    props.rootStyle = ['border-radius:13px;overflow:visible', { backgroundColor: '#fff', borderTopRightRadius: '5px' }]
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, { 'border-radius': '13px', borderTopRightRadius: '5px' })
    props.rootStyle = { overflow: 'hidden' }
    props.rootClass = 'rounded'
    let reads = 0
    state.shell.value = { style: { getPropertyValue(key) {
        reads++
        return key === 'border-radius' ? '8px' : ''
    } } }
    await nextTick()
    assert.equal(reads, 0)
    state.start(touch())
    state.move(touch(4))
    state.end(touch(4, true))
    assert.equal(reads, 1)
    assert.equal(state.feedbackStyle.value.borderRadius, '8px')
    assert.equal(state.resolvedRootStyle.value.overflow, 'hidden')
    props.rootStyle = undefined
    props.rootClass = ''
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, {})
    assert.deepEqual(state.resolvedRootStyle.value, {})
})

test('卡片移开后恢复自身底色，切换玻璃、主题或禁用都会结束按压', async t => {
    const targets = new Set(['APP', 'APP-IOS', 'CARD_TEST'])
    const { state, props } = await mount(t, card, { ...cardProps }, lifecycle, {}, targets)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    assert.ok(state.start(touch()))
    assert.equal(state.pressedClass.value, 'mio-pressed-block')
    state.move(touch(6))
    assert.equal(state.pressedClass.value, '')
    state.end(touch(6, true))
    for (const change of [() => { theme.isDark = true }, () => { props.active = true }, () => { props.hover = false }]) {
        assert.ok(state.start(touch()))
        assert.equal(state.pressedClass.value, theme.isDark ? 'mio-pressed-block-dark' : 'mio-pressed-block')
        change()
        await nextTick()
        assert.equal(state.pressedClass.value, '')
    }
    assert.equal(state.start(touch()), false)
})

test('Android CellGroup 默认保留分割线，PressCell 使用系统波纹，拖动接管立即释放', async t => {
    const targets = android(t)
    const group = await mount(t, 'shared/mio/cell/cell-group.uvue', { count: 3, activeIndex: 1 }, {}, {}, targets)
    assert.equal(group.state.mode.value, 'keep')
    assert.deepEqual(Object.keys(group.state.feedback), [])
    const { state, events } = await mount(t, 'shared/mio/cell/press-cell.uvue', {}, {}, {}, targets)
    const calls = []
    state.rippleEl.value = { press(x, y) { calls.push([x, y]); return true }, release(cancelled) { calls.push(cancelled) } }
    state.press.start(touch())
    state.press.reuse()
    state.onClick()
    assert.deepEqual(calls, [[20, 30], true])
    assert.deepEqual(events, [])
})

test('Android 行和卡片只发送热点与系统 ARGB，取消、正常松手和卸载各释放一次', async t => {
    const targets = android(t)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    const calls = []
    const layer = { press(...args) { calls.push(args); return true }, release(cancelled) { calls.push(cancelled) } }
    const row = await mount(t, 'list-item', {}, {}, {}, targets)
    row.state.rippleEl.value = layer
    assert.equal(row.state.hoverClass.value, 'none')
    assert.ok(row.state.start(touch()))
    assert.equal(row.state.pressedClass.value, '')
    assert.deepEqual(row.state.waves.value, [])
    const second = { ...touch().touches[0], identifier: 2 }
    assert.equal(row.state.start({ touches: [...touch().touches, second], changedTouches: [second] }), false)
    row.state.end(touch(0, true))
    row.unmount()
    theme.isDark = true
    const block = await mount(t, card, { ...cardProps }, lifecycle, {}, targets)
    block.state.rippleEl.value = layer
    assert.ok(block.state.start(touch()))
    block.state.end(touch(0, true))
    assert.ok(block.state.start(touch()))
    block.unmount()
    theme.isDark = false
    assert.deepEqual(calls, [
        [20, 30, '#33000000'], true, [20, 30, '#33ffffff'], false, [20, 30, '#33ffffff'], true
    ])
})

test('Android 卡片动态切到必要动效会中断系统波纹，后续只使用即时底色', async t => {
    const { state, props, events } = await mount(t, card, { ...cardProps }, lifecycle, {}, android(t))
    const calls = []
    state.rippleEl.value = {
        press() { calls.push('press'); return true },
        release(cancel) { calls.push(cancel ? 'cancel' : 'release') }
    }
    state.start(touch())
    assert.equal(state.pressedClass.value, '')
    props.essential = true
    await nextTick()
    state.onClick()
    assert.deepEqual(events, [])
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-block')
    state.end(touch(0, true))
    state.onClick()
    assert.deepEqual(events, [['click']])
    props.essential = false
    await nextTick()
    state.start(touch())
    state.end(touch(0, true))
    assert.deepEqual(calls, ['press', 'cancel', 'press', 'release'])
})

test('Android 必要动效不申请波纹，开启后回收立即释放系统触点', async t => {
    let recycle
    const target = android(t)
    const { state, props } = await mount(t, 'list-item', { motion: 'essential' }, {
        onRecycle: fn => { recycle = fn }
    }, {}, target)
    const calls = []
    state.rippleEl.value = { press() { calls.push('press'); return true }, release(cancelled) { calls.push(cancelled) } }
    state.start(touch(0))
    assert.match(state.pressedClass.value, /^mio-pressed-row/)
    state.end(touch(0, true))
    assert.deepEqual(calls, [])
    props.motion = 'full'
    await nextTick()
    state.start(touch(0))
    recycle()
    assert.deepEqual(calls, ['press', true])
})

// 两行都显示顶线，分别对应第一行的上下边界。
async function androidList(t, props = {}) {
    const targets = android(t)
    const hooks = []
    const List = await loadComponent(mioSource('components/mio-list/mio-list.uvue', targets), {}, targets)
    const Item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', targets), {
        onRecycle: reset => hooks.push(reset)
    }, targets)
    const first = configNode(Item, { divider: true })
    const second = configNode(Item)
    const group = configNode(List, props, { default: () => [first.render(), second.render()], item: () => null })
    mountConfigTree(t, () => h('view', [group.render()]))
    const lines = () => [first, second].map(row => row.state.divider.value)
    return { first, second, group, hooks, lines }
}

test('Android 原生波纹保留上下分隔线，回收和正常松手各释放一次', async t => {
    const { first, hooks, lines, group } = await androidList(t)
    const calls = []
    first.state.rippleEl.value = { press: () => true, release: cancel => calls.push(cancel) }
    first.state.start(touch())
    assert.equal(first.state.pressedClass.value, '')
    assert.deepEqual(lines(), [true, true])
    assert.equal(group.state.activeIndex.value, -1)
    assert.deepEqual(group.state.cellDividers.value, [16])
    assert.equal(first.state.localDivider.value, true)
    hooks[1]()
    assert.deepEqual(lines(), [true, true])
    hooks[0]()
    assert.deepEqual(lines(), [true, true])
    first.state.start(touch())
    assert.deepEqual(lines(), [true, true])
    first.state.end(touch(0, true))
    assert.deepEqual(lines(), [true, true])
    assert.deepEqual(calls, [true, false])
})

test('Android 侧滑行复用正文波纹，横滑接管只释放一次，不提交正文点击或改变相邻线', async t => {
    const targets = android(t)
    const List = await listView(targets)
    const Item = await view('mio-list-item/mio-list-item', {}, {}, targets)
    const Swipe = await view('mio-swipe-action/mio-swipe-action', { ...lifecycle, getCurrentPages: () => [] }, {}, targets)
    const row = configNode(Item, { icon: 'bell' })
    const swipe = configNode(Swipe, { actions: [{ text: '标记', event: 'mark' }], motion: 'essential' }, row.render)
    const list = configNode(List, {}, () => [h(Item), swipe.render(), h(Item)])
    mountConfigTree(t, list.render)
    const edges = list.state.cellDividers.value
    assert.deepEqual(edges, [52, 16])
    const releases = []
    row.state.rippleEl.value = { press: () => true, release: cancel => releases.push(cancel) }
    row.state.start(touch())
    swipe.state.onTouchStart(touch())
    assert.equal(row.state.pressedClass.value, '')
    assert.equal(list.state.activeIndex.value, -1)
    const drag = touch()
    drag.touches[0].clientX = 5
    drag.preventDefault = () => {}
    swipe.state.onTouchMove(drag)
    row.state.move(drag)
    swipe.state.onTouchCancel()
    row.state.onClick()
    assert.deepEqual(row.events, [])
    assert.deepEqual(releases, [true])
    assert.equal(list.state.cellDividers.value, edges)
    row.state.start(touch())
    row.state.end(touch(0, true))
    row.state.onClick()
    assert.deepEqual(releases, [true, false])
    assert.deepEqual(row.events, [['click']])
})

test('Android 自绘波纹和底色回退都保留分隔线，回退时使用普通行色', async t => {
    const { first: { state }, lines } = await androidList(t)
    state.rippleEl.value = { press: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 52 }) }
    state.start(touch())
    assert.deepEqual(lines(), [true, true])
    assert.equal(state.waves.value.length, 1)
    assert.equal(state.waves.value[0].color, '#000000')
    assert.equal(state.waves.value[0].opacity, 0.2)
    assert.equal(state.waves.value[0].style, 'left:-66px;top:-56px;width:172px;height:172px')
    assert.equal(state.pressedClass.value, '')
    state.move(touch(6))
    assert.equal(state.waves.value.length, 0)
    assert.deepEqual(lines(), [true, true])
    state.end(touch(6, true))
    state.rippleEl.value = null
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-row')
    assert.equal(state.lineColor.value, 'mio-row-solid')
    assert.deepEqual(lines(), [true, true])
    state.end(touch(0, true))
    assert.equal(state.pressedClass.value, '')
    assert.deepEqual(lines(), [true, true])
})

test('Android 必要动效的底色与相邻行的波纹各自独立，保留两条顶线', async t => {
    const { first, second, lines } = await androidList(t)
    first.props.motion = 'essential'
    first.props.rootStyle = { backgroundColor: '#fff' }
    await nextTick()
    second.state.rippleEl.value = { press: () => true, release() {} }
    first.state.start(touch())
    assert.equal(first.state.pressedClass.value, 'mio-pressed-block')
    assert.deepEqual(lines(), [true, true])
    second.state.start(touch())
    assert.equal(second.state.pressedClass.value, '')
    assert.deepEqual(lines(), [true, true])
    first.state.cancelTouch(touch(0, true))
    assert.equal(first.state.pressedClass.value, '')
    assert.deepEqual(lines(), [true, true])
    second.state.end(touch(0, true))
})

test('Android 虚拟行波纹不查询邻行，换源时仍能取消旧触点', async t => {
    const { first, group, lines } = await androidList(t, { items: [1, 2], virtual: true, sourceKey: 'a' })
    const calls = []
    let reads = 0
    first.state.row.value = { get nextElementSibling() { reads++; return null } }
    first.state.rippleEl.value = { press: () => true, release: cancel => calls.push(cancel) }
    first.state.start(touch())
    assert.deepEqual(lines(), [true, true])
    assert.equal(reads, 0)
    group.props.sourceKey = 'b'
    await nextTick()
    first.state.end(touch(0, true))
    first.state.onClick()
    assert.deepEqual(calls, [true])
    assert.deepEqual(first.events, [])
})

test('Android 自定义颜色和透明度只覆盖外观，文字子操作只追踪按压', async t => {
    const targets = android(t)
    const calls = []
    const layer = { press(...args) { calls.push(args); return true }, release() { calls.push('release') } }
    const press = await feedback(t, { type: 'surface', color: '#123', opacity: 0.56 }, targets)
    press.rippleEl.value = layer
    press.start(touch(), false)
    assert.equal(press.pressed.value, true)
    press.end(touch(0, true))
    press.start(touch())
    assert.equal(press.pressed.value, false)
    press.cancelTouch(touch(0, true))
    assert.deepEqual(calls, [[20, 30, '#8f112233'], 'release'])
})

test('App 用容器的像素倍率一次对齐半像素，切换底色与按压不重复读取窗口', async t => {
    const original = uni.getWindowInfo
    t.after(() => {
        if (original === undefined) delete uni.getWindowInfo
        else uni.getWindowInfo = original
    })
    for (const [ratio, width] of [[1, 1], [2, 0.5], [3, 2 / 3], [4, 0.5], [2.625, 1 / 2.625], [0, undefined]]) {
        const info = t.mock.fn(() => ({ pixelRatio: ratio }))
        uni.getWindowInfo = info
        const list = await mount(t, 'list', { rootStyle: 'padding:8px' })
        const tree = await mount(t, 'tree', { data: [{ key: 'a', title: 'A' }] })
        for (const { state, props } of [list, tree]) {
            const size = () => state === tree.state ? state.thickness + 'px' : state.resolvedRootStyle.value['--mio-hairline-size']
            const expected = width == null ? (state === tree.state ? '1px' : undefined) : width + 'px'
            assert.equal(size(), expected)
            props.rootStyle = { backgroundColor: '#222' }
            await nextTick()
            assert.equal(state.resolvedRootStyle.value.backgroundColor, '#222')
            assert.equal(size(), expected)
        }
        tree.state.onRowTouchStart(touch(), 'a')
        tree.state.end(touch(0, true))
        assert.equal(info.mock.callCount(), 2)
    }
})

test('原生 hover 只填充本行，禁用立即清理触点，再启用后须重新按下', async t => {
    const targets = new Set(['MP-WEIXIN', 'ROW_EDGES'])
    const { useRowPress } = await import(mioSource('utils/mio/components/row-press.ts', targets))
    const disabled = ref(false)
    const tracking = []
    const node = configNode({ setup: () => useRowPress({
        disabled: () => disabled.value, track: cancel => tracking.push(!!cancel)
    }) })
    mountConfigTree(t, node.render)
    const row = node.state
    assert.equal(row.hoverClass.value, 'mio-pressed-row')
    assert.equal(row.overlay.value, false)
    row.start(touch())
    disabled.value = true
    assert.equal(row.hoverClass.value, 'none')
    assert.equal(row.pressed.value, false)
    await nextTick()
    assert.deepEqual(tracking, [true, false])
    disabled.value = false
    row.end(touch(0, true))
    assert.equal(row.canClick(), false)
    assert.equal(row.hoverClass.value, 'mio-pressed-row')
    row.start(touch())
    row.end(touch(0, true))
    assert.equal(row.canClick(), true)
})

test('透明列表按住时开关本行顶线，整行高亮保持到松手', async t => {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    for (const targets of [new Set(['APP', 'APP-IOS']), android(t), new Set(['APP', 'APP-HARMONY']),
        new Set(['WEB']), new Set(['MP-WEIXIN'])]) {
        const List = await listView(targets)
        const Item = await view('mio-list-item/mio-list-item', {}, {}, targets)
        const divider = ref(true)
        const { find } = await mountMotionView(t, () => ({
            render: () => h(List, { variant: 'transparent' }, () =>
                h(Item, { title: '设置', motion: 'essential', divider: divider.value }))
        }))
        const row = find('mio-list-item')
        row.onTouchstart(touch())
        await nextTick()
        const layer = find('mio-list-item-feedback')
        assert.ok(layer.class.includes('mio-pressed-block'))
        const active = layer.class
        for (const enabled of [false, true]) {
            divider.value = enabled
            await nextTick()
            assert.equal(!!find('mio-list-item-line'), enabled)
            assert.equal(find('mio-list-item-feedback'), layer)
            assert.equal(layer.class, active)
        }
        row.onTouchend(touch(0, true))
        await nextTick()
        assert.equal(find('mio-pressed-block'), null)
    }
})

const treeRows = [
    { key: 'a', title: '父行', children: [{ key: 'b', title: '子行' }] },
    { key: 'c', title: '末行' }
]

async function treeView(targets) {
    const CellGroup = await view('../shared/mio/cell/cell-group', {}, {}, targets)
    return view('mio-tree/mio-tree', {}, { CellGroup }, targets)
}

test('树按可见顺序隐藏相邻线，折叠与过滤保持常驻节点和命中行身份', async t => {
    const Tree = await treeView()
    const tree = ref()
    const selected = []
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Tree, { ref: tree, data: treeRows, defaultExpandAll: true, onSelect: key => selected.push(key) })
    }))
    const children = find('mio-cell-group').children
    const nodes = children.filter(node => node.class?.split(' ').includes('mio-tree-node'))
    const hits = nodes.map(node => find('mio-tree-hit', node))
    const layers = nodes.map(node => find('mio-tree-feedback', node))
    const tracks = () => children.filter(node => node.class?.includes('mio-cell-track'))
    const visible = () => tracks().map(line => !find('mio-cell-hidden', line))
    const active = () => layers.map(layer => layer.class.includes('mio-pressed-row'))
    assert.equal(nodes.length, 3)
    assert.deepEqual(visible(), [true, true])
    const lines = tracks()
    hits[0].onTouchstart(touch())
    await nextTick()
    assert.deepEqual(active(), [true, false, false])
    assert.deepEqual(visible(), [false, true])
    hits[0].onTouchend(touch(0, true))
    hits[1].onTouchstart(touch())
    await nextTick()
    assert.deepEqual(active(), [false, true, false])
    assert.deepEqual(visible(), [false, false])
    hits[1].onTouchmove(touch(6))
    hits[1].onTouchend(touch(0, true))
    hits[1].onClick()
    await nextTick()
    assert.deepEqual(selected, [])
    assert.deepEqual(active(), [false, false, false])
    assert.deepEqual(visible(), [true, true])
    assert.ok(lines.every((line, index) => tracks()[index] === line))
    hits[1].onTouchstart(touch())
    find('mio-tree-arrow', hits[0]).onClick({ stopPropagation() {} })
    await nextTick()
    assert.deepEqual(visible(), [true])
    assert.deepEqual(active(), [false, false, false])
    assert.match(nodes[1].class, /collapsed-anim/)
    hits[2].onTouchstart(touch())
    await nextTick()
    assert.deepEqual(visible(), [false])
    tree.value.filter('末行')
    await nextTick()
    assert.deepEqual(visible(), [])
    assert.deepEqual(active(), [false, false, true])
    hits[2].onTouchend(touch(0, true))
    hits[2].onClick()
    assert.deepEqual(selected, ['c'])
    tree.value.filter('无匹配')
    await nextTick()
    assert.deepEqual(visible(), [])
    tree.value.filter('')
    await nextTick()
    assert.deepEqual(visible(), [true])
    assert.ok(nodes.every(node => children.includes(node)))
})

test('树的层级缩进与常驻轨道分开计算，快速反向、换序与移除保持正确边界', async t => {
    const targets = new Set(['APP', 'APP-HARMONY', 'TREE'])
    const data = [...treeRows, { key: 'd', title: '尾行' }]
    const { state, props, unmount } = await mount(t, 'tree', { data }, {}, {}, targets)
    const { rows, activeIndex, allStates } = state
    const layout = () => [rows.value.positions, rows.value.dividers]
    assert.deepEqual(layout(), [[0, 2, 3], [48, 48, 48]])
    const grid = await mount(t, 'shared/mio/cell/cell-group.uvue', {
        count: 3, rowPositions: rows.value.positions, dividers: rows.value.dividers, mode: 'hide', activeIndex: 1
    }, {}, {}, targets)
    assert.deepEqual(grid.state.edges.value.map(e => e.style.gridRowStart), ['2', '5'])
    assert.deepEqual(Object.keys(grid.state.feedback), ['0', '1'])
    state.onRowTouchStart(touch(), 'c')
    assert.equal(activeIndex.value, 1)
    for (const open of [true, false, true]) {
        state.onArrowClick(allStates.value[0])
        await nextTick()
        assert.equal(activeIndex.value, open ? 2 : 1)
        assert.match(allStates.value[1].nodeCls, open ? /entering/ : /collapsed-anim/)
    }
    assert.deepEqual(layout(), [[0, 1, 2, 3], [48, 68, 48, 48]])
    props.data = [data[1], data[0]]
    await nextTick()
    assert.equal(activeIndex.value, 0)
    props.data = []
    await nextTick()
    assert.equal(activeIndex.value, -1)
    assert.deepEqual(layout(), [[], []])
    unmount()
})

test('微信树的触摸取消、换色和过滤只清空当前按压', async t => {
    const targets = new Set(['MP-WEIXIN', 'TREE_COLOR'])
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    const { state, props } = await mount(t, 'tree', { data: treeRows }, {}, {}, targets)
    state.onRowTouchStart(touch(), 'c')
    assert.equal(state.activeIndex.value, 1)
    state.cancelTouch(touch(0, true))
    assert.equal(state.activeIndex.value, -1)
    props.rootStyle = { backgroundColor: '#111111' }
    await nextTick()
    state.onRowTouchStart(touch(), 'c')
    assert.equal(state.pressedClass.value, 'mio-pressed-block-dark')
    theme.isDark = true
    await nextTick()
    assert.equal(state.activeIndex.value, -1)
    theme.isDark = false
    await nextTick()
})

test('Web 树行的鼠标与笔共用触摸反馈，离开、过滤和只读会取消本次操作', async t => {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    const { state, props, events } = await mount(t, 'tree', { data: treeRows, rootStyle: 'background-color:transparent' },
        {}, {}, new Set(['WEB', 'TREE_POINTER']))
    const pointer = { pointerId: 1, pointerType: 'pen', button: 0, clientX: 90, clientY: 72 }
    const first = state.allStates.value[0]
    state.onRowPointerDown(pointer, first.key)
    assert.equal(state.pressedClass.value, 'mio-pressed-block')
    assert.equal(state.activeIndex.value, 0)
    state.press.pointerChange({ ...pointer, type: 'pointerleave' })
    state.onRowClick(first)
    assert.equal(state.pressedClass.value, '')
    state.onRowPointerDown({ ...pointer, pointerType: 'mouse' }, 'c')
    assert.equal(state.activeIndex.value, 1)
    window.dispatchEvent(new Event('blur'))
    assert.equal(state.pressedClass.value, '')
    state.onRowClick(first)
    state.onRowPointerDown(pointer, 'c')
    state.ctx.filter.filter('父行')
    await nextTick()
    assert.equal(state.activePressKey.value, null)
    assert.equal(state.pressedClass.value, '')
    state.onRowPointerDown(pointer, first.key)
    props.readonly = true
    await nextTick()
    state.press.pointerChange({ ...pointer, type: 'pointerup' })
    state.onRowClick(first)
    assert.equal(state.pressedClass.value, '')
    assert.deepEqual(events, [])
})

test('Android 树节点按键寻找波纹层，失败时只高亮命中行，加载中不再按下', async t => {
    const targets = android(t)
    const data = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }]
    const { state, props } = await mount(t, 'tree', { data }, {}, {}, targets)
    const previous = uni.getElementById
    const calls = []
    uni.getElementById = id => ({ press(x, y, color) { calls.push([id, color]); return false } })
    t.after(() => {
        if (previous === undefined) delete uni.getElementById
        else uni.getElementById = previous
    })
    state.onRowTouchStart(touch(), 'b')
    assert.deepEqual(calls, [[state.layerId('b'), '#33000000']])
    assert.equal(state.activePressKey.value, 'b')
    assert.equal(state.feedbackMode, 'keep')
    assert.equal(state.pressedClass.value, 'mio-pressed-row')
    props.loading = true
    await nextTick()
    state.onRowTouchStart(touch(), 'a')
    assert.equal(state.activePressKey.value, 'b')
    assert.equal(state.pressedClass.value, '')
})

test('Android 树的波纹在圆角内层绘制，成功时保留底线且不延伸背景', async t => {
    const targets = android(t)
    const Tree = await treeView(targets)
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Tree, { data: treeRows, defaultExpandAll: true })
    }))
    const child = find('mio-cell-group').children.filter(node => node.class === 'mio-tree-node')[1]
    const hit = find('mio-tree-hit', child)
    const frame = find('mio-tree-feedback', child)
    const layer = frame.children.find(node => node.id != null)
    const line = find('mio-cell-line')
    const previous = uni.getElementById
    const calls = []
    uni.getElementById = id => ({ press() { calls.push(id); return true }, release(cancelled) { calls.push(cancelled) } })
    t.after(() => {
        if (previous === undefined) delete uni.getElementById
        else uni.getElementById = previous
    })
    assert.equal(layer.flatten, false)
    hit.onTouchstart(touch())
    await nextTick()
    assert.deepEqual(calls, [layer.id])
    assert.doesNotMatch(frame.class, /mio-pressed/)
    assert.equal(line.class, 'mio-cell-line')
    assert.equal(find('mio-cell-hidden'), null)
    hit.onTouchmove(touch(10))
    hit.onTouchend(touch(10, true))
    assert.deepEqual(calls, [layer.id, true])
})

test('Android 虚拟单元的原生波纹和回退都留在轨道以内，回收时释放未结束的按压', async t => {
    const targets = android(t)
    const Group = await listView(targets)
    const rows = []
    const recycle = [], reuse = []
    const source = await view('mio-list-item/mio-list-item', {
        onRecycle: fn => recycle.push(fn), onReuse: fn => reuse.push(fn)
    }, {}, targets)
    const Row = { ...source, setup(props, context) {
        const state = source.setup(props, context)
        rows.push(state)
        return state
    } }
    const clicks = []
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Group, { virtual: true, items: ['甲', '乙', '丙'] }, {
            item: ({ item }) => h(Row, { title: item, onClick: () => clicks.push(item) })
        })
    }))
    await nextTick()
    const track = find('mio-cell-track')
    const row = rows[1]
    assert.equal(rows[0].feedbackStyle.value.top, '0px')
    assert.equal(row.feedbackStyle.value.top, row.line.trackHeight)
    assert.ok(parseFloat(row.feedbackStyle.value.top) > 0)
    const calls = []
    row.rippleEl.value = { press() { calls.push('down'); return true }, release(cancel) { calls.push(cancel) } }
    row.start(touch())
    await nextTick()
    assert.deepEqual(calls, ['down'])
    assert.equal(find('mio-cell-part'), null)
    assert.equal(find('mio-cell-hidden'), null)
    assert.equal(row.pressedClass.value, '')
    recycle[1]()
    reuse[1]()
    row.onClick()
    assert.deepEqual(calls, ['down', true])
    assert.deepEqual(clicks, [])
    row.rippleEl.value = null
    row.start(touch())
    await nextTick()
    assert.ok(row.pressedClass.value)
    assert.equal(find('mio-cell-track'), track)
    assert.equal(find('mio-cell-part'), null)
    row.end(touch(0, true))
    row.onClick()
    assert.deepEqual(clicks, ['乙'])
})

test('文字与内嵌控件只挂按压类，自定义手势保留原有容差和阻止条件', async t => {
    const targets = new Set(['MP-WEIXIN', 'PRESS_TEST'])
    for (const type of ['text', 'inset']) {
        const press = await feedback(t, { type }, targets)
        assert.equal(press.hoverClass.value, 'none')
        press.start(touch())
        assert.equal(press.pressedClass.value, 'mio-pressed-' + type)
        press.cancelTouch(touch(0, true))
        assert.equal(press.pressedClass.value, '')
    }
    const blocked = ref(false)
    const custom = await feedback(t, { disabled: () => blocked.value, movementTolerance: 8, hoverClass: () => 'custom' }, targets)
    assert.equal(custom.hoverClass.value, 'custom')
    custom.start(touch())
    custom.move(touch(8))
    assert.equal(custom.pressed.value, true)
    blocked.value = true
    await nextTick()
    assert.equal(custom.pressed.value, false)
    assert.equal(custom.hoverClass.value, 'none')
})

test('Material 默认涟漪保留主题方向，极端底色、半透明底和渐变按可见色切换', () => {
    const black = { color: '#000000', opacity: 0.2 }
    const white = { color: '#ffffff', opacity: 0.2 }
    for (const [dark, palette, expected] of [[false, lightPalette, black], [true, darkPalette, white]]) {
        for (const key of ['emphasisBg', 'secondaryBg', 'primarySolid', 'success', 'warning', 'dangerSolid']) {
            assert.deepEqual(resolveRippleColor(dark, palette[key]), expected, key)
        }
        for (const value of [undefined, 'transparent', 'var(--unknown)', 'invalid', 'rgba(0,0,0,0)']) {
            assert.deepEqual(resolveRippleColor(dark, value), expected)
        }
    }
    assert.deepEqual(resolveRippleColor(false, '#070809'), white)
    assert.deepEqual(resolveRippleColor(true, '#fff'), black)
    assert.deepEqual(resolveRippleColor(false, 'black'), white)
    assert.deepEqual(resolveRippleColor(true, 'white'), black)
    assert.deepEqual(resolveRippleColor(true, 'rgba(255,255,255,.94)'), black)
    assert.deepEqual(resolveRippleColor(false, 'linear-gradient(to right,#000,#112233)'), white)
    assert.deepEqual(resolveRippleColor(true, 'linear-gradient(to right,#eee,#fff)'), black)
    assert.deepEqual(resolveRippleColor(false, '#000', 'rgba(30, 60, 90, .5)', .4), { color: '#1e3c5a', opacity: .2 })
    assert.deepEqual(resolveRippleColor(false, '#000', 'broken', NaN), white)
    assert.equal(resolveRippleColor(false, '', '#fed', -1).opacity, 0)
    assert.equal(resolveRippleColor(false, '', '#fed', 2).opacity, 1)
    assert.equal(rippleFill('rgba(20, 30, 40, .5)', .4), 'rgba(20, 30, 40, 0.2)')
    assert.equal(rippleFill('#789', .28), 'rgba(119, 136, 153, 0.28)')
    assert.equal(rippleFill('transparent', 1), 'rgba(0, 0, 0, 0)')
})

test('普通按压态在近黑表面仍可见，Button、Tag 与侧滑操作沿用同一选色结果', async t => {
    const { useButtonStyle } = await import(mioSource('components/mio-button/core/button-style.ts'))
    const { tagAppearance } = await import(mioSource('components/mio-tag/core/appearance.ts'))
    const { swipePalette } = await import(mioSource('components/mio-swipe-action/core/swipe-appearance.ts'))
    for (const color of ['#000', '#050505', '#232424', 'primary']) {
        for (const isDark of [false, true]) {
            const button = useButtonStyle({ color, variant: 'solid' }, { isDark }, ref(false))
            const tag = tagAppearance(color, 'solid', false, true, isDark)
            const down = tag.frame(1, 1)
            assert.equal(button.feedbackStyle.value, down.surface)
            assert.notEqual(button.fillStyle.value, down.surface)
            assert.equal(swipePalette({ color }, isDark).press, down.background)
            if (!isDark && color === 'primary') assert.equal(down.background, '#2762cf')
        }
    }
    const color = 'linear-gradient(to right,#000,#151515)'
    const gradient = tagAppearance(color, 'solid', false, true, false)
    assert.equal(gradient.gradientPress, darkPalette.blockPress)
    assert.equal(swipePalette({ color }, false).press, gradient.gradientPress)
})

test('Android 原生层连续点按不会在脚本侧重复量测，透明反馈也无需查询节点', async t => {
    const targets = android(t)
    const press = await feedback(t, { type: 'surface' }, targets)
    const measure = t.mock.fn(), start = t.mock.fn(() => true), end = t.mock.fn()
    press.rippleEl.value = { getBoundingClientRect: measure, press: start, release: end }
    for (let n = 0; n < 100; n++) {
        assert.ok(press.start(touch()))
        press.end(touch(0, true))
    }
    assert.equal(start.mock.callCount(), 100)
    assert.equal(end.mock.callCount(), 100)
    assert.equal(measure.mock.callCount(), 0)
    assert.equal(press.waves, null)
    const original = uni.getElementById
    const lookup = t.mock.fn(() => null)
    uni.getElementById = lookup
    t.after(() => {
        if (original === undefined) delete uni.getElementById
        else uni.getElementById = original
    })
    const invisible = await feedback(t, { type: 'row', color: 'transparent' }, targets)
    invisible.start(touch(), 'row')
    assert.equal(lookup.mock.callCount(), 0)
    assert.equal(invisible.pressedClass.value, '')
})

test('Android 显式透明不会回退为底色按压，回退波纹与正常路径使用同一颜色和透明度', async t => {
    const targets = android(t)
    const calls = []
    const layer = {
        press(...args) { calls.push(args); return false },
        getBoundingClientRect() { return { left: 30, top: 10, width: 40, height: 20 } }
    }
    for (const opacity of [0, 0.25]) {
        const press = await feedback(t, { type: 'surface', color: '#124', opacity, waves: true }, targets)
        press.rippleEl.value = layer
        press.start(touch())
        assert.equal(press.pressed.value, false)
        if (opacity === 0) {
            assert.deepEqual(calls, [])
            assert.deepEqual(press.waves.value, [])
        } else {
            assert.deepEqual(calls, [[20, 30, '#40112244']])
            const [wave] = press.waves.value
            assert.equal(wave.style, 'left:-45px;top:-25px;width:90px;height:90px')
            const { state } = await mount(t, 'components/mio-ripple/parts/ripple-wave.uvue', { wave, solid: false }, {}, {}, targets)
            assert.equal(state.fill.value, 'rgba(17, 34, 68, 0.25)')
        }
    }
})

test('Android 连续点按自绘层独立淡出，禁用、换主题与卸载清空仍在播放的波纹', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100 })
    const targets = android(t)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    const { state, props, unmount } = await mount(t, 'list-item', {}, {}, {}, targets)
    state.rippleEl.value = {
        press() { throw Error('基座无插件') },
        getBoundingClientRect() { return { left: 0, top: 0, width: 160, height: 52 } }
    }
    const tap = () => {
        state.start(touch())
        t.mock.timers.tick(20)
        state.end(touch(0, true))
    }
    tap()
    tap()
    assert.deepEqual(state.waves.value.map(w => w.fadeMs), [400, 400])
    t.mock.timers.tick(410)
    assert.equal(state.waves.value.length, 1)
    props.hover = false
    await nextTick()
    assert.deepEqual(state.waves.value, [])
    props.hover = true
    await nextTick()
    tap()
    theme.isDark = true
    await nextTick()
    assert.deepEqual(state.waves.value, [])
    tap()
    assert.equal(state.waves.value[0].color, '#ffffff')
    unmount()
    assert.deepEqual(state.waves.value, [])
    theme.isDark = false
    t.mock.timers.tick(1000)
    assert.deepEqual(state.waves.value, [])
})

test('卡片内的列表行只裁按压层，样式类和自定义圆角不截断操作和值插槽', async t => {
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) })
    t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
    for (const targets of [new Set(['APP', 'APP-IOS']), android(t), new Set(['APP', 'APP-HARMONY']),
        new Set(['WEB']), new Set(['MP-WEIXIN'])]) {
        const Surface = await view('mio-card/parts/card-surface', lifecycle, {}, targets)
        const Card = await view('mio-card/mio-card', {}, { 'card-surface': Surface }, targets)
        const List = await listView(targets)
        const Item = await view('mio-list-item/mio-list-item', {}, {}, targets)
        const rowProps = ref({ rootClass: 'tint' })
        const { find } = await mountMotionView(t, () => ({
            render: () => h(Card, { hover: true, bodyPadding: 0 }, () =>
                h(List, {}, () => h(Item, rowProps.value, {
                    action: () => h('row-switch'), value: () => h('row-slider')
                })))
        }))
        for (const props of [{ rootClass: 'tint' }, { rootStyle: { borderRadius: '12px' } }]) {
            rowProps.value = props
            await nextTick()
            const row = find('mio-list-item')
            const layer = find('mio-list-item-feedback')
            assert.equal(layer.parent, row)
            assert.doesNotMatch(row.class, /clipped/)
            for (const slot of ['row-switch', 'row-slider']) {
                assert.ok(find(slot, row))
                assert.equal(find(slot, layer), null)
            }
            for (const name of ['mio-list-content', 'mio-card-body', 'mio-card-shell']) {
                assert.match(find(name).class, /mio-overflow-visible/)
            }
        }
    }
})

test('自定义行按压层只复用圆角，混合主题下根据可见底色选普通按压层', async t => {
    const targets = new Set(['APP', 'APP-IOS', 'OVERLAY_TEST'])
    const { props, state } = await mount(t, 'list-item', {}, {}, {}, targets)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    assert.deepEqual(state.feedbackStyle.value, {})
    props.rootStyle = 'padding:12px;background-color:#030303'
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, {})
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-block-dark')
    state.end(touch(0, true))
    theme.isDark = true
    await nextTick()
    props.rootStyle = [{ borderTopRightRadius: '9px', backgroundColor: '#000' },
        'background-image:linear-gradient(to right, #fff, #ccc)']
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, { borderTopRightRadius: '9px' })
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-block')
    state.end(touch(0, true))
    props.rootStyle = 'border-radius:0 4px 13px 6px'
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, { 'border-radius': '0 4px 13px 6px' })
    props.rootStyle = undefined
    props.rootClass = 'round'
    let reads = 0
    state.row.value = { style: { getPropertyValue(key) {
        reads++
        return key === 'border-radius' ? '8px' : ''
    } } }
    await nextTick()
    assert.equal(reads, 0)
    state.start(touch())
    assert.equal(reads, 1)
    assert.deepEqual(state.feedbackStyle.value, { borderRadius: '8px' })
    state.end(touch(0, true))
    props.rootStyle = { borderRadius: 0, overflow: 'hidden' }
    await nextTick()
    state.start(touch())
    assert.deepEqual(state.feedbackStyle.value, { borderRadius: 0 })
    assert.equal(state.resolvedRootStyle.value.overflow, 'hidden')
    state.end(touch(0, true))
    props.rootStyle = undefined
    props.hover = false
    await nextTick()
    state.start(touch())
    assert.equal(reads, 1)
    props.rootClass = undefined
    await nextTick()
    assert.deepEqual(state.feedbackStyle.value, {})
})

test('自定义行和卡片保留行内底色，交互玻璃不叠加普通反馈', async t => {
    const row = await mount(t, 'list-item', { rootClass: 'tinted' })
    assert.equal(row.state.hoverClass.value, 'none')
    row.state.start(touch())
    assert.equal(row.state.pressedClass.value, 'mio-pressed-block')
    row.state.move(touch(10))
    assert.equal(row.state.pressedClass.value, '')
    row.props.rootClass = ''
    await nextTick()
    assert.equal(row.state.hoverClass.value, 'mio-pressed-row')
    const glass = await mount(t, card, { ...cardProps, active: true, interactive: true }, lifecycle)
    assert.equal(glass.state.start(touch()), false)
    assert.equal(glass.state.pressedClass.value, '')
    glass.state.onClick()
    assert.deepEqual(glass.events, [['click']])
    const surface = await mount(t, card, { ...cardProps, rootStyle: ['border-radius:13px;', { backgroundColor: '#000' }] }, lifecycle, {}, android(t))
    const args = []
    surface.state.rippleEl.value = { press(...params) { args.push(params); return true }, release() {} }
    surface.state.start(touch())
    assert.deepEqual(args, [[20, 30, '#33ffffff']])
    assert.equal(surface.state.resolvedRootStyle.value.backgroundColor, '#000')
})

test('Android Button 取当前实底、渐变、淡底和透明按钮外壳，动态禁用立即取消', async t => {
    const targets = android(t)
    const { state, props } = await mount(t, 'button', { color: 'primary', text: '测试' }, lifecycle, {}, targets)
    const calls = []
    state.rippleEl.value = {
        press(...args) { calls.push(args); return true },
        release(cancelled) { calls.push(cancelled) }
    }
    for (const [patch, argb] of [
        [{}, '#33000000'],
        [{ color: '#101010', round: true }, '#33ffffff'],
        [{ color: 'linear-gradient(to right,#000,#222)' }, '#33ffffff'],
        [{ variant: 'filled', color: 'primary' }, '#33000000'],
        [{ variant: 'outlined', color: 'rgb(5,10,15)', rootStyle: 'border-radius:12px;background-color:#000' }, '#33ffffff']
    ]) {
        Object.assign(props, patch)
        await nextTick()
        state.onTouchStart(touch())
        assert.equal(state.surfacePressed.value, false)
        assert.deepEqual(calls.pop(), [20, 30, argb])
        state.onTouchEnd(touch(0, true))
        assert.equal(calls.pop(), false)
    }
    state.onTouchStart(touch())
    props.loading = true
    await nextTick()
    assert.equal(calls.pop(), true)
    state.onTouchStart(touch())
    assert.equal(state.pressSuppressed.value, true)
    assert.equal(calls.length, 1)
})

test('Android Tag 主体使用当前底色，关闭只反馈图标，锁定后终止波纹且不提交', async t => {
    const targets = android(t)
    const { state, props, events } = await mount(t, 'tag', {
        checkable: true, checked: true, closable: true, color: '#000', variant: 'solid'
    }, lifecycle, {}, targets)
    const calls = []
    state.rippleEl.value = {
        press(...args) { calls.push(args); return true },
        release(cancelled) { calls.push(cancelled) }
    }
    state.startPress(touch())
    assert.equal(state.bodyDown.value, false)
    state.endPress(touch(0, true))
    state.onBodyClick({ stopPropagation() {} })
    assert.deepEqual(calls, [[20, 30, '#33ffffff'], false])
    assert.deepEqual(events, [['update:checked', false], ['change', false]])
    state.startClose(touch())
    assert.equal(state.closeDown.value, true)
    state.endPress(touch(0, true))
    state.onClose()
    assert.deepEqual(events.at(-1), ['close'])
    assert.equal(calls.length, 2)
    props.color = 'warning'
    await nextTick()
    state.startPress(touch())
    assert.deepEqual(calls.at(-1), [20, 30, '#33000000'])
    props.readonly = true
    await nextTick()
    assert.equal(calls.at(-1), true)
    state.onBodyClick({ stopPropagation() {} })
    assert.equal(events.length, 3)
})

test('Android 静态标签保留插槽溢出，可选标签按有无描边选择裁切样式', async t => {
    const { state, props } = await mount(t, 'tag', { color: 'success' }, lifecycle, {}, android(t))
    assert.doesNotMatch(state.surfaceClass.value, /mio-tag-(clip|layered)/)
    props.checkable = true
    await nextTick()
    assert.match(state.surfaceClass.value, /mio-tag-layered/)
    props.variant = 'outlined'
    await nextTick()
    assert.match(state.surfaceClass.value, /mio-tag-clip/)
    assert.doesNotMatch(state.surfaceClass.value, /mio-tag-layered/)
    props.checkable = false
    await nextTick()
    assert.doesNotMatch(state.surfaceClass.value, /mio-tag-(clip|layered)/)
})

test('Android 树行被删除后复用相同触点编号，未松开的旧行只取消一次', async t => {
    const targets = android(t)
    const data = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }]
    const { state, props } = await mount(t, 'tree', { data }, {}, {}, targets)
    const previous = uni.getElementById
    const calls = []
    uni.getElementById = id => ({ press() { calls.push(id); return true }, release(cancelled) { calls.push(cancelled) } })
    t.after(() => {
        if (previous === undefined) delete uni.getElementById
        else uni.getElementById = previous
    })
    state.onRowTouchStart(touch(), 'a')
    props.data = [data[1]]
    await nextTick()
    assert.equal(state.activePressKey.value, null)
    assert.deepEqual(calls, [state.layerId('a'), true])
    state.onRowTouchStart(touch(), 'b')
    state.end(touch(0, true))
    assert.deepEqual(calls, [state.layerId('a'), true, state.layerId('b'), false])
})

test('Web 日历滑动后只允许新的主键鼠标或笔操作解除拦截，旧标题不会重新亮起', async t => {
    const { useCalendarPress } = await import(mioSource('shared/mio/calendar/press.ts', new Set(['WEB', 'POINTER_TEST'])))
    const node = configNode({ setup: () => useCalendarPress(() => ({ solid: '#fff', accent: '#123456' })) })
    mountConfigTree(t, node.render)
    const state = node.state
    for (const pointerType of ['mouse', 'pen']) {
        state.startHeaderPress(touch(), 'action')
        state.endPress(touch(24, true))
        state.pointerDown({ pointerType: 'touch', button: 0 })
        state.pointerDown({ pointerType, button: 2 })
        assert.equal(state.pressSuppressed.value, true)
        state.pointerDown({ pointerType, button: 0 })
        assert.equal(state.pressSuppressed.value, false)
        assert.equal(state.headerPressClass('action'), '')
    }
})
