import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { getCurrentInstance, h, reactive, ref, shallowRef, watch } from 'vue'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource, preprocess } from './runtime.mjs'
import { nativeSwiper } from './swiper-native.mjs'
import { finger, swiperView } from './swiper-view.mjs'

const { usePagerLink, pagerSource } = await import(mioSource('shared/mio/pager-link.ts'))
const rows = [
    { value: 'a', label: '首页' }, { value: 'x', label: '禁用', disabled: true },
    { value: 'b', label: '本周排行榜' }, { value: 'c', label: '我的' }
]
const ids = ['a', 'b', 'c']
const x = node => parseFloat(node.style.transform.split('(')[1])
const close = (a, b, e = .001) => assert.ok(Math.abs(a - b) < e, a + ' ≠ ' + b)

// 仅固定窗口和标题的量测结果，两个组件、手势、标题子组件和场景均使用实际实现。
async function pair(t, driver = {}, input = {}) {
    const pager = usePagerLink()
    const model = reactive({ tabs: pager, swiper: pager, current: 0, accept: true, listen: false,
        rows, showTabs: true, showSwiper: true, limits: { min: 5, max: 7 }, ...input })
    const api = shallowRef()
    const hooks = {}
    const page = { onPageHide(fn) { hooks.hide = fn }, onPageShow(fn) { hooks.show = fn } }
    const positions = [], settled = []
    const cells = shallowRef(new Map([['a', { center: 30, width: 60 }], ['x', { center: 100, width: 80 }],
        ['b', { center: 190, width: 100 }], ['c', { center: 270, width: 60 }]]))
    let tabs
    const ui = await mountMotionView(t, async (_, make) => {
        const createMotion = driver.engine ?? make
        const Swiper = await swiperView(createMotion, page)
        const Label = await view('mio-tabs/parts/tab-label')
        const Tabs = await view('mio-tabs/mio-tabs', {
            ...page, createMotion, onResize() {}, useMioTheme: () => ({ isDark: false }),
            createTabsEdge: () => ref(''), useTabsLayout: () => ({
                cells, width: ref(180), total: ref(300), viewport: shallowRef(), itemElements: ref([]),
                labelWidth: ref(160), trackStyle: ref(''), refresh() {}
            })
        }, { 'tab-label': Label })
        const setup = Tabs.setup
        Tabs.setup = (props, context) => (tabs = setup(props, context))
        return { render: () => h('view', [
            model.showTabs && h(Tabs, {
                pager: model.tabs, options: model.rows, variant: model.variant, progress: model.progress,
                motion: model.motion, disabled: model.disabled, modelValue: ids[model.current], activeColor: '#2859e1',
                'onUpdate:modelValue': value => { if (model.accept) model.current = ids.indexOf(value) }
            }, model.custom ? { item: ({ item, weight }) => h('slot-' + item.value, { weight }) } : {}),
            model.showSwiper && h(Swiper, {
                ...model.limits, pager: model.swiper, height: 160, ref: api, modelValue: model.current + 5,
                circular: model.circular, effect: model.effect, indicator: model.indicator, resetKey: model.resetKey,
                'onUpdate:modelValue': index => { if (model.accept) model.current = index - 5 },
                onSettled: page => settled.push(page),
                ...(model.listen ? { onProgress: p => positions.push(p) } : {})
            }, { default: ({ index }) => h('page-' + index) })
        ]) }
    })
    await flush()
    const marker = () => {
        const node = ui.find('mio-tabs-marker')
        const base = parseFloat(tabs.markerStyle.value.width)
        return { center: x(node) + base / 2, width: parseFloat(node.style.transform.split('scale(')[1]) * base }
    }
    const colors = () => ui.find('mio-tabs-track').children.filter(n => n.class === 'mio-tabs-item')
        .map(item => ui.find('mio-tabs-label', item).style.color)
    const set = async values => { Object.assign(model, values); await flush() }
    return { ...ui, ...hooks, model, cells, set, pager, positions, settled, marker, colors, api: api.value, get tabs() { return tabs },
        get bar() { return ui.find('scroll-view') }, get track() { return ui.find('mio-swiper-track') } }
}

test('共用原生手势时标题、横条、标题栏和页面同帧跟随，连续采样无脚本回传或场景重建', async t => {
    const driver = await nativeSwiper()
    const { touch, advance, calls, plans } = driver
    const { model, track, bar, tabs, marker, find, settled, colors } = await pair(t, driver)
    assert.ok(tabs.motion.linked)
    const initial = plans.length
    const [active, blocked, inactive] = colors()
    assert.equal(active, 'rgba(40,89,225,1)')
    assert.equal(new Set(colors()).size, 3)
    calls.length = 0
    touch(track, 'start', 240)
    for (let x = 239; x >= 90; x--) touch(track, 'move', x)
    assert.deepEqual(calls, ['hold', 'start'])
    calls.length = 0
    close(x(find('page-5').parent.parent), -150)
    close(marker().center, 110)
    close(marker().width, 30.8)
    close(bar.scrollLeft, 20)
    assert.equal(colors()[0], colors()[2])
    assert.equal(colors()[1], blocked)
    assert.equal(colors()[3], inactive)
    assert.notEqual(colors()[0], active)
    for (const pos of [210, 255, 60]) {
        touch(track, 'move', pos)
        close(marker().center, 30 + 160 * Math.max(0, (240 - pos) / 300))
    }
    assert.deepEqual(calls, [])
    assert.equal(model.current, 0)
    touch(track, 'end', 60)
    await advance(320)
    assert.equal(model.current, 1)
    assert.deepEqual(settled, [6])
    assert.deepEqual(colors(), [inactive, blocked, active, inactive])
    close(marker().center, 190)
    close(bar.scrollLeft, 100)
    assert.equal(plans.length, initial)
    assert.equal(driver.displays.size, 0)
})

test('胶囊跨页、反向打断和重新量测不创建独立轨道，必要动效保留宽度插值', async t => {
    const driver = await nativeSwiper()
    const { advance, plans, touch } = driver
    const { tabs, model, marker, bar, track, find, cells, settled, set } = await pair(t, driver, { variant: 'pill' })
    const initial = plans.length
    assert.deepEqual(marker(), { center: 30, width: 56 })
    tabs.select(rows[3])
    await flush()
    assert.equal(model.current, 2)
    assert.equal(marker().center, 30)
    await advance(45)
    const p = -x(find('page-5').parent.parent) / 300 * 2
    assert.ok(p > 0 && p < 2)
    close(marker().center, p < 1 ? 30 + p * 160 : 190 + (p - 1) * 80)
    const mid = marker()
    cells.value = structuredClone(cells.value)
    tabs.select(rows[0])
    await flush()
    close(marker().center, mid.center)
    close(marker().width, mid.width)
    await advance(300)
    assert.deepEqual(settled, [5])
    assert.equal(bar.scrollLeft, 0)
    tabs.select(rows[2])
    await flush()
    await advance(320)
    close(marker().center, 190)
    close(marker().width, 96)
    assert.equal(plans.length, initial)
    await set({ motion: 'essential' })
    touch(track, 'start', 180)
    touch(track, 'move', 30)
    close(marker().width, 76)
    close(marker().center, 230)
    touch(track, 'cancel', 30)
    await advance(350)
    close(marker().center, 190)
    close(marker().width, 96)
    assert.equal(driver.displays.size, 0)
})

test('共享页位保留显式进度，手动传值优先，撤销后从在途位置接续', async t => {
    const driver = await nativeSwiper()
    const { touch, advance } = driver
    const ui = await pair(t, driver, { listen: true, accept: false })
    const { marker, track, set, positions, tabs } = ui
    touch(track, 'start', 200)
    touch(track, 'move', 50)
    close(positions.at(-1), .5)
    close(marker().center, 110)
    await set({ progress: 2 })
    assert.ok(!tabs.motion.linked)
    close(marker().center, 270)
    touch(track, 'move', 20)
    close(positions.at(-1), .6)
    close(marker().center, 270)
    await set({ progress: null })
    assert.ok(tabs.motion.linked)
    close(marker().center, 126)
    touch(track, 'end', 20)
    await advance(360)
    assert.deepEqual(ui.settled, [5])
    close(positions.at(-1), 0)
    close(marker().center, 30)
    await set({ listen: false, accept: true })
    const count = positions.length
    await set({ current: 2 })
    await advance(320)
    assert.equal(positions.length, count)
    close(marker().center, 270)
})

test('首尾循环、双页双向、非零区间与旧基座兼容输入使用同一套线性页序', async t => {
    const driver = await nativeSwiper({ legacy: true })
    const ui = await pair(t, driver, { circular: true, listen: true })
    const { track, set, marker, model, positions } = ui
    const drag = async (start, end, p, center) => {
        track.onTouchstart(finger(start))
        track.onTouchmove(finger(end))
        close(marker().center, center)
        close(positions.at(-1), p)
        track.onTouchend(finger(end, 20, 0, true))
        await driver.advance(340)
        close(positions.at(-1), model.current)
    }
    await drag(50, 200, 1, 190)
    assert.equal(model.current, 2)
    await drag(230, 80, 1, 190)
    assert.equal(model.current, 0)
    await set({ rows: rows.slice(0, 3), limits: { min: 5, max: 6 } })
    await drag(50, 200, .5, 110)
    assert.equal(model.current, 1)
    await drag(50, 200, .5, 110)
    assert.equal(model.current, 0)
    await drag(230, 80, .5, 110)
    assert.equal(model.current, 1)
})

test('手动浏览后远跳从实测滚动位置开始，同项回中可再次被手指接管', async t => {
    const ui = await pair(t)
    const { tabs, bar, set, marker, advance, frames } = ui
    function browse(offset) {
        tabs.rememberScroll()
        bar.scrollLeft = offset
        tabs.onScroll({ detail: { scrollLeft: offset } })
    }
    browse(120)
    await set({ current: 2 })
    for (let i = 0; i < 14; i++) {
        await advance(20)
        close(bar.scrollLeft, 120)
    }
    close(marker().center, 270)
    browse(10)
    tabs.select(rows[3])
    await advance(70)
    assert.ok(bar.scrollLeft > 10 && bar.scrollLeft < 120)
    browse(24)
    await advance(320)
    close(bar.scrollLeft, 24)
    tabs.select(rows[3])
    await advance(220)
    close(bar.scrollLeft, 120)
    assert.equal(frames.size, 0)
})

test('连接可替换、晚挂载和解除，数量不符或标题无效时保留独立行为', async t => {
    const other = usePagerLink()
    const ui = await pair(t, {}, { swiper: other })
    assert.equal(pagerSource(ui.pager), undefined)
    assert.equal(pagerSource(other).count.value, 3)
    assert.equal(ui.tabs.motion.linked, undefined)
    await ui.set({ swiper: ui.pager })
    assert.equal(pagerSource(other), undefined)
    assert.ok(ui.tabs.motion.linked)
    await ui.set({ limits: { min: 5, max: 6 } })
    assert.equal(ui.tabs.motion.linked, undefined)
    await ui.set({ rows: rows.slice(0, 3) })
    assert.ok(ui.tabs.motion.linked)
    await ui.set({ rows: [rows[2], rows[3]] })
    assert.equal(ui.tabs.motion.linked, undefined)
    assert.equal(ui.find('mio-tabs-marker'), null)
    await ui.set({ rows, limits: { min: 5, max: 7 }, current: 1 })
    await ui.advance(350)
    assert.ok(ui.tabs.motion.linked)
    close(ui.marker().center, 190)
    await ui.set({ showTabs: false })
    await ui.set({ current: 2 })
    await ui.advance(320)
    await ui.set({ showTabs: true })
    close(ui.marker().center, 270)
    assert.ok(ui.tabs.motion.linked)
    await ui.set({ current: 0 })
    await ui.advance(64)
    await ui.set({ showSwiper: false })
    assert.equal(pagerSource(ui.pager), undefined)
    assert.equal(ui.tabs.motion.linked, undefined)
    close(ui.marker().center, 30)
    assert.equal(ui.frames.size, 0)
    await ui.set({ current: 1 })
    await ui.advance(32)
    assert.ok(ui.frames.size > 0)
    await ui.set({ showSwiper: true })
    close(ui.marker().center, 190)
    assert.equal(ui.frames.size, 0)
    await ui.set({ showTabs: false, showSwiper: false })
    assert.equal(pagerSource(ui.pager), undefined)
})

test('自定义标题按需接收连续权重，纯文字和禁用主题切换时位置不丢失', async t => {
    const driver = await nativeSwiper()
    const { touch, advance } = driver
    const { track, find, set, marker, tabs } = await pair(t, driver, { custom: true, variant: 'text' })
    assert.ok(tabs.motion.linked)
    touch(track, 'start', 200)
    touch(track, 'move', 125)
    await flush()
    close(find('slot-a').weight, .75)
    close(find('slot-b').weight, .25)
    close(find('slot-x').weight, 0)
    await set({ variant: 'line', disabled: true })
    close(find('slot-a').weight, 0)
    close(marker().center, 70)
    await set({ disabled: false })
    close(find('slot-a').weight, .75)
    touch(track, 'end', 40)
    await advance(350)
    close(find('slot-b').weight, 1)
    close(marker().center, 190)
})

for (const effect of ['slide', 'fade']) {
    test('指示器仅跨档预览，取消和拒绝后恢复到确认页 ' + effect, async t => {
        const driver = await nativeSwiper()
        const { advance, touch } = driver
        const { model, pager, find, marker, positions, set } = await pair(t, driver, { indicator: 'dots', effect })
        const dock = find('mio-swiper-dock')
        for (const [end, accept] of [['cancel', true], ['end', false], ['end', true]]) {
            await set({ accept })
            touch(dock, 'start', 50)
            touch(dock, 'move', 74)
            await flush()
            assert.equal(pager.preview, 2)
            assert.equal(model.current, 0)
            close(marker().center, 270)
            touch(dock, 'move', 62)
            await flush()
            assert.equal(pager.preview, 1)
            close(marker().center, 190)
            touch(dock, end, 62)
            await advance(350)
            const accepted = end !== 'cancel' && accept
            assert.equal(pager.preview, null)
            assert.equal(model.current, accepted ? 1 : 0)
            close(marker().center, accepted ? 190 : 30)
            assert.deepEqual(positions, [])
        }
    })
}

test('不同页面的连接相互独立，外部重排只取消对应场景的手势', async t => {
    const a = await pair(t)
    const b = await pair(t, {}, { current: 1 })
    a.track.onTouchstart(finger(200))
    a.track.onTouchmove(finger(50))
    b.track.onTouchstart(finger(220))
    b.track.onTouchmove(finger(100))
    close(a.marker().center, 110)
    close(b.marker().center, 222)
    await a.set({ resetKey: 'reorder' })
    a.track.onTouchend(finger(50, 20, 0, true))
    await a.advance(320)
    close(a.marker().center, 30)
    assert.equal(a.model.current, 0)
    close(b.marker().center, 222)
    b.track.onTouchend(finger(60, 20, 0, true))
    await flush()
    await b.advance(320)
    close(b.marker().center, 270)
    assert.equal(b.model.current, 2)
})

test('原生联动连续点向同侧另一目标时指示条从上一帧接续', async t => {
    const driver = await nativeSwiper()
    const { marker, set, settled, bar } = await pair(t, driver)
    await set({ current: 2 })
    await driver.advance(53)
    const before = marker().center
    const left = bar.scrollLeft
    assert.ok(before > 30 && before < 270)
    await set({ current: 1 })
    close(marker().center, before)
    close(bar.scrollLeft, left)
    await driver.advance(350)
    close(marker().center, 190)
    close(bar.scrollLeft, 100)
    assert.deepEqual(settled, [6])
})

test('标题栏拖动可接管正在翻页的自动滚动，后续点选重新居中', async t => {
    const driver = await nativeSwiper()
    const { tabs, marker, bar, set } = await pair(t, driver)
    await set({ current: 2 })
    await driver.advance(40)
    tabs.onScroll({ detail: { scrollLeft: bar.scrollLeft } })
    tabs.rememberScroll()
    bar.scrollLeft = 18
    tabs.onScroll({ detail: { scrollLeft: 18 } })
    await driver.advance(360)
    close(marker().center, 270)
    close(bar.scrollLeft, 18)
    tabs.select(rows[2])
    await flush()
    await driver.advance(340)
    close(bar.scrollLeft, 100)
    close(marker().center, 190)
    assert.equal(driver.displays.size, 0)
})

test('旧基座拒绝包含滚动和颜色的计划，整组回到脚本输入和同一时钟，解除连接后恢复原生翻页', async t => {
    const time = frameClock()
    const old = plan => plan.layers.some(layer => layer.bindings.some(b => b.key === 'scrollLeft' || b.colors))
    const driver = await nativeSwiper({ rejectPlan: old, fallbackClock: time.clock })
    const ui = await pair(t, driver)
    assert.ok(driver.plans.some(plan => plan.follow && old(plan)))
    assert.ok(driver.plans.some(plan => !plan.follow && old(plan)))
    ui.track.onTouchstart(finger(200))
    ui.track.onTouchmove(finger(50))
    close(ui.marker().center, 110)
    close(ui.bar.scrollLeft, 20)
    ui.track.onTouchend(finger(50, 20, 0, true))
    await flush()
    assert.equal(time.frames.size, 1)
    time.advance(75)
    const p = -x(ui.find('page-5').parent.parent) / 300
    assert.ok(p > .5 && p < 1)
    close(ui.marker().center, 30 + p * 160)
    time.advance(340)
    await flush()
    assert.equal(time.frames.size, 0)
    close(ui.marker().center, 190)
    assert.deepEqual(ui.settled, [6])
    await ui.set({ showTabs: false })
    assert.ok(driver.plans.at(-1).follow)
    driver.touch(ui.track, 'start', 200)
    driver.touch(ui.track, 'move', 50)
    driver.touch(ui.track, 'end', 50)
    await driver.advance(360)
    assert.equal(ui.model.current, 2)
    assert.equal(driver.displays.size, 0)
})

test('重复点选已居中的标题不会启动空转，离页、恢复和卸载释放共享时钟', async t => {
    const driver = await nativeSwiper()
    const ui = await pair(t, driver)
    ui.tabs.select(rows[0])
    await driver.advance(10)
    assert.equal(driver.displays.size, 0)
    await ui.set({ current: 2 })
    await driver.advance(38)
    assert.ok(driver.displays.size > 0)
    ui.hide()
    await flush()
    assert.equal(pagerSource(ui.pager), undefined)
    assert.equal(driver.displays.size, 0)
    await ui.set({ current: 1 })
    ui.show()
    await flush()
    assert.ok(ui.tabs.motion.linked)
    close(ui.marker().center, 190)
    assert.equal(driver.displays.size, 0)
    await ui.set({ current: 2 })
    await driver.advance(60)
    await ui.set({ showTabs: false, showSwiper: false })
    assert.equal(pagerSource(ui.pager), undefined)
    assert.equal(driver.displays.size, 0)
})

for (const vapor of [false, true]) {
    test('Web ' + (vapor ? 'Vapor' : 'VDOM') + ' 只改进度监听器时立即停止和恢复订阅，每次只派发一次', async t => {
        const targets = new Set(vapor ? ['WEB', 'VUE3-VAPOR'] : ['WEB'])
        const { useProgressListener } = await import(mioSource('components/mio-swiper/core/config.ts', targets))
        const file = mioSource('components/mio-swiper/mio-swiper.uvue', targets)
        const { props, emits } = await loadComponent(file, { onResize() {}, createMotion() {} }, targets)
        const values = [], enabled = ref(true)
        let channel, instance
        const child = {
            props, emits,
            setup(_, { emit }) {
                instance = getCurrentInstance()
                channel = useProgressListener(n => emit('progress', n))
                return () => h('view')
            }
        }
        const listen = n => values.push(n)
        await mountMotionView(t, () => ({ render: () => h(child, enabled.value ? { onProgress: listen } : {}) }))
        assert.ok(channel.listening.value)
        channel.progress(.25)
        // 模拟 Vapor 只更新输入信号，不触发整个组件的 beforeUpdate。
        if (vapor) {
            instance.props.onProgress = undefined
            assert.equal(channel.listening.value, false)
            instance.props.onProgress = listen
            assert.equal(channel.listening.value, true)
        }
        enabled.value = false
        await flush()
        assert.equal(channel.listening.value, false)
        enabled.value = true
        await flush()
        assert.equal(channel.listening.value, true)
        channel.progress(.75)
        assert.deepEqual(values, [.25, .75])
    })
}

test('微信只通过第一条真实进度探测 WXML 绑定，未绑定时不再派发，绑定时保留后续进度', async t => {
    const mp = new Set(['MP-WEIXIN'])
    const { useProgressListener } = await import(mioSource('components/mio-swiper/core/config.ts', mp))
    for (const bound of [false, true]) {
        const events = [], probes = []
        let channel
        await mountMotionView(t, () => ({ setup() {
            getCurrentInstance().ctx.$scope = {
                triggerEvent(name, detail) {
                    probes.push(name)
                    if (bound) events.push(...detail.__args__)
                }
            }
            channel = useProgressListener(p => events.push(p))
            return () => h('view')
        } }))
        for (const p of [0, .33, .67, 1]) channel.progress(p)
        assert.equal(channel.listening.value, bound)
        assert.deepEqual(probes, ['progress'])
        assert.deepEqual(events, bound ? [0, .33, .67, 1] : [])
    }
    const guards = ['mio-swiper', 'parts/swiper-indicator'].map(path => {
        const file = mioSource('components/mio-swiper/' + path + '.uvue')
        const wxml = preprocess(file, mp)
        const module = wxml.match(/drag-guard\.wxs" module="(\w+)"/)?.[1]
        assert.ok(module && wxml.includes('@touchmove="' + module + '.move"'))
        assert.doesNotMatch(preprocess(file, new Set(['WEB'])), /drag-guard\.wxs/)
        return module
    })
    assert.notEqual(guards[0], guards[1], '同名 WXS 引用会导致独立包丢失轮播入口')
})

for (const native of [true, false]) {
    test((native ? '原生' : '脚本') + '翻页途中重复点选目标，从按下位置接续，落稳不打断回中', async t => {
        for (const wait of [0, 150]) {
            const driver = native ? await nativeSwiper() : {}
            const ui = await pair(t, driver)
            const { tabs, bar, set, marker, settled } = ui
            const advance = driver.advance ?? ui.advance
            await set({ current: 1 })
            await advance(53)
            const before = bar.scrollLeft
            assert.ok(before > 0 && before < 100)
            tabs.onScroll({ detail: { scrollLeft: before } })
            tabs.rememberScroll()
            if (wait) await advance(wait)
            tabs.select(rows[2])
            close(bar.scrollLeft, before)
            await advance(80)
            assert.ok(bar.scrollLeft > before && bar.scrollLeft < 100, '回中途中的偏移 ' + bar.scrollLeft)
            await advance(250)
            close(bar.scrollLeft, 100)
            close(marker().center, 190)
            assert.deepEqual(settled, [6])
            assert.equal((driver.displays ?? ui.frames).size, 0)
        }
    })
}

test('手动浏览后短拖轮播并松手，回到原页时标题栏不会在最后一帧跳回原点', async t => {
    const driver = await nativeSwiper()
    const { tabs, track, bar, marker, model, settled } = await pair(t, driver)
    tabs.rememberScroll()
    bar.scrollLeft = 80
    tabs.onScroll({ detail: { scrollLeft: 80 } })
    driver.touch(track, 'start', 240)
    driver.touch(track, 'move', 210, 20, 110)
    driver.touch(track, 'end', 210, 20, 110)
    let previous = bar.scrollLeft
    for (let i = 0; i < 24; i++) {
        await driver.advance(16)
        assert.ok(Math.abs(previous - bar.scrollLeft) < 20, previous + ' → ' + bar.scrollLeft)
        previous = bar.scrollLeft
    }
    assert.equal(model.current, 0)
    assert.deepEqual(settled, [5])
    close(marker().center, 30)
    close(bar.scrollLeft, 0)
    assert.equal(driver.displays.size, 0)
})

test('手动浏览后发起跨页跳转，改选中途的另一页时从实际可见位置接续', async t => {
    const driver = await nativeSwiper()
    const { tabs, bar, set, marker, settled } = await pair(t, driver)
    tabs.rememberScroll()
    bar.scrollLeft = 10
    tabs.onScroll({ detail: { scrollLeft: 10 } })
    await set({ current: 2 })
    await driver.advance(28)
    const before = bar.scrollLeft
    assert.ok(before > 10 && before < 100)
    tabs.onScroll({ detail: { scrollLeft: before } })
    await set({ current: 1 })
    close(bar.scrollLeft, before)
    let previous = before
    for (let i = 0; i < 21; i++) {
        await driver.advance(16)
        assert.ok(Math.abs(previous - bar.scrollLeft) < 22, previous + ' → ' + bar.scrollLeft)
        previous = bar.scrollLeft
    }
    close(bar.scrollLeft, 100)
    close(marker().center, 190)
    assert.deepEqual(settled, [6])
    assert.equal(driver.displays.size, 0)
})

test('长标题栏的指示条采样不超过原生映射上限，翻页仍由同一手势驱动', async t => {
    const driver = await nativeSwiper()
    const ui = await pair(t, driver)
    const extra = Array.from({ length: 90 }, (_, i) => ({ value: 'e' + i, label: '频道' + i }))
    const cells = new Map(ui.cells.value)
    extra.forEach(({ value }, i) => cells.set(value, { center: 330 + i * 60, width: 60 }))
    ui.cells.value = cells
    await ui.set({ rows: [...rows, ...extra], limits: { min: 5, max: 7 + extra.length } })
    const plan = driver.plans.at(-1)
    assert.ok(plan.follow)
    for (const node of plan.code) {
        if (node.op === 'map') assert.ok(node.input.length <= 1024)
    }
    driver.calls.length = 0
    driver.touch(ui.track, 'start', 240)
    driver.touch(ui.track, 'move', 90)
    close(ui.marker().center, 110)
    close(ui.marker().width, 30.8)
    assert.deepEqual(driver.calls, ['hold', 'start'])
    driver.touch(ui.track, 'end', 60)
    await driver.advance(320)
    assert.equal(ui.model.current, 1)
    assert.equal(driver.displays.size, 0)
})

test('换为纯文字前释放旧指示条，切回胶囊时同一触摸区继续原生跟手', async t => {
    const driver = await nativeSwiper()
    const { tabs, track, set, marker, colors } = await pair(t, driver)
    const attached = []
    const stop = watch(tabs.markerElement, node => {
        if (!node) attached.push(!!tabs.motion.linked)
    }, { flush: 'sync' })
    for (const variant of ['text', 'pill', 'text', 'line']) {
        await set({ variant })
        assert.ok(driver.plans.at(-1).follow)
        driver.calls.length = 0
        driver.touch(track, 'start', 240)
        driver.touch(track, 'move', 90)
        assert.equal(colors()[0], colors()[2])
        if (variant !== 'text') close(marker().center, 110)
        assert.deepEqual(driver.calls, ['hold', 'start'])
        driver.touch(track, 'cancel', 90)
        await driver.advance(320)
    }
    stop()
    assert.deepEqual(attached, [false, false])
})
