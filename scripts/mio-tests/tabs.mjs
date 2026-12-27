import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, mountMotionView } from './motion-view.mjs'
import { finger, swiperView } from './swiper-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const options = [
    { label: '推荐', value: 'home' }, { label: '禁用', value: 'off', disabled: true },
    { label: '本周排行榜', value: 'rank' }, { label: '消息', value: 'news' }
]
const hooks = {
    onResize() {}, onPageHide() {}, onPageShow() {}, useMioTheme: () => ({ isDark: false }),
    // 蒙版有单独的跨端用例，这里不加载原生插件。
    createTabsEdge: () => ref('')
}
const defaults = { options, modelValue: 'home' }

function timeline(t) {
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return time
}

// 真实 setup 和 Motion。用固定布局覆盖不同标题宽度、禁用项和首尾限位。
function layout(state) {
    state.width.value = 180
    state.total.value = 300
    state.cells.value = new Map([
        ['home', { center: 30, width: 60 }], ['off', { center: 100, width: 80 }],
        ['rank', { center: 190, width: 100 }], ['news', { center: 270, width: 60 }]
    ])
}

function marker(state) {
    const style = state.markerStyle.value
    const left = Number(/left:([\d.-]+)px/.exec(style)?.[1])
    const width = Number(/width:([\d.-]+)px/.exec(style)?.[1])
    return { center: left + width / 2, width }
}

async function example(t, overrides = {}) {
    const time = timeline(t)
    const page = {}
    const ui = await mount(t, 'tabs', { ...defaults, ...overrides }, {
        ...hooks, onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn }
    })
    layout(ui.state)
    await nextTick()
    async function set(values) { Object.assign(ui.props, values); await nextTick() }
    return { ...ui, ...time, set, page }
}

test('Tabs 点选只通知有效改选，父级回写后才开始移动，快速反向接续当前画面', async t => {
    const { state, set, events, advance, frames } = await example(t, { variant: 'pill' })
    assert.deepEqual(marker(state), { center: 30, width: 56 })
    state.select(options[0])
    state.select(options[1])
    state.select(options[2])
    assert.deepEqual(events, [['update:modelValue', 'rank'], ['change', 'rank']])
    assert.equal(frames.size, 0)
    await set({ modelValue: 'rank' })
    advance(70)
    const before = marker(state)
    assert.ok(before.center > 30 && before.center < 190)
    assert.ok(before.width > 56)
    const scroll = state.target.value
    assert.ok(scroll > 0 && scroll < 100)
    await set({ modelValue: 'home' })
    assert.deepEqual(marker(state), before)
    assert.equal(state.target.value, scroll)
    advance(60)
    assert.ok(marker(state).center < before.center)
    assert.ok(state.target.value < scroll)
    advance(240)
    assert.deepEqual(marker(state), { center: 30, width: 56 })
    assert.equal(state.target.value, 0)
    assert.equal(frames.size, 0)
    assert.equal(events.length, 2)
})

test('Tabs 轮播回传相同目标序号也必须接管点选，旧动画不再改写指示器或滚动位置', async t => {
    const { state, set, advance, frames } = await example(t)
    await set({ modelValue: 'rank' })
    advance(40)
    assert.ok(marker(state).center < 190)
    await set({ progress: 1 })
    assert.deepEqual(marker(state), { center: 190, width: 20 })
    assert.equal(state.target.value, 100)
    assert.equal(frames.size, 0)
    advance(400)
    assert.equal(marker(state).center, 190)
    await set({ progress: null })
    assert.equal(frames.size, 0)
})

test('Tabs 进度跨禁用项、过整数页和折返都直接跟手，落稳清空进度不补间', async t => {
    const { state, set, advance, frames, events } = await example(t)
    for (const [p, center, scroll] of [[.5, 110, 20], [1, 190, 100], [1.5, 230, 120], [1, 190, 100], [.25, 70, 0]]) {
        await set({ progress: p })
        assert.equal(frames.size, 0)
        advance(35)
        assert.equal(marker(state).center, center)
        assert.equal(state.target.value, scroll)
        assert.equal(state.labels.value[1].weight, 0)
    }
    await set({ modelValue: 'rank', progress: null })
    assert.equal(marker(state).center, 190)
    assert.equal(state.target.value, 100)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [])
})

test('Tabs 与真实 Swiper 共用起点、折返和取消进度，松手后没有第二条轨道', async t => {
    const local = timeline(t)
    const Tabs = await loadComponent(mioSource('components/mio-tabs/mio-tabs.uvue'), hooks)
    const enabled = options.filter(item => !item.disabled)
    const current = ref(0), progress = ref(null)
    const changes = [], settled = []
    let state
    const host = { ...Tabs, setup(props, context) {
        state = Tabs.setup(props, context)
        layout(state)
        return () => h('view')
    } }
    const ui = await mountMotionView(t, async (_, engine) => {
        const Swiper = await swiperView(engine)
        return { render: () => h('view', [
            h(host, {
                options, modelValue: enabled[current.value].value, progress: progress.value,
                'onUpdate:modelValue': value => { current.value = enabled.findIndex(item => item.value === value) },
                onChange: value => changes.push(value)
            }),
            h(Swiper, {
                modelValue: current.value, count: enabled.length, height: 160,
                'onUpdate:modelValue': index => { current.value = index },
                onProgress: p => { progress.value = p },
                onSettled: index => { settled.push(index); progress.value = null }
            }, { default: ({ index }) => h('page-' + index) })
        ]) }
    })
    await flush()
    function synced() {
        const p = progress.value ?? current.value
        const expected = p <= 1 ? 30 + p * 160 : 190 + (p - 1) * 80
        assert.ok(Math.abs(marker(state).center - expected) < .001)
        assert.equal(local.frames.size, 0)
    }
    state.select(options[3])
    await flush()
    assert.equal(progress.value, 0)
    synced()
    await ui.advance(70)
    assert.ok(progress.value > 0 && progress.value < 2)
    synced()
    state.select(options[0])
    await flush()
    await ui.advance(25)
    synced()
    await ui.advance(300)
    synced()
    assert.deepEqual(settled, [0])
    assert.deepEqual(changes, ['news', 'home'])
    const track = ui.find('mio-swiper-track')
    track.onTouchstart(finger(180))
    for (const x of [30, 120, 10]) {
        track.onTouchmove(finger(x))
        await nextTick()
        assert.ok(Math.abs(progress.value - (180 - x) / 300) < .0001, JSON.stringify({ x, progress: progress.value }))
        synced()
    }
    track.onTouchcancel(finger(10, 20, 0, true))
    await ui.advance(300)
    synced()
    assert.deepEqual(settled, [0, 0])
    assert.equal(ui.frames.size, 0)
})

test('Tabs 仅必要动效时直接落位，联动保留位置和胶囊宽度，省去拉伸和回弹', async t => {
    const { state, set, advance, frames } = await example(t, { variant: 'pill' })
    await set({ modelValue: 'rank' })
    advance(55)
    assert.equal(frames.size, 1)
    await set({ motion: 'essential' })
    assert.equal(frames.size, 0)
    assert.deepEqual(marker(state), { center: 190, width: 96 })
    assert.equal(state.target.value, 100)
    await set({ progress: .5 })
    assert.deepEqual(marker(state), { center: 110, width: 76 })
    await set({ motion: 'full' })
    assert.equal(marker(state).center, 110)
    assert.ok(marker(state).width > 76)
    await set({ progress: null })
    assert.equal(frames.size, 0)
    await set({ modelValue: 'home' })
    assert.equal(frames.size, 1)
})

test('Tabs 动效随应用、局部和实例逐层覆盖与撤销，同级实例各自播放', async t => {
    const { frames, advance } = timeline(t)
    const Tabs = await loadComponent(mioSource('components/mio-tabs/mio-tabs.uvue'), hooks)
    const first = configNode(Tabs, { ...defaults })
    const second = configNode(Tabs, { ...defaults, motion: 'full' })
    const local = ref()
    mountConfigTree(t, () => [h(Provider, { config: local.value }, first.render), second.render()], { tabs: { motion: 'essential' } })
    layout(first.state)
    layout(second.state)
    await nextTick()
    first.props.modelValue = second.props.modelValue = 'rank'
    await nextTick()
    advance(45)
    assert.equal(marker(first.state).center, 190)
    assert.ok(marker(second.state).center < 190)
    local.value = { motion: 'full' }
    await nextTick()
    first.props.modelValue = 'home'
    await nextTick()
    assert.equal(frames.size, 2)
    first.props.motion = 'essential'
    await nextTick()
    assert.equal(marker(first.state).center, 30)
    assert.equal(frames.size, 1)
    delete first.props.motion
    await nextTick()
    first.props.modelValue = 'news'
    await nextTick()
    assert.equal(frames.size, 2)
    local.value = undefined
    await nextTick()
    assert.equal(marker(first.state).center, 270)
    assert.equal(frames.size, 1)
    advance(300)
    assert.equal(frames.size, 0)
})

test('Tabs 离页、布局重测、切换外观和卸载均释放在播轨道，不重放旧位置', async t => {
    const { state, set, page, frames, advance, unmount } = await example(t)
    await set({ modelValue: 'rank' })
    advance(50)
    page.hide()
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(marker(state).center, 190)
    await set({ modelValue: 'news' })
    page.show()
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(marker(state).center, 270)
    await set({ modelValue: 'rank' })
    advance(50)
    state.width.value = 230
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(state.target.value, 70)
    await set({ modelValue: 'home' })
    advance(50)
    await set({ variant: 'text' })
    assert.equal(frames.size, 0)
    await set({ variant: 'line' })
    await set({ modelValue: 'news' })
    advance(210)
    assert.ok(marker(state).center > 270)
    unmount()
    assert.equal(frames.size, 0)
})

test('Tabs 手动横滑不中断指示器，重复点选只让标题回中，继续翻页逐步消除浏览偏移', async t => {
    const { state, set, advance, events } = await example(t)
    await set({ modelValue: 'rank' })
    advance(50)
    state.rememberScroll()
    const held = state.target.value
    state.onScroll({ detail: { scrollLeft: 60 } })
    advance(300)
    assert.equal(marker(state).center, 190)
    assert.equal(state.target.value, held)
    state.select(options[2])
    assert.equal(state.target.value, 60)
    advance(200)
    assert.equal(state.target.value, 100)
    assert.deepEqual(events, [])
    state.rememberScroll()
    state.onScroll({ detail: { scrollLeft: 60 } })
    await set({ progress: 1.5 })
    assert.equal(state.target.value, 100)
    await set({ progress: 2 })
    assert.equal(state.target.value, 120)
})

test('Tabs 重新量测相同坐标不打断移动，选中项消失后不再写入过期位置', async t => {
    const { state, set, advance, frames } = await example(t)
    await set({ modelValue: 'rank' })
    advance(40)
    layout(state)
    await nextTick()
    assert.equal(frames.size, 1)
    await set({ options: options.filter(item => item.value !== 'rank') })
    assert.equal(state.markerStyle.value, '')
    assert.equal(frames.size, 0)
    await set({ options: [] })
    assert.equal(state.target.value, 0)
    assert.equal(state.cells.value.size, 0)
    assert.equal(state.total.value, 0)
    await set({ options, modelValue: 'news' })
    assert.equal(state.markerStyle.value, '')
    layout(state)
    await nextTick()
    assert.equal(marker(state).center, 270)
    assert.equal(frames.size, 0)
})

test('Tabs 先浏览到末端再跨页点选，标题栏不会先退回开头再移到末端', async t => {
    const { state, set, frames } = await example(t)
    state.rememberScroll()
    state.onScroll({ detail: { scrollLeft: 120 } })
    await set({ modelValue: 'news', progress: 0 })
    for (const progress of [0, .3, .75, 1, 1.5, 2, null]) {
        await set({ progress })
        assert.equal(state.target.value, 120)
    }
    assert.equal(frames.size, 0)
})

test('Tabs 必要动效下重复点选仍回中，随后开始的新手势能撤销未提交的回中', async t => {
    const { state, frames, events } = await example(t, { modelValue: 'rank', motion: 'essential' })
    function browse(left) {
        state.rememberScroll()
        state.onScroll({ detail: { scrollLeft: left } })
    }
    browse(60)
    state.select(options[2])
    assert.equal(state.target.value, 60)
    await nextTick()
    assert.equal(state.target.value, 100)
    browse(40)
    state.select(options[2])
    browse(38)
    await nextTick()
    assert.notEqual(state.target.value, 100)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [])
})

test('Tabs 纯文字在不需滚动时不启帧，整组禁用和无效进度不产生额外事件', async t => {
    const { state, set, advance, frames, events } = await example(t, { variant: 'text', disabled: true })
    state.width.value = 400
    await nextTick()
    state.select(options[3])
    assert.deepEqual(events, [])
    await set({ modelValue: 'rank', progress: NaN })
    assert.equal(state.position.value, 1)
    assert.equal(frames.size, 0)
    await set({ progress: 99 })
    assert.equal(state.position.value, 2)
    await set({ progress: -20 })
    assert.equal(state.position.value, 0)
    await set({ progress: null, disabled: false })
    state.width.value = 180
    await nextTick()
    state.onScroll({ detail: { scrollLeft: 100 } })
    await set({ modelValue: 'home' })
    advance(50)
    assert.ok(state.target.value > 0 && state.target.value < 100)
    state.rememberScroll()
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [])
})

test('Tabs 默认样式、平台、局部和实例逐项覆盖与撤销，禁用状态同步标题、插槽和事件', async t => {
    const { createTabsEdge } = await import(mioSource('components/mio-tabs/core/tabs-edge.ts', new Set(['WEB'])))
    const Tabs = await loadComponent(mioSource('components/mio-tabs/mio-tabs.uvue'), { ...hooks, createTabsEdge })
    const app = ref(), local = ref()
    const a = configNode(Tabs, { ...defaults })
    const b = configNode(Tabs, { ...defaults })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, a.render), b.render()], app)
    layout(a.state)
    layout(b.state)
    await nextTick()
    const state = a.state
    const primary = state.accent.value
    const standard = state.viewportMaskStyle.value
    assert.match(standard, /mask-image/)
    assert.equal(state.variant.value, 'line')
    assert.equal(state.labels.value[0].weight, 1)
    assert.equal(state.labels.value[1].color, state.palette.value.disabledColor)
    app.value = { disabled: true, tabs: { variant: 'text', activeColor: '#986244', edgeFade: false,
        platform: { app: { variant: 'line' }, 'app-ios': { variant: 'pill' } } } }
    await nextTick()
    assert.equal(marker(state).width, 56)
    assert.match(state.markerStyle.value, /opacity:0.35/)
    assert.equal(state.accent.value.toLowerCase(), '#986244')
    assert.equal(state.viewportMaskStyle.value, '')
    assert.ok(state.labels.value.every(label => label.disabled && !label.weight && label.color === state.palette.value.disabledColor))
    state.select(options[2])
    assert.deepEqual(a.events, [])
    local.value = { disabled: false, tabs: { variant: 'line', activeColor: '#087F79', edgeFade: 'blur' } }
    await nextTick()
    assert.equal(marker(state).width, 20)
    assert.doesNotMatch(state.markerStyle.value, /opacity/)
    assert.equal(state.accent.value.toLowerCase(), '#087f79')
    assert.match(state.viewportMaskStyle.value, /--mio-tabs-right:20px/)
    assert.equal(b.state.viewportMaskStyle.value, '')
    assert.ok(b.state.disabled.value)
    state.select(options[1])
    state.select(options[2])
    assert.deepEqual(a.events, [['update:modelValue', 'rank'], ['change', 'rank']])
    local.value.tabs.disabled = true
    Object.assign(a.props, { variant: 'text', activeColor: '', edgeFade: false, disabled: false })
    await nextTick()
    assert.equal(state.variant.value, 'text')
    assert.equal(state.accent.value, primary)
    assert.equal(state.viewportMaskStyle.value, '')
    assert.equal(state.disabled.value, false)
    assert.ok(state.labels.value[1].disabled)
    for (const key of ['variant', 'activeColor', 'edgeFade', 'disabled']) delete a.props[key]
    await nextTick()
    assert.match(state.viewportMaskStyle.value, /--mio-tabs-right/)
    assert.equal(state.variant.value, 'line')
    assert.equal(state.disabled.value, true)
    assert.equal(state.accent.value.toLowerCase(), '#087f79')
    local.value = undefined
    await nextTick()
    assert.equal(marker(state).width, 56)
    assert.equal(state.viewportMaskStyle.value, '')
    app.value = undefined
    await nextTick()
    assert.equal(state.disabled.value, false)
    assert.equal(state.variant.value, 'line')
    assert.equal(state.accent.value, primary)
    assert.equal(state.viewportMaskStyle.value, standard)
})

// 延迟提交真实 setup 发起的选择器查询，模拟原生布局跨帧返回。
function queries(t) {
    const saved = Object.getOwnPropertyDescriptor(uni, 'createSelectorQuery')
    const queue = []
    uni.createSelectorQuery = () => ({
        in() { return this }, select() { return this }, selectAll() { return this }, boundingClientRect() { return this },
        exec(fn) { queue.push((width, items) => fn([{ width }, items?.map(width => ({ width }))])) }
    })
    t.after(() => {
        if (saved) Object.defineProperty(uni, 'createSelectorQuery', saved)
        else delete uni.createSelectorQuery
    })
    return queue
}

test('Tabs 长标题按可视区和两侧渐隐限宽，缩窄和放宽后均用最终宽度定位', async t => {
    const queue = queries(t)
    const { state } = await mount(t, 'tabs', { ...defaults, modelValue: 'rank', variant: 'pill' }, hooks)
    await nextTick()
    queue.shift()(334, [54, 54, 761, 54])
    await nextTick()
    assert.equal(state.labelWidth.value, 270)
    assert.equal(state.markerStyle.value, '')
    queue.shift()(334, [54, 54, 294, 54])
    await nextTick()
    assert.deepEqual(marker(state), { center: 255, width: 290 })
    assert.equal(state.target.value, 88)
    for (const [viewport, before, after] of [[218, 294, 178], [550, 178, 510]]) {
        state.refresh()
        state.refresh()
        await nextTick()
        assert.equal(queue.length, 1)
        queue.shift()(viewport, [54, 54, before, 54])
        await nextTick()
        assert.equal(state.labelWidth.value, after - 24)
        queue.shift()(viewport, [54, 54, after, 54])
        await nextTick()
        assert.deepEqual(marker(state), { center: 108 + after / 2, width: after - 4 })
        assert.equal(state.target.value, 88)
        assert.equal(queue.length, 0)
    }
})

test('Tabs 无效量测只重试一次，自定义标题按实测宽度定位，刷新和卸载撤销待执行的重试', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const queue = queries(t)
    const { state, unmount } = await mount(t, 'tabs', { ...defaults, variant: 'pill' }, hooks, {
        item: () => h('view')
    })
    await flush()
    queue.shift()(0)
    t.mock.timers.tick(48)
    await flush()
    queue.shift()(180, [60, 80])
    t.mock.timers.tick(100)
    await flush()
    assert.equal(queue.length, 0)
    assert.equal(state.markerStyle.value, '')
    state.refresh()
    await flush()
    queue.shift()(180, [60, 0, 80, 60])
    state.refresh()
    await flush()
    queue.shift()(180, [210, 60, 80, 60])
    t.mock.timers.tick(100)
    await flush()
    assert.deepEqual(marker(state), { center: 105, width: 206 })
    assert.equal(queue.length, 0)
    state.refresh()
    await flush()
    queue.shift()(0)
    unmount()
    t.mock.timers.tick(100)
    await flush()
    assert.equal(queue.length, 0)
})

test('Tabs 同长度重排、改名、头插与清空丢弃旧读数和迟到点击，原地禁用不占页号', async t => {
    const time = timeline(t)
    const queue = queries(t)
    const { state, props, events } = await mount(t, 'tabs', { modelValue: 'home', options: structuredClone(options) }, hooks)
    await flush()
    queue.shift()(180, [60, 80, 100, 60])
    await nextTick()
    props.modelValue = 'rank'
    await nextTick()
    time.advance(70)
    assert.equal(time.frames.size, 1)
    state.refresh()
    await flush()
    const stale = queue.shift()
    props.options.reverse()
    await flush()
    assert.equal(time.frames.size, 0)
    assert.equal(state.markerStyle.value, '')
    queue.shift()(180, [60, 100, 80, 60])
    await nextTick()
    assert.equal(marker(state).center, 110)
    assert.equal(state.target.value, 20)
    stale(300, [60, 80, 100, 60])
    assert.equal(state.width.value, 180)
    assert.equal(marker(state).center, 110)
    const news = props.options[0]
    props.options[0].label = '最新消息'
    await flush()
    const previous = queue.shift()
    props.options.unshift({ value: 'first', label: '新增' })
    await flush()
    previous(180, [84, 100, 80, 60])
    assert.equal(state.markerStyle.value, '')
    queue.shift()(180, [56, 84, 100, 80, 60])
    await nextTick()
    assert.equal(marker(state).center, 190)
    assert.equal(state.position.value, 2)
    props.options[1] = { ...news, disabled: true }
    await flush()
    state.select(news)
    assert.equal(state.position.value, 1)
    assert.equal(marker(state).center, 190)
    assert.equal(time.frames.size, 0)
    props.options[2].disabled = true
    await flush()
    assert.equal(state.markerStyle.value, '')
    assert.equal(state.position.value, -1)
    props.options.splice(0)
    await flush()
    for (const late of queue) late(180, [56, 84, 100, 80, 60])
    state.select(news)
    assert.equal(state.cells.value.size, 0)
    assert.equal(state.trackStyle.value, '')
    assert.equal(state.total.value, 0)
    assert.equal(state.target.value, 0)
    assert.deepEqual(events, [])
})

test('Tabs 示例按频道身份恢复页号，等量重排取消旧进度，禁用或移除后取邻项', async t => {
    const { state: demo } = await mount(t, 'pages/component/tabs.uvue')
    demo.active.value = 'rank'
    const revision = demo.pageRevision.value
    demo.progress.value = .6
    demo.toggleTitle()
    await nextTick()
    assert.ok(demo.pages.value[2].label.length > 20)
    assert.equal(demo.progress.value, .6)
    demo.prepend()
    await nextTick()
    assert.equal(demo.active.value, 'rank')
    assert.equal(demo.current.value, 3)
    assert.equal(demo.progress.value, null)
    demo.progress.value = 2.75
    demo.reverse()
    await nextTick()
    assert.equal(demo.pageRevision.value, revision + 1)
    assert.equal(demo.active.value, 'rank')
    assert.equal(demo.progress.value, null)
    demo.disableActive()
    await nextTick()
    assert.equal(demo.active.value, 'follow')
    demo.removeActive()
    await nextTick()
    assert.equal(demo.active.value, 'home')
    demo.current.value = demo.pages.value.length - 1
    demo.removeActive()
    await nextTick()
    assert.equal(demo.active.value, 'home')
    for (let i = demo.pages.value.length; i > 0; i--) {
        demo.removeActive()
        await nextTick()
    }
    assert.equal(demo.current.value, 0)
    assert.equal(demo.active.value, '')
    assert.equal(demo.pages.value.length, 0)
    demo.reset()
    await nextTick()
    assert.equal(demo.active.value, 'home')
    assert.equal(demo.pages.value.length, 6)
})

test('Tabs 加长选中标题时先扩展轨道，再按新滚动上限居中', async t => {
    const queue = queries(t)
    const Tabs = await loadComponent(mioSource('components/mio-tabs/mio-tabs.uvue'), hooks)
    const rows = ref(['推荐', '关注', '活动', '本周排行榜', '消息', '放送日历', '收藏']
        .map((label, i) => ({ label, value: String(i) })))
    const requests = []
    // 与 scroll-view 一样，先接收父级滚动属性，再更新内部轨道宽度。
    let limit = 0, target = 0
    const Host = { ...Tabs, setup(props, context) {
        const state = Tabs.setup(props, context)
        return () => {
            if (target !== state.target.value) {
                target = state.target.value
                requests.push([target, Math.min(limit, target)])
            }
            limit = Math.max(0, state.total.value - state.width.value)
            return h('view')
        }
    } }
    mountConfigTree(t, () => h(Host, { options: rows.value, modelValue: '3' }))
    await flush()
    queue.shift()(334, [54, 54, 54, 99, 54, 84, 54])
    await flush()
    rows.value[3].label += ' · 值得收藏的本周新番与人气动画放送指南'
    await flush()
    queue.shift()(334, [54, 54, 54, 294, 54, 84, 54])
    await flush()
    assert.deepEqual(requests, [[44.5, 44.5], [142, 142]])
})

test('Tabs 同一实例共用尺寸观察，进度和换色不量测，隐藏与卸载释放观察并拒绝晚回', async t => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'UniResizeObserver')
    const observers = new Set()
    globalThis.UniResizeObserver = class {
        items = new Set()
        constructor(callback) { this.resize = callback; observers.add(this) }
        observe(item) { this.items.add(item) }
        disconnect() { observers.delete(this) }
    }
    t.after(() => {
        if (saved) Object.defineProperty(globalThis, 'UniResizeObserver', saved)
        else delete globalThis.UniResizeObserver
    })
    const queue = queries(t)
    const { state, set, page, unmount } = await example(t)
    state.viewport.value = {}
    state.itemElements.value = options.map(() => ({}))
    await flush()
    assert.equal(observers.size, 1)
    const first = [...observers][0]
    assert.equal(first.items.size, 5)
    queue.shift()(180, [60, 80, 100, 60])
    for (let i = 0; i <= 60; i++) await set({ progress: i / 30 })
    await set({ activeColor: 'success', disabled: true, edgeFade: false, options: structuredClone(options) })
    await flush()
    assert.equal(queue.length, 0)
    first.resize()
    first.resize()
    await flush()
    assert.equal(queue.length, 1)
    page.hide()
    await nextTick()
    assert.equal(observers.size, 0)
    queue.shift()(230, [60, 80, 100, 60])
    state.refresh()
    await flush()
    assert.equal(queue.length, 0)
    assert.equal(state.width.value, 180)
    page.show()
    await flush()
    assert.equal(observers.size, 1)
    assert.equal(queue.length, 1)
    queue.shift()(230, [60, 80, 100, 60])
    state.refresh()
    await flush()
    unmount()
    assert.equal(observers.size, 0)
    queue.shift()(280, [60, 80, 100, 60])
    assert.equal(state.width.value, 230)
})
