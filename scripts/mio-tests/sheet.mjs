import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { computed, createRenderer, h, nextTick, onUnmounted, ref } from 'vue'
import { mioSource, mount, preprocess } from './runtime.mjs'

const weixin = new Set(['MP-WEIXIN'])
const module = { exports: {} }
Function('module', readFileSync(mioSource('components/shared/mio/drag-guard.wxs'), 'utf8'))(module)
const guard = module.exports
const noop = () => {}
const touch = screenY => ({ changedTouches: [{ identifier: 1, screenY, screenX: 80 }], touches: [], preventDefault: noop })

// 只替代平台、几何和初始挂载，入口的 props、watch、手势和动画使用正式实现。
async function sheet(t, peek = false, targets) {
    const { createSheetMotion } = await import(mioSource('components/mio-sheet/core/sheet-motion.ts', targets))
    const { createSheetGesture } = await import(mioSource('components/mio-sheet/core/sheet-gesture.ts', targets))
    let now = 1000
    const frames = new Set()
    if (targets === weixin) t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now })
    else t.mock.method(Date, 'now', () => now)
    for (const [key, value] of Object.entries({
        requestAnimationFrame: callback => { frames.add(callback); return callback },
        cancelAnimationFrame: callback => frames.delete(callback)
    })) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key)
        globalThis[key] = value
        t.after(() => {
            if (previous) Object.defineProperty(globalThis, key, previous)
            else delete globalThis[key]
        })
    }
    const finish = () => {
        if (targets === weixin) {
            for (let i = 0; i < 80; i++) t.mock.timers.tick(16)
            return
        }
        for (let i = 0; i < 40 && frames.size; i++) {
            now += 16
            const callbacks = [...frames]
            frames.clear()
            callbacks.forEach(callback => callback())
        }
        assert.equal(frames.size, 0)
    }
    const result = await mount(t, 'sheet', { visible: !peek, mode: peek ? 'peek' : 'drawer', overlay: false }, {
        useFormFactor: noop, useBackManager: noop, watchSheetWindow: () => noop,
        createSheetControls: () => ({}), createSheetSurface: () => ({}),
        createSheetVisibility: () => ({ mount: noop, dispose: noop }),
        createSheetContext(props, emit) {
            const ctx = {
                props, emit, mode: 'none', dragTouchId: null, visibilityRevision: 0,
                phase: peek ? 'closed' : 'open', opened: ref(!peek), shown: ref(true),
                sheetY: peek ? 400 : 0, closedH: peek ? 40 : 0, panelH: ref(peek ? 440 : 400),
                peek: ref(peek), form: ref({ peek }), preparingPeek: ref(false), peekShadowVisible: ref(true),
                showHandle: ref(peek), showHeader: ref(!peek), maskEl: ref(null),
                canDrag: computed(() => props.closable && props.draggable),
                stack: null, stackCovered: ref(false), stackTouchBlocked: ref(false), stackTop: ref(null),
                stackScale: ref(1), stackScaleY: ref(1), stackOffset: ref(0),
                liftLimit: computed(() => props.liftEnabled ? 40 : 0), liftOffset: ref(0), autoFit: ref(false),
                panelTop: ref(100), win: ref(null), layout: { yClosed: () => 400, refresh: noop },
                platform: { move: noop, rest: noop }, corner: { clear: noop },
                content: { dispose: noop, fitLayout: noop }
            }
            ctx.lift = computed(() => Math.min(ctx.liftOffset.value, ctx.liftLimit.value))
            ctx.contentLift = ctx.lift
            ctx.motion = createSheetMotion(ctx)
            ctx.gesture = createSheetGesture(ctx)
            return ctx
        }
    }, {}, targets)
    return { ...result, finish }
}

for (const prop of ['closable', 'draggable']) {
    test('Sheet 拖动途中取消 ' + prop + ' 后松手，回到展开位且不发关闭事件', async t => {
        const { props, state, events, finish } = await sheet(t)
        state.onHeaderTouchStart()
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(150))
        assert.equal(state.ctx.phase, 'drag')
        props[prop] = false
        await nextTick()
        assert.equal(state.ctx.dragTouchId, null)
        state.onTouchMove(touch(500))
        state.onTouchEnd(touch(500))
        finish()
        assert.equal(state.ctx.phase, 'open')
        assert.equal(state.ctx.sheetY, 0)
        assert.deepEqual(events, [])
    })
}

test('Peek 上拖时收到外部打开指令，原触点取消不会撤销打开', async t => {
    const { props, state, events, finish } = await sheet(t, true)
    state.onHeaderTouchStart()
    state.onTouchStart(touch(100))
    state.onTouchMove(touch(85))
    assert.equal(state.ctx.phase, 'drag')
    props.visible = true
    await nextTick()
    state.onTouchCancel()
    finish()
    assert.equal(state.ctx.phase, 'open')
    assert.equal(state.ctx.opened.value, true)
    assert.deepEqual(events, [['open']])
})

test('已展开的 Sheet 动态添加遮罩，挂载当帧写满进度', async t => {
    const { state, props } = await sheet(t)
    const progress = []
    props.overlay = true
    await nextTick()
    state.maskEl.value = { setProgress: value => progress.push(value) }
    await nextTick()
    assert.deepEqual(progress, [1])
})

test('App 滚动正文同一次上滑到达底部后仍能上提，松手后回弹', async t => {
    const { state, props, finish } = await sheet(t)
    const { ctx } = state
    state.onTouchStart(touch(200))
    state.onTouchMove(touch(180))
    assert.equal(ctx.mode, 'none')
    props.bodyAtBottom = true
    await nextTick()
    state.onTouchMove(touch(150))
    assert.equal(ctx.lift.value, 0)
    state.onTouchMove(touch(120))
    assert.equal(ctx.mode, 'sheet')
    assert.ok(ctx.lift.value > 0)
    state.onTouchEnd(touch(120))
    finish()
    assert.equal(ctx.lift.value, 0)
    assert.equal(ctx.phase, 'open')
})

// 微信捕获按外到内派发。没有真实滚动容器时只核对拦截决策与面板位置。
async function weixinSheet(t, options = {}) {
    const sheetState = await sheet(t, false, weixin)
    const { state, props } = sheetState
    Object.assign(props, { bodyAtTop: true }, options)
    await nextTick()
    const storage = {}
    const owner = { getState: () => storage }
    const point = (dy = 0, dx = 0, id = -3) => ({ identifier: id, clientX: 80 + dx, clientY: 120 + dy })
    let timeStamp = 100
    function send(kind, finger, others = [], dt = 16) {
        const done = kind === 'end' || kind === 'cancel'
        const dataset = { axis: state.bodyGuardAxis.value, top: props.bodyAtTop, slop: state.DRAG_SLOP, lock: state.LOCK }
        const event = {
            touches: done ? others : [...others, finger], changedTouches: finger ? [finger] : [],
            timeStamp: timeStamp += dt, currentTarget: { dataset }, preventDefault: noop
        }
        if (kind === 'move') {
            state.onTouchMove(event)
            if (state.ctx.props.bodyScrollable) return guard.move(event, owner) === false
            return guard.blockActive({ currentTarget: { dataset: { active: true } } }) === false
        }
        guard[done ? 'finish' : 'start'](event, owner)
        if (kind === 'start') state.onTouchStart(event)
        else if (kind === 'end') state.onTouchEnd(event)
        else state.onTouchCancel(event)
    }
    return { ...sheetState, ctx: state.ctx, send, point, storage }
}

test('微信滚动正文只在顶部起手下拉，越过阈值跟手，回推不带起上提阻尼', async t => {
    const { ctx, props, send, point, events, storage } = await weixinSheet(t)
    send('start', point())
    assert.equal(send('move', point(7)), false)
    assert.equal(ctx.mode, 'none')
    assert.equal(send('move', point(8)), true)
    assert.equal(send('move', point(40)), true)
    assert.equal(ctx.sheetY, 32)
    props.bodyAtTop = false
    await nextTick()
    assert.equal(send('move', point(-60)), true)
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    send('end', point(-60))
    assert.equal(storage.mioDrag, null)
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(events, [])
})

test('微信列表途中到顶不接管，下一次从顶下拉快甩只关闭一次', async t => {
    const { ctx, props, send, point, events, finish } = await weixinSheet(t, { bodyAtTop: false })
    send('start', point())
    props.bodyAtTop = true
    await nextTick()
    assert.equal(send('move', point(80)), false)
    send('end', point(80))
    assert.equal(ctx.sheetY, 0)
    send('start', point())
    assert.equal(send('move', point(40)), true)
    send('end', point(60))
    finish()
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('微信上滚、横滑、斜向等距、刷新和已到底列表均让行，转向也不接管', async t => {
    const { ctx, props, send, point } = await weixinSheet(t, { bodyAtBottom: true })
    for (const first of [point(-6), point(-60), point(0, 6), point(8, 8)]) {
        send('start', point())
        assert.equal(send('move', first), false)
        assert.equal(send('move', point(80)), false)
        send('end', point(80))
        assert.equal(ctx.phase, 'open')
        assert.equal(ctx.lift.value, 0)
    }
    for (const prop of ['closeOnContentDrag', 'closable', 'draggable', 'bodyAtTop']) {
        props[prop] = false
        await nextTick()
        send('start', point())
        assert.equal(send('move', point(60)), false)
        props[prop] = true
        await nextTick()
        assert.equal(send('move', point(100)), false)
        send('end', point(100))
        assert.equal(ctx.sheetY, 0)
    }
})

test('微信按住时离顶或开启刷新、堆叠覆盖、第二指及系统取消均不会误关', async t => {
    const { ctx, props, send, point, events, finish, storage } = await weixinSheet(t)
    send('start', point())
    props.bodyAtTop = false
    await nextTick()
    assert.equal(send('move', point(4)), false)
    props.bodyAtTop = true
    await nextTick()
    assert.equal(send('move', point(30)), false)
    send('end', point(30))
    for (const action of ['refresh', 'blocked', 'cancel', 'mode']) {
        send('start', point())
        assert.equal(send('move', point(260)), true)
        const other = point(70, 30, 2)
        send('start', other, [point(260)])
        send('end', other, [point(260)])
        assert.equal(ctx.dragTouchId, -3)
        assert.equal(storage.mioDrag.claimed, true)
        if (action === 'refresh') props.closeOnContentDrag = false
        if (action === 'blocked') ctx.stackTouchBlocked.value = true
        if (action === 'mode') props.bodyScrollable = false
        await nextTick()
        if (action === 'cancel') send('cancel', null)
        else send('end', point(280))
        finish()
        assert.equal(ctx.dragTouchId, null)
        assert.equal(storage.mioDrag, null)
        assert.equal(ctx.sheetY, 0)
        assert.equal(ctx.phase, 'open')
        props.closeOnContentDrag = true
        props.bodyScrollable = true
        ctx.stackTouchBlocked.value = false
        await nextTick()
    }
    assert.deepEqual(events, [])
})

test('微信静态正文与头部保持上提和回弹，刷新开关只影响正文下拉', async t => {
    const { ctx, state, props, send, point, finish } = await weixinSheet(t, { bodyScrollable: false })
    send('start', point())
    assert.equal(send('move', point(-50)), true)
    assert.ok(ctx.lift.value > 0)
    send('end', point(-50), [], 150)
    finish()
    assert.equal(ctx.lift.value, 0)
    props.bodyScrollable = true
    props.closeOnContentDrag = false
    await nextTick()
    state.onHeaderTouchStart()
    state.onTouchStart(touch(100))
    state.onTouchMove(touch(60))
    assert.ok(ctx.lift.value > 0)
    state.onTouchCancel()
    finish()
    assert.equal(ctx.lift.value, 0)
    assert.equal(ctx.phase, 'open')
})

test('微信抽屉示例不在懒挂载的插槽里提前引用原生滚动节点', () => {
    const page = preprocess(new URL('../../pages/component/sheet.uvue', import.meta.url), weixin)
    const sheets = page.match(/<mio-sheet(?=[\s>])[^>]*>[\s\S]*?<\/mio-sheet>/g) ?? []
    const lists = sheets.filter(sheet => /<(?:mio-refresh-scroll|scroll-view)\b/.test(sheet))
    assert.equal(lists.length, 6)
    assert.doesNotMatch(page, /useSheetScroll|:body-at-(?:top|bottom)=|measure\w+Viewport/)
    for (const list of lists) {
        assert.doesNotMatch(list, /<scroll-view\b[^>]*\bref\s*=/)
    }
})

test('微信正文先捕获位移再执行 WXS，其他平台保留原有事件路径', () => {
    const file = mioSource('components/mio-sheet/mio-sheet.uvue')
    const mp = preprocess(file, weixin)
    assert.match(mp, /mio-sheet-main[^>]*@touchmove\.capture="outerGuard && onTouchMove\(\$event\)"[\s\S]*?mio-sheet-content[^>]*@touchmove\.capture="dragGuard\.move"/)
    assert.match(mp, /@touchmove="dragGuard\.blockActive"/)
    assert.match(mp, /@touchmove\.stop\.prevent="onTouchMove"/)
    for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'APP-HARMONY']) {
        const source = preprocess(file, new Set([target]))
        assert.doesNotMatch(source, /dragGuard|drag-guard\.wxs|canPullFromList/)
        assert.equal(source.includes('@touchmove.capture='), target === 'APP-IOS')
    }
})

// 微信在 scroll-view 内部消费移动，外层只会收到起手和松手。这里刻意不发送外层 move。
const scrollModule = { exports: {} }
Function('module', 'require', readFileSync(mioSource('components/shared/mio/scroll-guard.wxs'), 'utf8'))(
    scrollModule, file => { assert.equal(file, './drag-guard.wxs'); return guard }
)
const scrollGuard = scrollModule.exports
async function mountList(t, ctx, props = {}, targets) {
    const { host } = ctx.gesture.scroll
    return mount(t, 'refresh-scroll', props, {
        useSheetScrollHost(source) {
            onUnmounted(host.attach(source))
            return host
        }
    }, {}, targets)
}

async function scrollList(t, top, max = 600, options = {}) {
    const { refresh, ...panelProps } = options
    const base = await weixinSheet(t, { bodyAtTop: null, ...panelProps })
    const { state, ctx, point } = base
    const child = await mountList(t, ctx, refresh ? { refresh: async () => {} } : {}, weixin)
    child.state.onScroll({ detail: { scrollTop: top, scrollHeight: max + 400 } })
    assert.equal(state.outerGuard.value, false)
    const rect = { outer: { top: 100, height: 400 }, inner: { top: 100 - top, height: 400 + max } }
    const memory = {}, forwarded = []
    const owner = {
        getState: () => memory,
        selectComponent(selector) {
            assert.equal(selector, '.mio-refresh-scroll')
            return { getBoundingClientRect: () => rect.outer }
        },
        callMethod(method, data) {
            assert.equal(method, 'onSheetDrag')
            forwarded.push(data)
            child.state[method](data)
        }
    }
    let time = 100
    function send(kind, dy, dx = 0, id = -3) {
        const finger = { ...point(dy, dx, id), screenX: 200 + dx, screenY: 320 + dy }
        const dataset = { active: true, viewport: '.mio-refresh-scroll', axis: child.state.axis.value,
            refresh: child.state.refreshEnabled.value, top: child.state.atTop.value, bottom: child.state.atBottom.value,
            slop: child.state.DRAG_SLOP, lock: child.state.lock }
        const event = { currentTarget: { dataset }, instance: { getBoundingClientRect: () => rect.inner },
            changedTouches: [finger], touches: kind === 'end' || kind === 'cancel' ? [] : [finger],
            timeStamp: time += 16, preventDefault: noop }
        if (kind === 'move') return scrollGuard.move(event, owner) === false
        if (kind === 'start') {
            scrollGuard.start(event, owner)
            child.state.activateList(event)
            state.onTouchStart(event)
        } else {
            scrollGuard.finish(event, owner)
            if (kind === 'end') state.onTouchEnd(event)
            else state.onTouchCancel(event)
        }
    }
    return { ...base, child, rect, send, forwarded, memory }
}

test('微信列表滚到上下边界后只拦向外的移动，反向立即能滚，途中到顶不收起', async t => {
    const { send, rect, ctx, forwarded } = await scrollList(t, 300)
    send('start', 0)
    assert.equal(send('move', -300), false)
    rect.inner.top = -500
    assert.equal(send('move', -340), true)
    assert.equal(send('move', -360), true)
    assert.equal(send('move', -320), false)
    assert.equal(send('move', 240), false)
    rect.inner.top = 100
    assert.equal(send('move', 270), true)
    assert.equal(send('move', 250), false)
    send('end', 250)
    assert.equal(ctx.phase, 'open')
    assert.deepEqual(forwarded, [])
})

test('微信内部列表顶部起手后跟手收起，回推锁住列表，无需外层捕获移动', async t => {
    const { send, ctx, memory, forwarded, finish, events } = await scrollList(t, 0)
    send('start', 0)
    assert.equal(send('move', 6), true)
    assert.equal(forwarded.length, 0)
    assert.equal(send('move', 48), true)
    assert.equal(ctx.sheetY, 40)
    assert.equal(send('move', 80, 0, 7), false)
    assert.equal(ctx.sheetY, 40)
    assert.equal(send('move', -60), true)
    assert.equal(ctx.sheetY, 0)
    assert.equal(ctx.lift.value, 0)
    send('cancel', -60)
    finish()
    assert.equal(memory.mioScroll, null)
    assert.deepEqual(events, [])
    send('start', 0)
    assert.equal(send('move', 70), true)
    send('end', 95)
    finish()
    assert.equal(ctx.phase, 'closed')
    assert.deepEqual(events, [['update:visible', false], ['close']])
})

test('微信开启刷新时整次下拉优先刷新，短列表上推仍不能带动背景', async t => {
    const { send, forwarded } = await scrollList(t, 0, 0, { refresh: true })
    send('start', 0)
    assert.equal(send('move', 80), false)
    assert.equal(send('move', 10), false)
    send('end', 10)
    send('start', 0)
    assert.equal(send('move', -40), true)
    send('end', -40)
    assert.deepEqual(forwarded, [])
})

test('微信禁止拖动仍守住边界，横滑让行，实际位置优先于滞后的到顶事件', async t => {
    const { send, props, rect, forwarded, child } = await scrollList(t, 0, 600, { draggable: false })
    send('start', 0)
    assert.equal(send('move', 40), true)
    assert.equal(send('move', 35), false)
    send('end', 35)
    send('start', 0)
    assert.equal(send('move', 10, 40), false)
    assert.equal(send('move', 100, 40), false)
    send('end', 100)
    props.draggable = true
    await nextTick()
    rect.inner.top = 0
    send('start', 0)
    assert.equal(send('move', 50), false)
    send('end', 50)
    assert.deepEqual(forwarded, [])
    child.state.onScroll({ detail: { scrollTop: 100, scrollHeight: 1000 } })
    await nextTick()
    rect.inner.top = 100
    send('start', 0)
    assert.equal(send('move', 50), true)
    assert.equal(forwarded.length, 1)
    send('cancel', 50)
})

test('微信普通列表和刷新列表都在原生滚动区内拦截，其他端不引入守卫', () => {
    const file = mioSource('components/mio-refresh-scroll/mio-refresh-scroll.uvue')
    assert.match(preprocess(file, weixin), /<scroll-view\b[^>]*>\s*<view\b[^>]*@touchmove="scrollGuard\.move"/)
    for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'APP-HARMONY']) {
        assert.doesNotMatch(preprocess(file, new Set([target])), /scrollGuard|onSheetDrag|drag-guard\.wxs/)
    }
})

test('微信滚动组件只接入最近的 Sheet，卸载最后一个列表后恢复外层处理', async t => {
    const { provideSheetScroll, useSheetScrollHost } = await import(mioSource('components/shared/mio/sheet-scroll.ts', weixin))
    const parents = [], hosts = [], canceled = []
    const renderer = createRenderer({
        createElement: () => ({}), createComment: () => ({}), createText: () => ({}),
        insert: noop, remove: noop, patchProp: noop, setText: noop, setElementText: noop,
        parentNode: () => null, nextSibling: () => null
    })
    const list = { setup() { hosts.push(useSheetScrollHost({
        atTop: ref(true), atBottom: ref(false), canRefresh: ref(false), hasMore: ref(false), measure: noop
    })); return () => null } }
    const size = ref(2)
    const panel = { setup(_, { slots }) {
        const index = parents.length
        parents.push(provideSheetScroll({ bodyScrollable: true }, {
            canPull: () => index === 0, lock: 8, drag: noop, cancel: () => canceled.push(index), lift: ref(0)
        }))
        return () => h('view', slots.default())
    } }
    const app = renderer.createApp({ render: () => h('view', [
        h(list),
        h(panel, () => [
            ...Array.from({ length: size.value }, (_, i) => h(list, { key: i })),
            h(panel, { key: 'nested' }, () => h(list))
        ])
    ]) })
    app.mount({})
    t.after(() => app.unmount())
    assert.equal(hosts[0], null)
    assert.equal(hosts[1], hosts[2])
    assert.equal(hosts[1].axis.value, 'down')
    assert.equal(hosts[3].axis.value, '')
    assert.equal(parents[0].outerGuard.value, false)
    assert.equal(parents[0].bodyGuardAxis.value, '')
    size.value = 1
    await nextTick()
    assert.equal(parents[0].outerGuard.value, false)
    size.value = 0
    await nextTick()
    assert.deepEqual(canceled, [0])
    assert.equal(parents[0].bodyGuardAxis.value, 'down')
    assert.equal(parents[1].outerGuard.value, false)
})

test('App 普通列表自动交接顶部，刷新与显式边界优先，头部仍可拖动', async t => {
    const { state, props, finish } = await sheet(t)
    const { ctx } = state
    const child = await mountList(t, ctx)
    const drag = () => {
        child.state.activateList({ touches: [{}] })
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(150))
        const moved = ctx.sheetY
        state.onTouchCancel()
        finish()
        return moved
    }
    assert.equal(drag(), 42)
    child.state.onScroll({ detail: { scrollTop: 80, scrollHeight: 900 } })
    assert.equal(drag(), 0)
    child.state.onScroll({ detail: { scrollTop: 0, scrollHeight: 900 } })
    props.bodyAtTop = false
    await nextTick()
    assert.equal(drag(), 0)
    props.bodyAtTop = null
    child.props.refresh = async () => {}
    await nextTick()
    assert.equal(drag(), 0)
    state.onHeaderTouchStart()
    assert.equal(drag(), 50)
    child.props.refresherEnabled = false
    await nextTick()
    assert.equal(drag(), 42)
})

test('App 分页结束且真正到底后才上提，iOS 捕获和底部占位同步回弹', async t => {
    const { state, props, finish } = await sheet(t)
    const { ctx } = state
    const child = await mountList(t, ctx, { refresh: async () => {}, loadMore: async () => {} })
    const list = child.state
    list.scrollElement.value = { getBoundingClientRectAsync: async () => ({ height: 400 }) }
    list.contentElement.value = { getBoundingClientRectAsync: async () => ({ height: 1000 }) }
    await list.measureBottom()
    const up = () => {
        const stopPropagation = t.mock.fn()
        state.onTouchStart(touch(200))
        state.onBodyTouchMoveCapture({ ...touch(150), stopPropagation })
        return stopPropagation.mock.callCount()
    }
    list.onScroll({ detail: { scrollTop: 600, scrollHeight: 1000 } })
    assert.equal(up(), 0)
    state.onTouchEnd(touch(150))
    child.props.hasMore = false
    await nextTick()
    list.onScroll({ detail: { scrollTop: 560, scrollHeight: 1000 } })
    assert.equal(up(), 0)
    state.onTouchEnd(touch(150))
    list.onScroll({ detail: { scrollTop: 600, scrollHeight: 1000 } })
    assert.equal(up(), 1)
    assert.ok(list.lift.value > 0)
    assert.equal(list.lift.value, ctx.lift.value)
    state.onTouchEnd(touch(150))
    finish()
    assert.equal(list.lift.value, 0)
    props.bodyAtBottom = false
    await nextTick()
    assert.equal(up(), 0)
    state.onTouchEnd(touch(150))
})

test('常驻抽屉每次展开后重新量测，列表卸载后不沿用之前的边界', async t => {
    const { state, finish } = await sheet(t, true)
    const { ctx } = state
    const child = await mountList(t, ctx)
    let height = 200
    child.state.scrollElement.value = { getBoundingClientRectAsync: async () => ({ height: 400 }) }
    child.state.contentElement.value = { getBoundingClientRectAsync: async () => ({ height }) }
    for (height of [200, 800]) {
        ctx.motion.setOpened(true)
        ctx.motion.slideTo(true)
        finish()
        await new Promise(resolve => setImmediate(resolve))
        assert.equal(ctx.gesture.scroll.atBottom.value, height <= 400)
        ctx.motion.setOpened(false)
        ctx.motion.slideTo(false)
        finish()
    }
    child.unmount()
    assert.equal(ctx.gesture.scroll.atTop.value, false)
    assert.equal(ctx.gesture.scroll.atBottom.value, false)
})

test('微信刷新开关变化后重新起手才能收起，显式禁止时只拦截越界', async t => {
    const { child, props, ctx, send, finish } = await scrollList(t, 0, 600, { refresh: true })
    send('start', 0)
    assert.equal(send('move', 40), false)
    child.props.refresherEnabled = false
    await nextTick()
    assert.equal(send('move', 120), false)
    send('end', 120)
    assert.equal(ctx.sheetY, 0)
    send('start', 0)
    assert.equal(send('move', 80), true)
    assert.equal(ctx.sheetY, 72)
    child.props.refresherEnabled = true
    await nextTick()
    send('end', 140)
    finish()
    assert.equal(ctx.phase, 'open')
    child.props.refresherEnabled = false
    props.bodyAtTop = false
    await nextTick()
    send('start', 0)
    assert.equal(send('move', 40), true)
    assert.equal(ctx.sheetY, 0)
    send('end', 40)
})

test('多个列表用首指命中的边界，卸载后恢复到剩余的列表', async t => {
    const { state } = await sheet(t)
    const a = await mountList(t, state.ctx, { refresh: async () => {} })
    const b = await mountList(t, state.ctx, { scrollTop: 100 })
    const { scroll } = state.ctx.gesture
    assert.equal(scroll.canClose.value, false)
    b.state.activateList({ touches: [{}] })
    assert.equal(scroll.canClose.value, true)
    assert.equal(scroll.atTop.value, false)
    a.state.activateList({ touches: [{}, {}] })
    assert.equal(scroll.atTop.value, false)
    b.unmount()
    assert.equal(scroll.atTop.value, true)
    assert.equal(scroll.canClose.value, false)
})

test('手动接入原生 scroll-view 保留旧接口，替换节点后丢弃旧量测', async t => {
    const { useSheetScroll } = await import(mioSource('components/mio-sheet/use-sheet-scroll.ts'))
    let list
    await mount(t, 'refresh-scroll', {}, { useSheetScrollHost() {
        list = useSheetScroll()
        return null
    } })
    list.scrollEl.value = { getBoundingClientRectAsync: async () => ({ height: 300 }) }
    list.contentEl.value = { getBoundingClientRectAsync: async () => ({ height: 150 }) }
    const previous = list.measure()
    list.contentEl.value = { getBoundingClientRectAsync: async () => ({ height: 650 }) }
    await previous
    assert.equal(list.atBottom.value, false)
    await list.measure()
    list.onScroll({ detail: { scrollTop: 350, scrollHeight: 650 } })
    assert.equal(list.atTop.value, false)
    assert.equal(list.atBottom.value, true)
    list.onScroll({ detail: { scrollTop: 0, scrollHeight: 650 } })
    assert.equal(list.atTop.value, true)
    assert.equal(list.atBottom.value, false)
    list.onReachBottom()
    assert.equal(list.atBottom.value, true)
})
