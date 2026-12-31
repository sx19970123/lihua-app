import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const weixin = new Set(['MP-WEIXIN'])

/** 实际组件与 Vue 监听，只有容器几何和时钟由测试控制。 */
async function fixture(t, input = {}, targets = weixin) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    let hide, show, reads = 0, extent = 300
    const item = await mount(t, 'segmented', { options: ['A', 'B', 'C'], ...input }, {
        useFormFactor: () => ({ events: ref(0) }), onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    }, {}, targets)
    const { state, props } = item
    state.groupEl.value = { async getBoundingClientRectAsync() {
        reads++
        return { left: 0, top: 0, width: props.vertical ? 80 : extent, height: props.vertical ? extent : 32 }
    } }
    await flush()
    function touch(position, end = false, identifier = -1) {
        const p = { identifier, clientX: props.vertical ? 12 : position, clientY: props.vertical ? position : 12 }
        return { touches: end ? [] : [p], changedTouches: [p], preventDefault() {} }
    }
    return {
        ...item, ctx: state.ctx, tick: ms => t.mock.timers.tick(ms), hide, show, reads: () => reads,
        async resize(value) { extent = value; await state.ctx.layout.measure() },
        async start(x) { state.onTouchStart(touch(x)); await flush() },
        move: x => state.onTouchMove(touch(x)), end: (x, id) => state.onTouchEnd(touch(x, true, id)), touch
    }
}

for (const native of [false, true]) {
    test((native ? '系统' : '自绘') + '分段器受控值缺失时不代选，删除后能直接点选第一项', async t => {
        const { state, props, events, ctx } = await fixture(t, { modelValue: 'A', useNative: native },
            native ? new Set(['APP', 'APP-IOS']) : weixin)
        assert.equal(state.nativeActive.value, native)
        props.options.shift()
        await flush()
        assert.equal(ctx.index.value, -1)
        assert.match(ctx.pointerCls.value, /pointer-hide/)
        assert.deepEqual(events, [])
        if (native) state.onNativeSelect('B')
        else state.onItemTap(0)
        props.modelValue = 'B'
        await flush()
        assert.equal(ctx.index.value, 0)
        assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
        props.modelValue = ''
        await flush()
        assert.equal(ctx.index.value, -1)
        props.options.push({ label: '全部', value: '' })
        await flush()
        assert.equal(ctx.index.value, 2)
        assert.equal(events.length, 2)
    })
}

test('未绑定的分段器按值保留选中项，删除、禁用或清空后静默回退', async t => {
    const { state, props, ctx, events } = await fixture(t)
    state.onItemTap(2)
    props.options = ['C', 'B', 'A']
    await flush()
    assert.equal(ctx.index.value, 0)
    props.options[0] = { label: '禁用', value: 'C', disabled: true }
    await flush()
    assert.equal(ctx.index.value, 1)
    props.options = []
    await flush()
    assert.equal(ctx.index.value, -1)
    assert.deepEqual(events, [['update:modelValue', 'C'], ['change', 'C']])
})

for (const vertical of [false, true]) {
    const direction = vertical ? '纵向' : '横向'
    test(direction + '分段器吸附中缩小容器后按比例续播，不越界或重复提交', async t => {
        const { state, resize, ctx, tick, events } = await fixture(t, { vertical })
        state.onItemTap(2)
        tick(160)
        const frame = ctx.animatedFrame.value
        assert.ok(frame.raw > 100 && frame.raw < 200)
        await resize(150)
        assert.ok(Math.abs(ctx.animatedFrame.value.raw - frame.raw / 2) < 1e-6)
        assert.ok(Math.abs(ctx.animatedFrame.value.velocity - frame.velocity / 2) < 1e-6)
        for (let i = 0; i < 50; i++) {
            tick(16)
            assert.ok(ctx.thumbBounds.value.end <= 150.0001)
        }
        assert.equal(ctx.thumbBounds.value.start, 100)
        assert.equal(ctx.animatedFrame.value, null)
        assert.deepEqual(events, [['update:modelValue', 'C'], ['change', 'C']])
    })

    test(direction + '分段器拖动中改宽高，按段位换算，继续拖动仍一比一跟手', async t => {
        const { start, move, end, resize, ctx, tick, events } = await fixture(t, { vertical })
        await start(30)
        move(125)
        assert.equal(ctx.dragOffset.value, 90)
        await resize(150)
        assert.equal(ctx.dragOffset.value, 45)
        move(130)
        assert.equal(ctx.dragOffset.value, 50)
        tick(200)
        await end(130)
        assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
    })
}

test('外部选中禁用项后滑块不接管拖动，仍可点选其他项', async t => {
    const { state, start, move, end, events, ctx } = await fixture(t, {
        modelValue: 'A', options: [{ label: 'A', value: 'A', disabled: true }, 'B']
    })
    assert.equal(ctx.index.value, 0)
    await start(30)
    move(22)
    await end(22)
    assert.deepEqual(events, [])
    assert.equal(state.guardAxis.value, '')
    state.onItemTap(1)
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
})

test('等价选项替换保留拖动和吸附，固定宽度下只改标签无需重新量测', async t => {
    const { props, ctx, start, move, end, reads, tick, events } = await fixture(t)
    await start(30)
    move(125)
    const count = reads()
    props.options = ['A', { label: 'B', value: 'B' }, 'C']
    await flush()
    assert.equal(ctx.dragOffset.value, 90)
    props.options[1].label = '本周'
    await flush()
    assert.equal(ctx.items.value[1].label, '本周')
    assert.equal(ctx.dragOffset.value, 90)
    tick(150)
    await end(125)
    tick(16)
    const frame = ctx.animatedFrame.value
    assert.ok(frame)
    props.options = props.options.slice()
    await flush()
    assert.equal(ctx.animatedFrame.value, frame)
    assert.equal(reads(), count)
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
})

const Segmented = await loadComponent(mioSource('components/mio-segmented/mio-segmented.uvue'), {
    useFormFactor: () => ({ events: ref(0) }), onPageHide() {}, onPageShow() {}
})

test('分段器继承应用、平台与局部偏好，显式 false 和旧中档可覆盖，逐层撤销不影响兄弟', async t => {
    const local = ref({ size: 'small', disabled: true, segmented: { round: true, hover: true, elastic: true, haptic: true, motion: 'full' } })
    const app = ref({ size: 'medium', segmented: { hover: false, elastic: false, haptic: false, motion: 'essential',
        platform: { app: { size: 'small' }, 'app-ios': { size: 'large' } } } })
    const a = configNode(Segmented, { options: ['A', 'B'], shape: 'default', size: 'default', disabled: false,
        hover: false, haptic: false, elastic: false, motion: 'essential' })
    const b = configNode(Segmented, { options: ['A', 'B'] })
    mountConfigTree(t, () => h('view', [h(Provider, { config: local.value }, a.render), b.render()]), app)
    function snapshot({ state: s }) {
        const { disabled, hover, elastic, haptic, essential } = s.ctx.config
        return [s.itemCls.value, s.isRound.value, disabled.value, hover.value, elastic.value, haptic.value, essential.value]
    }
    const inherited = ['mio-segmented-item--large', false, false, false, false, false, true]
    assert.deepEqual(snapshot(b), inherited)
    assert.deepEqual(snapshot(a), ['', false, false, false, false, false, true])
    for (const key of ['size', 'shape', 'hover', 'elastic', 'disabled', 'haptic', 'motion']) delete a.props[key]
    await flush()
    assert.deepEqual(snapshot(a), ['mio-segmented-item--small', true, true, true, true, true, false])
    assert.match(a.state.labelCls.value[0], /label-sm .*disabled/)
    a.state.onItemTap(1)
    assert.deepEqual(a.events, [])
    assert.deepEqual(snapshot(b), inherited)
    local.value = undefined
    await flush()
    assert.deepEqual(snapshot(a), inherited)
    app.value = undefined
    await flush()
    for (const item of [a, b]) assert.deepEqual(snapshot(item), ['', false, false, true, true, true, false])
    assert.equal(a.state.ctx.isBlock.value, true)
})

test('原生分段器与玻璃回退共享禁用状态，切换呈现方式不提交', async t => {
    const local = ref({ segmented: { disabled: true, round: true, size: 'large' } })
    const item = configNode(Segmented, { options: ['A', 'B'], useNative: true, glass: { enabled: true } })
    mountConfigTree(t, () => h(Provider, { config: local.value }, item.render))
    const { state, props, events } = item
    assert.equal(state.nativeActive.value, true)
    state.onNativeSelect('B')
    assert.deepEqual(events, [])
    props.vertical = true
    await flush()
    assert.equal(state.nativeActive.value, false)
    assert.equal(state.glassActive.value, false)
    assert.equal(state.isRound.value, false)
    props.disabled = false
    await flush()
    assert.equal(state.glassActive.value, true)
    props.vertical = false
    await flush()
    assert.equal(state.nativeActive.value, true)
    state.onNativeSelect('B')
    delete props.disabled
    props.useNative = false
    await flush()
    assert.equal(state.isRound.value, true)
    assert.match(state.itemCls.value, /large/)
    assert.equal(state.glassActive.value, false)
    assert.equal(state.index.value, 1)
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
})

test('必要动效即时落位、在途切换不复活旧形变，轻震与动效独立', async t => {
    const feedback = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => feedback.push(type))
    const { state, ctx, props, start, move, end, events, tick } = await fixture(t)
    state.onItemTap(2)
    tick(48)
    assert.ok(ctx.animatedFrame.value)
    props.motion = 'essential'
    await flush()
    assert.equal(ctx.animatedFrame.value, null)
    assert.equal(ctx.thumbBounds.value.start, 200)
    await start(250)
    move(330)
    assert.equal(ctx.thumbBounds.value.end, 300)
    assert.equal(ctx.thumbBounds.value.start, 200)
    move(250)
    assert.equal(ctx.dragOffset.value, 120)
    tick(150)
    await end(250)
    assert.equal(ctx.animatedFrame.value, null)
    assert.deepEqual(feedback, ['light'])
    props.haptic = false
    props.motion = 'full'
    await flush()
    await start(150)
    move(-120)
    assert.ok(ctx.thumbBounds.value.pull < 0)
    props.motion = 'essential'
    await flush()
    assert.equal(ctx.thumbBounds.value.pull, 0)
    assert.equal(ctx.dragOffset.value, 0)
    props.motion = 'full'
    await flush()
    assert.equal(ctx.thumbBounds.value.pull, 0)
    move(-105)
    assert.equal(ctx.dragOffset.value, 15)
    tick(160)
    await end(-105)
    assert.deepEqual(feedback, ['light'])
    assert.deepEqual(events.filter(([event]) => event === 'change').map(([, v]) => v), ['C', 'B', 'A'])
})

test('分段器离页中止回弹和手势，后台改值不续播，返回和卸载无残留', async t => {
    const { state, props, ctx, start, move, end, hide, show, tick, events, unmount } = await fixture(t)
    state.onItemTap(2)
    tick(50)
    hide()
    assert.equal(ctx.animatedFrame.value, null)
    props.modelValue = 'A'
    await flush()
    assert.equal(ctx.index.value, 0)
    assert.equal(ctx.animatedFrame.value, null)
    show()
    await flush()
    await start(20)
    move(150)
    hide()
    await end(150)
    assert.equal(ctx.dragOffset.value, null)
    assert.equal(ctx.dragTouchId, null)
    assert.equal(events.length, 2)
    show()
    await flush()
    props.modelValue = 'B'
    await flush()
    assert.ok(ctx.animatedFrame.value)
    unmount()
    tick(1000)
    assert.equal(ctx.animatedFrame.value, null)
    assert.equal(events.length, 2)
})

test('分段器等待量测时只认本轮主触点，迟到的结果不覆盖外部接管与新布局', async t => {
    const { state, ctx, props, end, move, start, touch, events } = await fixture(t, { modelValue: 'A' })
    const pending = []
    state.groupEl.value = { getBoundingClientRectAsync: () => new Promise(resolve => pending.push(resolve)) }
    await start(30)
    move(130)
    const first = end(130)
    props.modelValue = 'B'
    await flush()
    assert.equal(ctx.index.value, 1)
    await start(130)
    pending[1]({ left: 0, top: 0, width: 300, height: 32 })
    await flush()
    pending[0]({ left: 100, top: 0, width: 600, height: 32 })
    await first
    assert.equal(ctx.segmentLength.value, 100)
    assert.equal(ctx.groupStart, 0)
    move(230)
    await end(10, 2)
    state.onTouchCancel(touch(10, true, 2))
    assert.equal(ctx.dragTouchId, -1)
    state.onTouchCancel(touch(230, true))
    assert.equal(ctx.dragTouchId, null)
    assert.equal(ctx.dragOffset.value, null)
    assert.deepEqual(events, [])
})

test('受控拒绝或改写只通知用户请求，外部更新与重排静默生效', async t => {
    const { state, ctx, props, events, tick, start, move, end } = await fixture(t, { modelValue: 'A' })
    state.onItemTap(2)
    await flush()
    assert.equal(ctx.index.value, 0)
    state.onItemTap(1)
    props.modelValue = 'C'
    await flush()
    tick(800)
    assert.equal(ctx.thumbBounds.value.start, 200)
    await start(240)
    move(130)
    props.modelValue = 'B'
    await flush()
    await end(30)
    assert.equal(ctx.index.value, 1)
    props.options.unshift('new')
    await flush()
    assert.equal(ctx.index.value, 2)
    assert.deepEqual(events, [['update:modelValue', 'C'], ['change', 'C'], ['update:modelValue', 'B'], ['change', 'B']])
})

for (const modelValue of ['A', 'missing']) {
    test('分段器按住期间换项后丢弃旧点击，下次轻点仍可选择，原值为 ' + modelValue, async t => {
        const { state, props, start, end, events } = await fixture(t, { modelValue, hover: false })
        await start(140)
        props.options = ['A', 'D', 'C']
        await flush()
        await end(140)
        state.onItemTap(1)
        assert.deepEqual(events, [])
        await start(140)
        await end(140)
        state.onItemTap(1)
        assert.deepEqual(events, [['update:modelValue', 'D'], ['change', 'D']])
    })
}

test('分段器丢失上次松手后，新单指可再次起拖，额外触点不接管', async t => {
    const { state, ctx, start, move, touch, end, tick, events } = await fixture(t)
    await start(245)
    move(238)
    await start(25)
    const other = touch(160, false, 3)
    other.touches.unshift(touch(25).touches[0])
    state.onTouchStart(other)
    move(120)
    assert.equal(ctx.dragOffset.value, 90)
    tick(160)
    await end(120)
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
})

function mockWidths(t) {
    const pending = []
    const old = uni.createSelectorQuery
    uni.createSelectorQuery = () => ({
        in() { return this }, selectAll() { return this }, boundingClientRect() { return this },
        exec(done) { pending.push(done) }
    })
    t.after(() => { if (old) uni.createSelectorQuery = old; else delete uni.createSelectorQuery })
    return pending
}

test('内容定宽分段器在后台更换标签，返回时按新内容重测', async t => {
    const pending = mockWidths(t)
    const { ctx, props, hide, show } = await fixture(t, { block: false })
    pending[0]([[{ width: 60 }, { width: 40 }, { width: 50 }]])
    await flush()
    assert.equal(ctx.cellW.value, 60)
    hide()
    props.options[1] = { label: '今天待办事项', value: 'B' }
    await flush()
    assert.equal(pending.length, 1)
    show()
    await flush()
    assert.equal(pending.length, 2)
    pending[1]([[{ width: 60 }, { width: 106 }, { width: 50 }]])
    await flush()
    assert.equal(ctx.cellW.value, 106)
})

test('内容定宽分段器首次量测未完成时，隐藏的滑块不抢手势', async t => {
    const pending = mockWidths(t)
    const { state, ctx, start, move, end, events } = await fixture(t, { block: false })
    await start(25)
    assert.equal(state.guardAxis.value, '')
    move(135)
    await end(135)
    assert.equal(ctx.dragOffset.value, null)
    assert.deepEqual(events, [])
    pending[0]([[{ width: 60 }, { width: 40 }, { width: 50 }]])
    await flush()
    assert.equal(state.guardAxis.value, 'x')
})

test('纵向分段器整组或当前项禁用时，将竖滚交回页面', async t => {
    const { state, ctx, props } = await fixture(t, { modelValue: 'A', vertical: true })
    assert.equal(state.guardAxis.value, 'y')
    assert.equal(ctx.canDrag.value, true)
    props.disabled = true
    await flush()
    assert.equal(state.guardAxis.value, '')
    assert.equal(ctx.canDrag.value, false)
    props.disabled = false
    props.options[0] = { value: 'A', label: 'A', disabled: true }
    await flush()
    assert.equal(state.guardAxis.value, '')
    assert.equal(ctx.canDrag.value, false)
})

test('内容定宽分段器只接收完整量测，超时或部分失败后可补测，卸载不回写', async t => {
    const pending = mockWidths(t)
    const { ctx, props, tick, unmount } = await fixture(t, { block: false })
    const rects = (...widths) => [widths.map(width => ({ width }))]
    props.options = ['A', 'B']
    await flush()
    pending[0](rects(120, 80, 50))
    assert.equal(ctx.cellW.value, 0)
    pending[1](rects(55))
    await flush()
    assert.equal(ctx.cellW.value, 0)
    tick(35)
    await flush()
    pending[2](rects(20, NaN))
    assert.equal(ctx.cellW.value, 0)
    await ctx.layout.measure()
    await flush()
    tick(405)
    tick(35)
    await flush()
    pending[3](rects(120, 150))
    assert.equal(ctx.cellW.value, 0)
    pending[4](rects(42, 79.6))
    await flush()
    assert.equal(ctx.cellW.value, 80)
    assert.equal(ctx.ready.value, true)
    props.options.push('C')
    await flush()
    unmount()
    pending[5](rects(120, 130, 150))
    assert.equal(ctx.cellW.value, 0)
})

test('Web 后台标签页首次挂载分段器，切回时没有额外的页面显示事件也能选择', async t => {
    const original = globalThis.document
    const tab = globalThis.document = Object.assign(new EventTarget(), { hidden: true })
    t.after(() => {
        if (original === undefined) delete globalThis.document
        else globalThis.document = original
    })
    const { state, events, hide } = await fixture(t, { motion: 'essential' }, new Set(['WEB']))
    tab.hidden = false
    tab.dispatchEvent(new Event('visibilitychange'))
    state.onItemTap(1)
    assert.equal(state.index.value, 1)
    hide()
    state.onItemTap(2)
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
})

test('Web 分段器鼠标按压与拖动互斥，失焦、禁用及卸载释放全部监听', async t => {
    const eventsByName = new Map()
    const previous = globalThis.window
    globalThis.window = {
        addEventListener(name, callback) { eventsByName.set(name, callback) },
        removeEventListener(name, callback) { if (eventsByName.get(name) === callback) eventsByName.delete(name) }
    }
    t.after(() => { if (previous) globalThis.window = previous; else delete globalThis.window })
    const { state, ctx, tick, props, events, unmount } = await fixture(t, {}, new Set(['WEB']))
    const point = (clientX, type = 'pointerdown') => ({ pointerType: 'mouse', pointerId: 7, button: 0, clientX, clientY: 15, type })
    const send = (type, x) => eventsByName.get(type)(point(x, type))
    state.onPointerDown({ ...point(15), pointerType: 'touch' }, 0)
    assert.equal(eventsByName.size, 0)
    state.onPointerDown(point(125), 1)
    assert.equal(ctx.pressIdx.value, 1)
    send('blur')
    state.onItemTap(1)
    assert.equal(ctx.pressIdx.value, -1)
    assert.equal(eventsByName.size, 0)
    state.onPointerDown(point(15), 0)
    await flush()
    send('pointermove', 110)
    assert.equal(ctx.dragOffset.value, 90)
    tick(120)
    send('pointerup', 110)
    state.onItemTap(0)
    assert.equal(eventsByName.size, 0)
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B']])
    tick(800)
    state.onPointerDown(point(125), 1)
    await flush()
    send('pointermove', 210)
    props.disabled = true
    await flush()
    assert.equal(eventsByName.size, 0)
    props.disabled = false
    await flush()
    // 甩动在布局返回前已经松手。下一次鼠标轻点优先，旧回调不能抢回选择。
    const pending = []
    state.groupEl.value = { getBoundingClientRectAsync: () => new Promise(resolve => pending.push(resolve)) }
    state.onPointerDown(point(125), 1)
    send('pointerup', 225)
    state.onPointerDown(point(35), 0)
    assert.equal(ctx.pressIdx.value, 0)
    send('pointerup', 35)
    state.onItemTap(0)
    for (const resolve of pending) resolve({ left: 0, top: 0, width: 300, height: 32 })
    await flush()
    assert.deepEqual(events, [['update:modelValue', 'B'], ['change', 'B'], ['update:modelValue', 'A'], ['change', 'A']])
    state.onPointerDown(point(110), 1)
    unmount()
    assert.equal(eventsByName.size, 0)
    assert.equal(events.length, 4)
})

test('多实例分段器共享帧请求，反向与减弱动效只取消自己的播放，静止和卸载不空转', async t => {
    const requests = new Map()
    let id = 0
    const raf = globalThis.requestAnimationFrame
    const caf = globalThis.cancelAnimationFrame
    globalThis.requestAnimationFrame = cb => { requests.set(++id, cb); return id }
    globalThis.cancelAnimationFrame = key => requests.delete(key)
    t.after(() => {
        if (raf) globalThis.requestAnimationFrame = raf
        else delete globalThis.requestAnimationFrame
        if (caf) globalThis.cancelAnimationFrame = caf
        else delete globalThis.cancelAnimationFrame
    })
    t.mock.timers.enable({ apis: ['Date'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const items = []
    for (let i = 0; i < 12; i++) {
        const item = await mount(t, 'segmented', { options: ['A', 'B', 'C'] }, {
            useFormFactor: () => ({ events: ref(0) }), onPageHide() {}, onPageShow() {}
        })
        item.state.groupEl.value = { getBoundingClientRectAsync: async () => ({ top: 0, left: 0, width: 300, height: 32 }) }
        items.push(item)
    }
    await flush()
    const advance = ms => {
        t.mock.timers.tick(ms)
        const queued = [...requests.values()]
        requests.clear()
        queued.forEach(callback => callback(Date.now()))
    }
    assert.equal(requests.size, 0)
    for (const item of items) item.state.onItemTap(2)
    assert.equal(requests.size, 1)
    advance(96)
    const frame = items[1].state.ctx.animatedFrame.value
    assert.ok(frame.raw > 0)
    items[0].state.onItemTap(0)
    assert.ok(Math.abs(items[0].state.ctx.animatedFrame.value.raw - frame.raw) < 1e-6)
    assert.equal(items[1].state.ctx.animatedFrame.value, frame)
    items[0].props.motion = 'essential'
    await flush()
    assert.equal(items[0].state.ctx.animatedFrame.value, null)
    assert.equal(requests.size, 1)
    advance(1200)
    assert.equal(requests.size, 0)
    for (const item of items.slice(1)) assert.equal(item.state.ctx.thumbBounds.value.start, 200)
    for (const item of items) item.state.onItemTap(1)
    assert.equal(requests.size, 1)
    for (const item of items) item.unmount()
    assert.equal(requests.size, 0)
})

test('系统减少动态效果优先于 full，触摸中切换保留跟手，卸载解除监听', async t => {
    const previous = globalThis.matchMedia
    let listener
    const media = {
        matches: false,
        addEventListener(type, fn) { assert.equal(type, 'change'); listener = fn },
        removeEventListener(type, fn) { if (listener === fn) listener = null }
    }
    globalThis.matchMedia = () => media
    t.after(() => { if (previous) globalThis.matchMedia = previous; else delete globalThis.matchMedia })
    const { ctx, start, move, end, tick, unmount } = await fixture(t, { motion: 'full' })
    await start(15)
    move(-85)
    assert.ok(ctx.thumbBounds.value.pull < 0)
    media.matches = true
    listener()
    await flush()
    move(5)
    assert.equal(ctx.dragOffset.value, 90)
    tick(150)
    await end(5)
    assert.equal(ctx.animatedFrame.value, null)
    assert.equal(ctx.index.value, 1)
    unmount()
    assert.equal(listener, null)
})
