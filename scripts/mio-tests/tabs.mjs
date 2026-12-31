import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, ref, watch } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { finger, swiperView } from './swiper-view.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const options = [
    { label: '推荐', value: 'home' }, { label: '禁用', value: 'off', disabled: true },
    { label: '本周排行榜', value: 'rank' }, { label: '消息', value: 'news' }
]
const hooks = {
    onResize() {}, onPageHide() {}, onPageShow() {}, useMioTheme: () => ({ isDark: false }),
    // 蒙版有单独的跨端用例，这里不加载原生插件。
    createTabsEdge: () => ref(''), createMotion: () => createMotionEngine()
}
const defaults = { options, modelValue: 'home' }

function timeline(t) {
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return time
}

function element() {
    const styles = {}, writes = []
    return { styles, writes, isConnected: true, style: {
        setProperty(key, value) { styles[key] = value; writes.push([key, value]) }
    } }
}

// 无模板的 setup 也给出真实可写的目标，断言最终渲染属性。
function targets(state) {
    if (state.scroller.value) return
    state.scroller.value = { ...element(), tagName: 'SCROLL-VIEW', scrollLeft: 0 }
    // 模拟模板在 v-if 成立时创建节点，移除时刻意留下旧引用，验证微信也能正确解绑。
    watch(state.visible, show => { if (show) state.markerElement.value = element() }, { immediate: true })
}

// 真实 setup 和 Motion。用固定布局覆盖不同标题宽度、禁用项和首尾限位。
function layout(state) {
    targets(state)
    state.width.value = 180
    state.total.value = 300
    state.cells.value = new Map([
        ['home', { center: 30, width: 60 }], ['off', { center: 100, width: 80 }],
        ['rank', { center: 190, width: 100 }], ['news', { center: 270, width: 60 }]
    ])
}

function marker(state) {
    const style = state.markerStyle.value
    const transform = state.markerElement.value.styles.transform
    const left = parseFloat(transform.split('(')[1])
    const scale = parseFloat(transform.split('scale(')[1])
    const width = parseFloat(style.width)
    return { center: left + width / 2, width: width * scale }
}

async function example(t, overrides = {}, createMotion = hooks.createMotion) {
    const time = timeline(t)
    const page = {}
    const ui = await mount(t, 'tabs', { ...defaults, ...overrides }, {
        ...hooks, createMotion, onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn }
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
    const scroll = state.scroller.value.scrollLeft
    assert.ok(scroll > 0 && scroll < 100)
    await set({ modelValue: 'home' })
    assert.deepEqual(marker(state), before)
    assert.equal(state.scroller.value.scrollLeft, scroll)
    advance(60)
    assert.ok(marker(state).center < before.center)
    assert.ok(state.scroller.value.scrollLeft < scroll)
    advance(240)
    assert.deepEqual(marker(state), { center: 30, width: 56 })
    assert.equal(state.scroller.value.scrollLeft, 0)
    assert.equal(frames.size, 0)
    assert.equal(events.length, 2)
})

test('Tabs 真实默认标题只在点选两端渐变，折返从当前色接续，外部进度按有效页直接混色', async t => {
    const queue = queries(t)
    const modelValue = ref('home'), progress = ref(null), disabled = ref(false)
    const ui = await mountMotionView(t, async (_, createMotion) => {
        const Label = await view('mio-tabs/parts/tab-label')
        const Tabs = await view('mio-tabs/mio-tabs', { ...hooks, createMotion }, { 'tab-label': Label })
        return { render: () => h(Tabs, { options, modelValue: modelValue.value, progress: progress.value,
            disabled: disabled.value, activeColor: '#2859e1' }) }
    })
    await flush()
    queue.shift()(180, [60, 80, 100, 60])
    await nextTick()
    const items = ui.find('mio-tabs-track').children.filter(x => x.class === 'mio-tabs-item')
    const colors = () => items.map(item => ui.find('mio-tabs-label', item).style.color)
    const [active, blocked, inactive] = colors()
    assert.equal(active, 'rgba(40,89,225,1)')
    assert.equal(new Set(colors()).size, 3)
    modelValue.value = 'news'
    await nextTick()
    await ui.advance(55)
    const mid = colors()
    assert.equal(mid[1], blocked)
    assert.equal(mid[2], inactive)
    for (const color of [mid[0], mid[3]]) assert.ok(![active, inactive, blocked].includes(color))
    modelValue.value = 'home'
    await nextTick()
    assert.deepEqual(colors(), mid)
    await ui.advance(40)
    progress.value = .5
    await nextTick()
    const half = 'rgba(60,87,156,1)'
    assert.deepEqual(colors(), [half, blocked, half, inactive])
    assert.equal(ui.frames.size, 0)
    assert.equal(ui.find('mio-tabs-scroll').scrollLeft, 20)
    disabled.value = true
    await nextTick()
    assert.deepEqual(colors(), Array(4).fill(blocked))
    disabled.value = false
    progress.value = null
    await nextTick()
    assert.deepEqual(colors(), [active, blocked, inactive, inactive])
})

test('Tabs 原生点选一组指令驱动滚动、指示条和文字，快速折返只读一次，基座拒绝后整组回退', async t => {
    const plans = [], commands = [], open = new Set()
    let frame, reads = 0, reject = false
    const backend = createBridge({
        prepareMotionNode() { return true }, listenMotionScenes() {},
        attachMotionScene(id, json) {
            const plan = JSON.parse(json)
            plans.push(plan)
            open.add(id)
            frame = { revision: 0, positions: plan.inputs.map(() => 0), events: [] }
            return true
        },
        updateMotionScene(id, json) {
            const command = JSON.parse(json)
            commands.push(command)
            frame = { revision: command.revision, positions: command.tracks.map(t => t.position), events: [] }
            return !reject
        },
        readMotionScene() { reads++; return JSON.stringify(frame) },
        stopMotion(id) { open.delete(id) }
    })
    const { state, frames, set, advance, unmount } = await example(t, { variant: 'pill' }, () => createMotionEngine({}, backend))
    const words = options.map(() => element())
    options.forEach(({ value }, i) => state.motion.registerTitle(value, words[i]))
    await nextTick()
    const count = plans.length
    assert.equal(open.size, 1)
    assert.deepEqual(plans.at(-1).layers.map(layer => layer.bindings.map(b => b.key)),
        [['scrollLeft'], ['x', 'scaleX'], ['color'], ['color'], ['color'], ['color']])
    commands.length = reads = 0
    await set({ modelValue: 'news', options: structuredClone(options) })
    advance(75)
    assert.deepEqual([commands.length, reads, frames.size, plans.length], [1, 0, 0, count])
    assert.ok(words.every(node => !node.writes.length))
    // 逻辑时钟走了 75ms，平台真正提交到 48ms。下一次改选只能从已提交的位置折返。
    const moving = commands[0].tracks
    frame.positions = moving.map(track => Math.min(track.duration, 48))
    await set({ modelValue: 'home' })
    assert.deepEqual([commands.length, reads, frames.size, plans.length], [2, 1, 0, count])
    const scroll = commands[1].tracks[0].spans[0]
    assert.ok(Math.abs(scroll.from - 120 * (1 - (1 - 48 / 180) ** 2)) < .01)
    assert.equal(scroll.to, 0)
    await set({ progress: .5 })
    assert.equal(commands.length, 3)
    assert.ok(commands.at(-1).tracks.every(track => track.direction === 0))
    await set({ progress: null })
    reject = true
    await set({ modelValue: 'rank' })
    assert.equal(open.size, 0)
    assert.equal(frames.size, 1)
    advance(310)
    assert.deepEqual(marker(state), { center: 190, width: 96 })
    assert.equal(state.scroller.value.scrollLeft, 100)
    assert.notEqual(words[0].styles.color, words[2].styles.color)
    unmount()
    assert.equal(frames.size, 0)
})

test('Tabs 轮播回传相同目标序号也必须接管点选，旧动画不再改写指示器或滚动位置', async t => {
    const { state, set, advance, frames } = await example(t)
    await set({ modelValue: 'rank' })
    advance(40)
    assert.ok(marker(state).center < 190)
    await set({ progress: 1 })
    assert.deepEqual(marker(state), { center: 190, width: 20 })
    assert.equal(state.scroller.value.scrollLeft, 100)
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
        assert.equal(state.scroller.value.scrollLeft, scroll)
        assert.equal(state.labels.value[1].weight, 0)
    }
    await set({ modelValue: 'rank', progress: null })
    assert.equal(marker(state).center, 190)
    assert.equal(state.scroller.value.scrollLeft, 100)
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
    assert.equal(state.scroller.value.scrollLeft, 100)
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
    assert.equal(state.scroller.value.scrollLeft, 70)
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
    const held = state.scroller.value.scrollLeft
    state.onScroll({ detail: { scrollLeft: 60 } })
    advance(300)
    assert.equal(marker(state).center, 190)
    assert.equal(state.scroller.value.scrollLeft, held)
    state.select(options[2])
    assert.equal(state.scroller.value.scrollLeft, 60)
    advance(200)
    assert.equal(state.scroller.value.scrollLeft, 100)
    assert.deepEqual(events, [])
    state.rememberScroll()
    state.onScroll({ detail: { scrollLeft: 60 } })
    await set({ progress: 1.5 })
    assert.equal(state.scroller.value.scrollLeft, 100)
    await set({ progress: 2 })
    assert.equal(state.scroller.value.scrollLeft, 120)
})

test('Tabs 手动浏览后重绑色板不抢滚动，重复点选不重启尚未结束的指示器动画', async t => {
    const { state, set, advance, frames, events } = await example(t)
    const bar = state.scroller.value
    await set({ modelValue: 'rank' })
    advance(80)
    state.rememberScroll()
    bar.scrollLeft = 37
    state.onScroll({ detail: { scrollLeft: 37 } })
    await set({ activeColor: '#cb1559', options: structuredClone(options) })
    assert.equal(bar.scrollLeft, 37)
    const before = marker(state)
    state.select(options[2])
    assert.deepEqual(marker(state), before)
    advance(100)
    assert.deepEqual(marker(state), { center: 190, width: 20 })
    assert.ok(bar.scrollLeft > 37 && bar.scrollLeft < 100)
    advance(100)
    assert.equal(bar.scrollLeft, 100)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [])
})

test('Tabs 切纯文字时主动解除旧标记，重排和替换同值节点后仍只写新标题', async t => {
    const { state, set, advance, frames } = await example(t)
    const nodes = options.map(() => element())
    const release = options.map(({ value }, i) => state.motion.registerTitle(value, nodes[i]))
    await nextTick()
    const active = nodes[0].styles.color, inactive = nodes[3].styles.color
    const orphan = state.markerElement.value
    await set({ variant: 'text' })
    assert.equal(state.markerElement.value, null)
    orphan.style = null
    await set({ modelValue: 'news' })
    advance(220)
    assert.equal(state.scroller.value.scrollLeft, 120)
    assert.equal(nodes[3].styles.color, active)
    assert.equal(nodes[0].styles.color, inactive)
    // 微信重排时可能先释放旧样式，后送达新的标题与指示条引用。
    nodes[3].style = null
    state.markerElement.value = orphan
    await set({ options: structuredClone(options) })
    state.markerElement.value = null
    const next = element()
    state.motion.registerTitle('news', next)
    release[3]()
    await nextTick()
    const written = nodes[3].writes.length
    await set({ options: options.slice().reverse(), variant: 'line' })
    state.cells.value = new Map([
        ['news', { center: 30, width: 60 }], ['rank', { center: 110, width: 100 }],
        ['off', { center: 200, width: 80 }], ['home', { center: 270, width: 60 }]
    ])
    await nextTick()
    assert.equal(marker(state).center, 30)
    assert.equal(next.styles.color, active)
    await set({ progress: 1 })
    assert.equal(marker(state).center, 110)
    assert.equal(nodes[2].styles.color, active)
    assert.equal(next.styles.color, inactive)
    assert.equal(nodes[3].writes.length, written)
    assert.equal(frames.size, 0)
})

test('Tabs 微信只传滚动偏移，清空在播标题时不在节点移除期间回写旧样式', async t => {
    const mp = new Set(['MP-WEIXIN'])
    const entry = mioSource('components/mio-tabs/mio-tabs.uvue')
    const source = preprocess(entry, mp)
    assert.match(source, /@scroll="tabsScroll\.read"/)
    assert.doesNotMatch(source, /@scroll="onScroll"/)
    assert.doesNotMatch(preprocess(entry, new Set(['WEB'])), /tabsScroll|weixin\.wxs/)
    const wxs = {}
    Function('module', readFileSync(mioSource('components/mio-tabs/core/platform/weixin.wxs'), 'utf8'))(wxs)
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts', mp))
    const time = frameClock()
    const { state, props } = await mount(t, 'tabs', { ...defaults }, {
        ...hooks, createMotion: () => createMotionEngine({}, undefined, time.clock)
    }, {}, mp)
    const offsets = []
    state.scroller.value = { ...element(), tagName: 'SCROLL-VIEW', getAttribute: () => 'tabs',
        scrollTo({ left }) { offsets.push(left) } }
    state.markerElement.value = element()
    layout(state)
    const labels = options.map(() => element())
    const release = options.map(({ value }, i) => state.motion.registerTitle(value, labels[i]))
    await nextTick()
    wxs.exports.read({ detail: { scrollLeft: 63 }, get target() { throw Error('不能访问滚动节点') } }, {
        callMethod(name, value) { state.methods[name](value) }
    })
    assert.equal(state.actual.value, 63)
    props.modelValue = 'rank'
    await nextTick()
    assert.equal(offsets.at(-1), 63)
    // 只推进时钟，模拟两帧之间卸下整行。取消操作也不能在旧节点上发起 setData。
    time.clock.now = () => 45
    const out = state.markerElement.value
    const count = out.writes.length
    release.forEach(remove => remove())
    assert.equal(out.writes.length, count)
    props.options = []
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(offsets.at(-1), 0)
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
    assert.equal(state.scroller.value.scrollLeft, 0)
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
        assert.equal(state.scroller.value.scrollLeft, 120)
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
    assert.equal(state.scroller.value.scrollLeft, 60)
    await nextTick()
    assert.equal(state.scroller.value.scrollLeft, 100)
    browse(40)
    state.select(options[2])
    browse(38)
    await nextTick()
    assert.notEqual(state.scroller.value.scrollLeft, 100)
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
    assert.ok(state.scroller.value.scrollLeft > 0 && state.scroller.value.scrollLeft < 100)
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
    assert.equal(state.markerStyle.value.opacity, .35)
    assert.equal(state.accent.value.toLowerCase(), '#986244')
    assert.equal(state.viewportMaskStyle.value, '')
    assert.ok(state.labels.value.every(label => label.disabled && !label.weight && label.color === state.palette.value.disabledColor))
    state.select(options[2])
    assert.deepEqual(a.events, [])
    local.value = { disabled: false, tabs: { variant: 'line', activeColor: '#087F79', edgeFade: 'blur' } }
    await nextTick()
    assert.equal(marker(state).width, 20)
    assert.equal(state.markerStyle.value.opacity, undefined)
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

test('Tabs 等值外壳样式保留在途量测，原地改宽、换类和清空样式才重测', async t => {
    const queue = queries(t)
    const { state, props } = await mount(t, 'tabs', { ...defaults, rootStyle: 'width: 320px' }, hooks)
    await flush()
    const first = queue.shift()
    for (let i = 0; i < 10; i++) {
        props.rootStyle = ['width: 100%', { width: '320px' }]
        await flush()
    }
    assert.equal(queue.length, 0)
    const widths = [60, 80, 100, 60]
    first(320, widths)
    assert.equal(state.width.value, 320)
    props.rootStyle[1].width = '240px'
    await flush()
    queue.shift()(240, widths)
    assert.equal(state.width.value, 240)
    props.rootClass = 'inset'
    await flush()
    queue.shift()(216, widths)
    assert.equal(state.width.value, 216)
    props.rootStyle = undefined
    await flush()
    queue.shift()(300, widths)
    assert.equal(state.width.value, 300)
    assert.equal(queue.length, 0)
})

test('Tabs 长标题按可视区和两侧渐隐限宽，缩窄和放宽后均用最终宽度定位', async t => {
    const queue = queries(t)
    const { state } = await mount(t, 'tabs', { ...defaults, modelValue: 'rank', variant: 'pill' }, hooks)
    targets(state)
    await nextTick()
    queue.shift()(334, [54, 54, 761, 54])
    await nextTick()
    assert.equal(state.labelWidth.value, 270)
    assert.equal(state.markerStyle.value, '')
    queue.shift()(334, [54, 54, 294, 54])
    await nextTick()
    assert.deepEqual(marker(state), { center: 255, width: 290 })
    assert.equal(state.scroller.value.scrollLeft, 88)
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
        assert.equal(state.scroller.value.scrollLeft, 88)
        assert.equal(queue.length, 0)
    }
})

test('Tabs 无效量测只重试一次，自定义标题按实测宽度定位，刷新和卸载撤销待执行的重试', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const queue = queries(t)
    const { state, unmount } = await mount(t, 'tabs', { ...defaults, variant: 'pill' }, hooks, {
        item: () => h('view')
    })
    targets(state)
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
    targets(state)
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
    assert.equal(state.scroller.value.scrollLeft, 20)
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
    assert.equal(state.scroller.value.scrollLeft, 0)
    assert.deepEqual(events, [])
})

test('Tabs 示例按频道身份恢复页号，等量重排取消旧进度，禁用或移除后取邻项', async t => {
    const { state: demo } = await mount(t, 'pages/component/tabs.uvue')
    demo.active.value = 'rank'
    const revision = demo.pageRevision.value
    const pager = demo.pager
    assert.equal(pager.preview, null)
    demo.toggleTitle()
    await nextTick()
    assert.ok(demo.pages.value[2].label.length > 20)
    assert.equal(demo.pager, pager)
    assert.equal(demo.pageRevision.value, revision)
    demo.prepend()
    await nextTick()
    assert.equal(demo.active.value, 'rank')
    assert.equal(demo.current.value, 3)
    assert.equal(demo.pageRevision.value, revision)
    demo.reverse()
    await nextTick()
    assert.equal(demo.pageRevision.value, revision + 1)
    assert.equal(demo.active.value, 'rank')
    assert.equal(demo.pager, pager)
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
    // 记录命令下发时容器可用的上限，验证是在轨道布局更新后定位。
    let limit = 0, target = 0
    const Host = { ...Tabs, setup(props, context) {
        const state = Tabs.setup(props, context)
        state.scroller.value = { ...element(), tagName: 'SCROLL-VIEW',
            get scrollLeft() { return target },
            set scrollLeft(value) {
                if (target !== value) requests.push([value, Math.min(limit, value)])
                target = Math.min(limit, value)
            }
        }
        return () => {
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

test('Android 原生渐隐下只在手动浏览交接时读滚动位置，不回传逐帧滚动事件', async t => {
    const android = new Set(['APP', 'APP-ANDROID'])
    const { state, props } = await mount(t, 'tabs', defaults, hooks, {}, android)
    layout(state)
    await nextTick()
    const scroll = state.scroller.value
    assert.equal(state.actual.value, 0)
    state.rememberScroll()
    scroll.scrollLeft = 42
    assert.equal(state.actual.value, 42)
    scroll.scrollLeft = 85
    assert.equal(state.actual.value, 85)
    props.progress = .25
    await nextTick()
    assert.equal(scroll.scrollLeft, 63.75)
    props.progress = 1
    await nextTick()
    assert.equal(scroll.scrollLeft, 100)
    const file = mioSource('components/mio-tabs/mio-tabs.uvue')
    assert.doesNotMatch(preprocess(file, android), /@scroll=/)
    assert.match(preprocess(file, new Set(['APP', 'APP-IOS'])), /@scroll="onScroll"/)
})
