import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, ref } from 'vue'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'

const file = 'components/mio-collapse/mio-collapse.uvue'
const { curveFor } = await import(mioSource('shared/mio/motion/core/easing.ts'))
const defaultSpring = { stiffness: 360, damping: 38, velocity: 0 }
const rect = height => ({ width: 240, height })
const heightOf = state => parseFloat(state.boxStyle.value.split(':')[1])
const actions = events => events.filter(([name]) => name !== 'resize').map(([name]) => name)
const hooks = { onPageShow() {}, onPageHide() {} }

// 只替换共享时钟，播放、回调、中断全部经过真实 Motion 引擎。
async function timer(t, targets) {
    const time = frameClock()
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts', targets))
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return { frames: time.frames, async advance(ms) { time.advance(ms); await flush() } }
}

// 保留 setup 的真实响应性和事件顺序，量测值由每个场景提供。
async function setup(t, props = {}, read = async () => rect(100), targets) {
    const time = await timer(t, targets)
    const page = {}
    const vm = await mount(t, 'collapse', props, {
        onPageShow(fn) { page.show = fn }, onPageHide(fn) { page.hide = fn }
    }, {}, targets)
    vm.state.content.value = { getBoundingClientRectAsync: read }
    await flush()
    async function set(values) {
        Object.assign(vm.props, values)
        await flush()
    }
    return { ...time, ...vm, page, set, height: () => heightOf(vm.state) }
}

const listened = { onResizeFrame() {}, duration: 200 }
// 以 Motion 的实际采样核对半程位置，以及中途换目标后剩余行程的推进比例。
const spring = curveFor(defaultSpring, 200)
const half = spring.at(0.5)
const atHalf = (from, to) => from + (to - from) * half
const afterRetarget = (from, to) => from + (to - from) * ((spring.at(0.75) - half) / (1 - half))
const clipHeight = vm => parseFloat(vm.state.clipStyle.value.split(':')[1])
const halfStyle = `opacity:${1 - (1 - half) ** 2};transform:translateY(${(half - 1) * 12}px)`
const notifications = vm => vm.events.filter(([name]) => name === 'resize-frame').map(([, value]) => value)
const phases = vm => notifications(vm).map(frame => frame.phase)

test('Collapse 加载行换成三项，外壳从当前高度开始，内容从零揭示，途中换行沿用同一时钟', async t => {
    const vm = await setup(t, { ...listened, contentHeight: 52, revealKey: 0 }, async () => assert.fail('已知高度不应重测'))
    assert.deepEqual(vm.events, [['resize', 52, 0]])
    await vm.set({ contentHeight: 156, revealKey: 1 })
    assert.equal(vm.height(), 52)
    assert.equal(vm.state.clipStyle.value, 'height:0px')
    assert.match(vm.state.contentStyle.value, /^opacity:0;/)
    assert.deepEqual(notifications(vm), [{ phase: 'start', height: 52, targetHeight: 156 }])
    await vm.advance(100)
    const height = atHalf(52, 156)
    const clip = atHalf(0, 156)
    assert.equal(vm.height(), height)
    assert.equal(clipHeight(vm), clip)
    assert.equal(vm.state.contentStyle.value, halfStyle)
    await vm.set({ contentHeight: 208 })
    assert.equal(vm.height(), height)
    assert.equal(clipHeight(vm), clip)
    assert.deepEqual(notifications(vm).at(-1), { phase: 'update', height, targetHeight: 208 })
    await vm.advance(50)
    assert.equal(vm.height(), afterRetarget(height, 208))
    assert.equal(clipHeight(vm), afterRetarget(clip, 208))
    await vm.advance(50)
    assert.equal(vm.height(), 208)
    assert.equal(vm.state.clipStyle.value, '')
    assert.equal(vm.state.contentStyle.value, '')
    assert.deepEqual(phases(vm), ['start', 'update', 'update', 'update', 'end'])
    assert.deepEqual(notifications(vm).at(-1), { phase: 'end', height: 208, targetHeight: 208 })
    assert.deepEqual(vm.events.filter(([e]) => e === 'resize'), [['resize', 52, 0], ['resize', 156, 200], ['resize', 208, 200]])
    assert.equal(vm.frames.size, 0)
})

test('Collapse 按可见高度揭示，只发出一轮通知，末帧直接提供完整的滚动高度', async t => {
    const vm = await setup(t, { ...listened, contentHeight: 52, maxRevealHeight: 238.5 },
        async () => assert.fail('指定内容高度后不需要量测'))
    await vm.set({ contentHeight: 624, revealKey: 'results' })
    assert.equal(vm.state.clipStyle.value, 'height:0px')
    await vm.advance(100)
    const height = atHalf(52, 238.5)
    assert.equal(vm.height(), height)
    assert.equal(clipHeight(vm), atHalf(0, 238.5))
    await vm.advance(100)
    assert.equal(vm.height(), 624)
    assert.equal(vm.state.clipStyle.value, '')
    assert.equal(vm.state.contentStyle.value, '')
    assert.deepEqual(notifications(vm), [
        { phase: 'start', height: 52, targetHeight: 624 },
        { phase: 'update', height, targetHeight: 624 },
        { phase: 'end', height: 624, targetHeight: 624 }
    ])
    assert.deepEqual(vm.events.filter(([event]) => event === 'resize'), [['resize', 52, 0], ['resize', 624, 200]])
    assert.equal(vm.frames.size, 0)

    // 新旧内容都比窗口高时，已占用的空间不能先收窄再回弹。
    await vm.set({ revealKey: 'next' })
    await vm.advance(100)
    assert.equal(vm.height(), 624)
    assert.equal(clipHeight(vm), atHalf(0, 238.5))
    await vm.advance(100)
    assert.ok(notifications(vm).slice(3).every(frame => frame.height === 624 && frame.targetHeight === 624))
})

test('Collapse 自动量测和揭示上限可以在同一轮中改变，只更新上限不会重播', async t => {
    let size = 52
    const vm = await setup(t, { ...listened, maxRevealHeight: 200 }, async () => rect(size))
    size = 624
    await vm.set({ revealKey: 1 })
    await vm.advance(100)
    const height = atHalf(52, 200)
    const clip = atHalf(0, 200)
    assert.equal(vm.height(), height)
    assert.equal(clipHeight(vm), clip)
    await vm.set({ maxRevealHeight: 300 })
    assert.equal(vm.height(), height)
    await vm.advance(50)
    assert.equal(vm.height(), afterRetarget(height, 300))
    assert.equal(clipHeight(vm), afterRetarget(clip, 300))
    size = 780
    await vm.set({ refreshKey: 1 })
    assert.equal(notifications(vm).at(-1).targetHeight, 780)
    await vm.advance(50)
    assert.equal(vm.height(), 780)
    await vm.set({ maxRevealHeight: 150 })
    assert.deepEqual(phases(vm).filter(phase => phase !== 'update'), ['start', 'end'])
    assert.equal(vm.frames.size, 0)
})

test('Collapse 限高揭示被换文打断时接续当前占位，关闭动效直接恢复全高，普通收展不受限', async t => {
    const vm = await setup(t, { ...listened, maxRevealHeight: 200, contentHeight: 52 })
    await vm.set({ contentHeight: 624, revealKey: 1 })
    await vm.advance(100)
    await vm.set({ contentHeight: 780, revealKey: 2 })
    const height = atHalf(52, 200)
    assert.deepEqual(notifications(vm).slice(-2), [
        { phase: 'cancel', height, targetHeight: 624 },
        { phase: 'start', height, targetHeight: 780 }
    ])
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(height, 200))
    await vm.set({ motion: 'essential' })
    assert.equal(vm.height(), 780)
    assert.equal(vm.state.clipStyle.value, '')
    assert.equal(vm.frames.size, 0)
    await vm.set({ expanded: false })
    await vm.set({ motion: 'full', expanded: true })
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(0, 780))
    assert.equal(vm.state.clipStyle.value, '')
    await vm.advance(100)
    await vm.set({ contentHeight: 400 })
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(780, 400))
    await vm.advance(100)
    assert.equal(vm.height(), 400)
})

test('Collapse 揭示上限为零时直接落位，撤销上限沿用剩余时间，无效值和过高上限不截断', async t => {
    const vm = await setup(t, { ...listened, contentHeight: 52, maxRevealHeight: 0 })
    await vm.set({ revealKey: 1, contentHeight: 420 })
    assert.equal(vm.height(), 420)
    assert.equal(vm.frames.size, 0)
    assert.equal(vm.state.clipStyle.value, '')
    assert.deepEqual(phases(vm), ['start', 'end'])
    assert.ok(vm.events.some(([name, size, ms]) => name === 'resize' && size === 420 && ms === 0))
    await vm.set({ revealKey: 2, maxRevealHeight: 180 })
    await vm.advance(100)
    assert.equal(clipHeight(vm), atHalf(0, 180))
    await vm.set({ maxRevealHeight: undefined })
    await vm.advance(50)
    assert.equal(clipHeight(vm), afterRetarget(atHalf(0, 180), 420))
    await vm.advance(50)
    assert.equal(vm.frames.size, 0)
    for (const [index, maxRevealHeight] of [-1, NaN, Infinity, 500].entries()) {
        await vm.set({ maxRevealHeight, revealKey: index + 3 })
        await vm.advance(100)
        assert.equal(clipHeight(vm), atHalf(0, 420))
        await vm.advance(100)
        assert.equal(vm.height(), 420)
    }
})

test('Collapse 同高替换有完整的逐帧阶段，重复版本、撤销版本和纯重测都不会重新入场', async t => {
    let size = 52, reads = 0
    const vm = await setup(t, { ...listened }, async () => { reads++; return rect(size) })
    await vm.set({ revealKey: 0, refreshKey: 1 })
    assert.equal(reads, 2)
    assert.equal(vm.frames.size, 1)
    await vm.advance(100)
    assert.equal(vm.height(), 52)
    assert.equal(clipHeight(vm), atHalf(0, 52))
    await vm.set({ revealKey: 0 })
    await vm.advance(100)
    assert.deepEqual(phases(vm), ['start', 'update', 'end'])
    assert.ok(notifications(vm).every(frame => frame.height === 52 && frame.targetHeight === 52))
    assert.deepEqual(vm.events.filter(([e]) => e !== 'resize-frame'), [['resize', 52, 0]])
    await vm.set({ revealKey: undefined, refreshKey: 2 })
    assert.equal(vm.frames.size, 0)
    size = 120
    await vm.set({ refreshKey: 3 })
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(52, 120))
    assert.equal(vm.state.contentStyle.value, '')
    assert.equal(vm.state.clipStyle.value, '')
    await vm.advance(100)
    assert.deepEqual(phases(vm), ['start', 'update', 'end', 'start', 'update', 'end'])
})

test('Collapse 换文打断旧动画，从可见高度重开，途中收起和卸载都只释放一次', async t => {
    const vm = await setup(t, { ...listened, contentHeight: 52 })
    await vm.set({ revealKey: 'a', contentHeight: 156 })
    await vm.advance(100)
    await vm.set({ revealKey: 'b', contentHeight: 52 })
    const first = atHalf(52, 156)
    const second = atHalf(first, 52)
    const closing = atHalf(second, 0)
    assert.deepEqual(notifications(vm).slice(-2), [
        { phase: 'cancel', height: first, targetHeight: 156 }, { phase: 'start', height: first, targetHeight: 52 }
    ])
    assert.equal(vm.frames.size, 1)
    assert.equal(vm.state.clipStyle.value, 'height:0px')
    await vm.advance(100)
    assert.equal(vm.height(), second)
    assert.equal(clipHeight(vm), atHalf(0, 52))
    await vm.set({ expanded: false })
    assert.deepEqual(notifications(vm).slice(-2), [
        { phase: 'cancel', height: second, targetHeight: 52 }, { phase: 'start', height: second, targetHeight: 0 }
    ])
    await vm.advance(100)
    assert.equal(vm.height(), closing)
    assert.equal(clipHeight(vm), atHalf(atHalf(0, 52), 0))
    vm.unmount()
    await vm.advance(200)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(notifications(vm).at(-1), { phase: 'cancel', height: closing, targetHeight: 0 })
    assert.deepEqual(phases(vm), ['start', 'update', 'cancel', 'start', 'update', 'cancel', 'start', 'update', 'cancel'])
})

test('Collapse 关闭或离页时不播放换文，同时开启和换文只播放一轮，必要动效不订阅动画帧', async t => {
    const vm = await setup(t, { ...listened, expanded: false, contentHeight: 52 })
    await vm.set({ revealKey: 'a' })
    assert.deepEqual(phases(vm), [])
    await vm.set({ expanded: true, revealKey: 'b' })
    await vm.advance(100)
    vm.page.hide()
    await flush()
    assert.deepEqual(phases(vm), ['start', 'update', 'cancel'])
    assert.equal(vm.frames.size, 0)
    await vm.set({ revealKey: 'c', contentHeight: 80 })
    vm.page.show()
    await flush()
    assert.equal(vm.height(), 80)
    assert.equal(vm.state.clipStyle.value, '')
    assert.deepEqual(phases(vm), ['start', 'update', 'cancel'])
    await vm.set({ motion: 'essential', revealKey: 'd', contentHeight: 52 })
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(notifications(vm).slice(-2), [
        { phase: 'start', height: 80, targetHeight: 52 }, { phase: 'end', height: 52, targetHeight: 52 }
    ])
    assert.equal(vm.state.contentStyle.value, '')
})

test('Collapse 自动高度等新插槽提交，量测乱序或失败都不能留下透明内容', async t => {
    const reads = []
    const vm = await setup(t, { ...listened }, () => new Promise(resolve => reads.push(resolve)))
    reads[0](rect(52))
    await flush()
    await vm.set({ revealKey: 1 })
    assert.equal(vm.state.clipStyle.value, 'height:0px')
    assert.equal(vm.height(), 52)
    await vm.set({ revealKey: 2 })
    reads[2](rect(156))
    reads[1](rect(280))
    await flush()
    await vm.advance(200)
    assert.equal(vm.height(), 156)
    assert.deepEqual(phases(vm), ['start', 'end'])
    await vm.set({ revealKey: 3 })
    reads[3](null)
    await flush()
    assert.equal(vm.state.boxStyle.value, '')
    assert.equal(vm.state.clipStyle.value, '')
    assert.equal(vm.state.contentStyle.value, '')
    assert.equal(vm.frames.size, 0)
})

test('Collapse 默认按自然高度展示，自动换高不重复播放入场', async t => {
    let size = 60, reads = 0
    const vm = await setup(t, { duration: 200 }, async () => {
        reads++
        return rect(size)
    })
    assert.equal(vm.height(), 60)
    assert.deepEqual(vm.events, [['resize', 60, 0]])
    assert.equal(vm.frames.size, 0)
    size = 160
    await vm.set({ refreshKey: 1 })
    assert.equal(vm.frames.size, 1)
    await vm.advance(100)
    const height = atHalf(60, 160)
    assert.equal(vm.height(), height)
    assert.equal(vm.state.contentStyle.value, '')
    size = 210
    await vm.set({ refreshKey: 2 })
    assert.equal(vm.height(), height)
    await vm.advance(50)
    assert.equal(vm.height(), afterRetarget(height, 210))
    await vm.advance(50)
    assert.equal(vm.height(), 210)
    assert.equal(vm.frames.size, 0)
    assert.equal(reads, 3)
    assert.deepEqual(actions(vm.events), [])
    await vm.set({ refreshKey: 3 })
    assert.equal(vm.frames.size, 0)
})

test('Collapse 弹簧提前抵达裁切终点后换行，外壳和内容仍从当前尺寸逐步过渡', async t => {
    const vm = await setup(t, { ...listened, duration: 400, contentHeight: 52, stiffness: 625, damping: 8 })
    await vm.set({ revealKey: 1, contentHeight: 156 })
    for (let i = 0; i < 12 && vm.height() < 156; i++) await vm.advance(20)
    assert.equal(vm.height(), 156)
    assert.equal(vm.frames.size, 1)
    await vm.set({ contentHeight: 208 })
    await vm.advance(16)
    assert.ok(vm.height() >= 156 && vm.height() < 208, '到达旧目标后切换高度不应直接跳到新目标')
    await vm.advance(400)
    assert.equal(vm.height(), 208)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(phases(vm).filter(p => p !== 'update'), ['start', 'end'])
})

test('Collapse 微信只给实际获取事件参数的绑定发送更新，Vapor 和 Web 从模板参数识别监听', async () => {
    for (const platform of ['MP-WEIXIN', 'APP-IOS', 'WEB']) {
        const { createCollapseFrames } = await import(mioSource('components/mio-collapse/core/frames.ts', new Set([platform])))
        const events = []
        let bound = false
        const instance = { rawValues: {}, rawProps: {}, vnode: { props: {} }, proxy: { $scope: {
            triggerEvent(name, detail) {
                assert.equal(name, 'resizeFrame')
                if (!bound) return
                const [start] = detail.__args__
                assert.equal(detail.__args__[0], start)
                events.push(start)
            }
        } } }
        const frames = createCollapseFrames(instance, event => events.push(event))
        function play() {
            frames.start(52, 52)
            for (let i = 0; i < 20; i++) frames.update(52, 52)
            frames.finish(52, 'end')
            frames.finish(52, 'cancel')
        }
        play()
        assert.equal(events.length, 0)
        bound = true
        if (platform === 'WEB') instance.vnode.props.onResizeFrame = () => {}
        if (platform === 'APP-IOS') instance.rawProps.onResizeFrame = () => {}
        play()
        assert.equal(events.length, 22)
        assert.equal(events[0].phase, 'start')
        assert.ok(events.slice(1, -1).every(v => v.phase === 'update'))
        assert.equal(events.at(-1).phase, 'end')
        bound = false
        delete instance.rawProps.onResizeFrame
        delete instance.vnode.props.onResizeFrame
        play()
        assert.equal(events.length, 22)
    }
})

for (const platform of ['APP-ANDROID', 'APP-HARMONY', 'APP-IOS', 'WEB', 'MP-WEIXIN']) {
    test('Collapse ' + platform + ' 快速替换只留一个时钟，关闭动效立刻解除裁切，静止后不再发帧', async t => {
        const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
        const vm = await setup(t, { ...listened, contentHeight: 52 }, async () => assert.fail('不应量测'), targets)
        for (let key = 0; key < 30; key++) {
            const height = vm.height()
            await vm.set({ revealKey: key, contentHeight: key % 3 === 1 ? 156 : 52 })
            assert.equal(vm.height(), height)
            assert.equal(vm.frames.size, 1)
            assert.equal(vm.state.clipStyle.value, 'height:0px')
            await vm.advance(16)
        }
        await vm.set({ duration: 0 })
        assert.equal(vm.height(), 52)
        assert.equal(vm.state.clipStyle.value, '')
        assert.equal(vm.state.contentStyle.value, '')
        assert.equal(vm.frames.size, 0)
        const signals = phases(vm)
        assert.equal(signals.filter(p => p === 'start').length, 30)
        assert.equal(signals.filter(p => p === 'cancel').length, 29)
        assert.equal(signals.filter(p => p === 'end').length, 1)
        assert.equal(signals.at(-1), 'end')
        await vm.advance(1000)
        assert.deepEqual(phases(vm), signals)
    })
}

test('Collapse 反向开关接续当前帧，收起落位才释放，旧结束事件失效', async t => {
    const vm = await setup(t, { expanded: false, duration: 200, contentHeight: 100, destroyOnCollapse: true })
    assert.equal(vm.state.rendered.value, false)
    await vm.set({ expanded: true })
    assert.equal(vm.state.rendered.value, true)
    await vm.advance(100)
    const opening = atHalf(0, 100)
    const closing = atHalf(opening, 0)
    assert.equal(vm.height(), opening)
    assert.equal(vm.state.contentStyle.value, halfStyle)
    await vm.set({ expanded: false })
    assert.equal(vm.height(), opening)
    await vm.advance(100)
    assert.equal(vm.height(), closing)
    assert.equal(vm.state.rendered.value, true)
    await vm.set({ expanded: true })
    assert.equal(vm.height(), closing)
    await vm.advance(200)
    assert.equal(vm.height(), 100)
    assert.equal(vm.state.contentStyle.value, '')
    assert.deepEqual(actions(vm.events), ['expand', 'collapse', 'expand', 'expanded'])
    await vm.set({ expanded: false })
    await vm.advance(200)
    assert.equal(vm.height(), 0)
    assert.equal(vm.state.rendered.value, false)
    assert.deepEqual(actions(vm.events).slice(-2), ['collapse', 'collapsed'])
    assert.equal(vm.frames.size, 0)
})

test('Collapse 部分折叠不淡出，保留高度受内容上限约束，零值和撤销均生效', async t => {
    const vm = await setup(t, { expanded: false, collapsedHeight: 80, destroyOnCollapse: true, duration: 200 })
    assert.equal(vm.height(), 80)
    assert.equal(vm.state.rendered.value, true)
    await vm.set({ expanded: true })
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(80, 100))
    assert.equal(vm.state.contentStyle.value, '')
    await vm.advance(100)
    await vm.set({ expanded: false, contentHeight: 40 })
    await vm.advance(200)
    assert.equal(vm.height(), 40)
    assert.equal(vm.state.contentStyle.value, '')
    await vm.set({ contentHeight: 0, duration: 0 })
    assert.equal(vm.height(), 0)
    await vm.set({ contentHeight: undefined })
    assert.equal(vm.height(), 80)
    await vm.set({ collapsedHeight: 0 })
    assert.equal(vm.state.rendered.value, false)
    assert.equal(vm.height(), 0)
    await vm.set({ destroyOnCollapse: false })
    assert.equal(vm.state.rendered.value, true)
    assert.deepEqual(actions(vm.events), ['expand', 'expanded', 'collapse', 'collapsed'])
})

test('Collapse 首次入场使用低阻尼弹簧，裁切高度单调，回弹限于内容', async t => {
    const vm = await setup(t, { appear: true, contentHeight: 160, stiffness: 625, damping: 8 })
    assert.equal(vm.height(), 0)
    let previous = 0, bounced = false
    for (let i = 0; i < 18; i++) {
        await vm.advance(20)
        assert.ok(vm.height() >= previous && vm.height() <= 160)
        if (/translateY\([1-9]/.test(vm.state.contentStyle.value)) bounced = true
        previous = vm.height()
    }
    assert.equal(bounced, true)
    assert.equal(vm.height(), 160)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(actions(vm.events), ['expand', 'expanded'])
})

test('Collapse 关闭动效、离页或卸载即停表，恢复时不重播', async t => {
    const vm = await setup(t, { expanded: false, contentHeight: 160 })
    await vm.set({ expanded: true })
    await vm.advance(40)
    assert.ok(vm.height() > 0 && vm.height() < 160)
    await vm.set({ motion: 'essential' })
    assert.equal(vm.height(), 160)
    assert.equal(vm.frames.size, 0)
    await vm.set({ motion: 'full', expanded: false })
    await vm.advance(40)
    vm.page.hide()
    await flush()
    assert.equal(vm.height(), 0)
    assert.equal(vm.frames.size, 0)
    vm.page.show()
    await flush()
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(actions(vm.events), ['expand', 'expanded', 'collapse', 'collapsed'])
    await vm.set({ expanded: true })
    assert.equal(vm.frames.size, 1)
    vm.unmount()
    assert.equal(vm.frames.size, 0)
    await vm.advance(400)
    assert.equal(actions(vm.events).at(-1), 'expand')
})

test('Collapse 展开途中撤销指定高度，等待自然高度时保留当前帧，旧落点不触发完成', async t => {
    const read = Promise.withResolvers()
    const vm = await setup(t, { ...listened, expanded: false, contentHeight: 100 }, () => read.promise)
    await vm.set({ expanded: true })
    await vm.advance(100)
    const height = atHalf(0, 100)
    assert.equal(vm.height(), height)
    await vm.set({ contentHeight: undefined })
    await vm.advance(120)
    assert.equal(vm.height(), height)
    assert.equal(vm.frames.size, 0)
    assert.equal(vm.events.some(([name]) => name === 'expanded'), false)
    read.resolve(rect(210))
    await flush()
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(height, 210))
    await vm.advance(100)
    assert.equal(vm.height(), 210)
    assert.deepEqual(phases(vm).filter(phase => phase !== 'update'), ['start', 'end'])
    assert.deepEqual(actions(vm.events).filter(name => name !== 'resize-frame'), ['expand', 'expanded'])
    assert.equal(vm.frames.size, 0)
})

test('Collapse 在途量测只保留最新刷新，晚回读数不能覆盖新一轮或已卸载插槽', async t => {
    const requests = []
    const vm = await setup(t, { expanded: false, duration: 0 }, () => new Promise(resolve => requests.push(resolve)))
    assert.equal(requests.length, 0)
    await vm.set({ expanded: true })
    for (let i = 0; i < 10; i++) vm.state.refresh()
    await flush()
    assert.equal(requests.length, 1)
    requests[0](rect(90))
    await flush()
    assert.equal(requests.length, 2)
    assert.equal(vm.height(), 0)
    await vm.set({ expanded: false })
    await vm.set({ expanded: true })
    requests[2](rect(210))
    await flush()
    requests[1](rect(120))
    await flush()
    assert.equal(vm.height(), 210)
    assert.deepEqual(actions(vm.events), ['expand', 'collapse', 'collapsed', 'expand', 'expanded'])
    vm.state.refresh()
    await flush()
    vm.unmount()
    requests[3](rect(80))
    await flush()
    assert.equal(vm.height(), 210)
})

test('Collapse 逐项继承应用和局部弹簧参数，显式零值及撤销从下一次动作生效', async t => {
    const { advance, frames } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const app = { stiffness: 100, damping: 20, velocity: 1 }
    const local = ref({ collapse: { damping: 32 } })
    const panel = configNode(component, { expanded: false, contentHeight: 100 })
    mountConfigTree(t, () => h(Provider, { config: local.value }, panel.render), { collapse: app })

    async function expand(expected) {
        panel.props.expanded = true
        await nextTick()
        await advance(100)
        assert.equal(heightOf(panel.state), 100 * curveFor(expected, 360).at(100 / 360))
        await advance(260)
        assert.equal(heightOf(panel.state), 100)
        panel.props.expanded = false
        await nextTick()
        await advance(360)
        assert.equal(heightOf(panel.state), 0)
        assert.equal(frames.size, 0)
    }
    await expand({ ...app, damping: 32 })
    panel.props.stiffness = 64
    await expand({ ...app, stiffness: 64, damping: 32 })
    panel.props.velocity = panel.props.damping = 0
    await expand({ stiffness: 64, damping: 0, velocity: 0 })
    delete panel.props.damping
    delete panel.props.velocity
    delete panel.props.stiffness
    await expand({ ...app, damping: 32 })
    local.value = undefined
    await expand(app)
})

test('Collapse 配置继承和撤销，组件显式 0 和 full 保持优先级', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const local = ref({ collapse: { duration: 200 } })
    const panel = configNode(component, { expanded: false, contentHeight: 100 })
    mountConfigTree(t, () => h(Provider, { config: local.value }, panel.render), { motion: 'full' })
    panel.props.expanded = true
    await nextTick()
    await advance(100)
    assert.equal(heightOf(panel.state), atHalf(0, 100))
    local.value = { motion: 'essential' }
    await nextTick()
    assert.equal(heightOf(panel.state), 100)
    assert.equal(frames.size, 0)
    Object.assign(panel.props, { expanded: false, motion: 'full' })
    await nextTick()
    assert.equal(frames.size, 1)
    panel.props.duration = 0
    await nextTick()
    assert.equal(heightOf(panel.state), 0)
    delete panel.props.motion
    delete panel.props.duration
    panel.props.expanded = true
    await nextTick()
    assert.equal(heightOf(panel.state), 100)
    local.value = {}
    panel.props.expanded = false
    await nextTick()
    assert.equal(frames.size, 1)
    await advance(360)
    assert.equal(heightOf(panel.state), 0)
})

test('Collapse 完全收起途中改为部分折叠，不能把保留区一起淡出', async t => {
    const vm = await setup(t, { duration: 200, contentHeight: 200, destroyOnCollapse: true })
    await vm.set({ expanded: false })
    await vm.advance(100)
    assert.equal(vm.height(), atHalf(200, 0))
    await vm.set({ collapsedHeight: 64 })
    await vm.advance(200)
    assert.equal(vm.height(), 64)
    assert.equal(vm.state.contentStyle.value, '')
    assert.equal(vm.state.rendered.value, true)
    assert.deepEqual(actions(vm.events), ['collapse', 'collapsed'])
})

test('Collapse 显式 appear 在无动画下仍有完整且唯一的生命周期', async t => {
    const vm = await setup(t, { appear: true, contentHeight: 96, motion: 'essential' })
    assert.equal(vm.height(), 96)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(actions(vm.events), ['expand', 'expanded'])
})

test('Collapse 内容高度晚于挂载，首个可用引用应恢复自动测量', async t => {
    const vm = await mount(t, 'collapse', { expanded: true }, hooks)
    await flush()
    vm.state.content.value = { getBoundingClientRectAsync: async () => rect(87) }
    await flush()
    assert.equal(heightOf(vm.state), 87)
})

test('Collapse 初始收起保持零高度基准，只有量测失败放开布局时才移除', async t => {
    const vm = await setup(t, { expanded: false, duration: 0 }, async () => null)
    assert.equal(vm.state.fromZero.value, true)
    assert.equal(vm.height(), 0)
    await vm.set({ expanded: true })
    assert.equal(vm.state.fromZero.value, false)
    assert.equal(vm.state.boxStyle.value, '')
    await vm.set({ contentHeight: 112 })
    assert.equal(vm.height(), 112)
    assert.deepEqual(actions(vm.events), ['expand', 'expanded'])
})

test('Collapse 量测失败后允许恢复，超时到达的旧结果无效', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let read = () => { throw new Error('同步失败') }
    const vm = await setup(t, { duration: 0 }, () => read())
    assert.equal(vm.state.boxStyle.value, '')
    read = () => Promise.reject(new Error('拒绝'))
    await vm.set({ refreshKey: 1 })
    assert.equal(vm.state.boxStyle.value, '')
    let complete
    read = () => new Promise(resolve => { complete = resolve })
    await vm.set({ refreshKey: 2 })
    t.mock.timers.tick(250)
    read = async () => rect(57)
    await vm.set({ refreshKey: 3 })
    assert.equal(vm.height(), 57)
    complete(rect(200))
    await flush()
    assert.equal(vm.height(), 57)
    read = async () => ({ width: 0, height: 0 })
    await vm.set({ refreshKey: 4 })
    assert.equal(vm.height(), 57)
    read = async () => rect(0)
    await vm.set({ refreshKey: 5 })
    assert.equal(vm.height(), 0)
})

function mockObservers(t) {
    const observers = []
    const original = globalThis.UniResizeObserver
    globalThis.UniResizeObserver = class {
        constructor(send) { this.send = h => send([{ contentRect: rect(h) }]); observers.push(this) }
        observe() { this.active = true }
        disconnect() { this.active = false }
    }
    t.after(() => {
        if (original === undefined) delete globalThis.UniResizeObserver
        else globalThis.UniResizeObserver = original
    })
    return observers
}

test('Collapse 尺寸通知优先于晚到的读数，离页、收起和卸载都断开监听', async t => {
    const observers = mockObservers(t)
    let finish
    const vm = await setup(t, { duration: 0 }, () => new Promise(resolve => { finish = resolve }))
    observers[0].send(91)
    finish(rect(41))
    await flush()
    assert.equal(vm.height(), 91)
    await vm.set({ expanded: false })
    observers[0].send(99)
    assert.equal(observers[0].active, false)
    assert.equal(vm.height(), 0)
    await vm.set({ expanded: true })
    observers[1].send(120)
    assert.equal(vm.height(), 120)
    vm.page.hide()
    await flush()
    assert.equal(observers[1].active, false)
    vm.page.show()
    await flush()
    observers[2].send(144)
    assert.equal(vm.height(), 144)
    vm.unmount()
    observers[2].send(200)
    assert.equal(vm.height(), 144)
    assert.equal(observers.filter(x => x.active).length, 0)
})

test('Collapse 子层中途换成等高内容，外层在下一帧前就能得到新目标', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const child = configNode(component, { ...listened, contentHeight: 52, revealKey: 0 })
    const outer = configNode(component, { ...listened }, child.render)
    mountConfigTree(t, outer.render)
    outer.state.content.value = { getBoundingClientRectAsync: async () => rect(24 + heightOf(child.state)) }
    await flush()
    Object.assign(child.props, { revealKey: 1, contentHeight: 156 })
    await flush()
    assert.deepEqual(notifications(outer), [{ phase: 'start', height: 76, targetHeight: 180 }])
    await advance(100)
    const contentHeight = atHalf(52, 156)
    const height = 24 + contentHeight
    assert.deepEqual(notifications(outer).at(-1), { phase: 'update', height, targetHeight: 180 })
    Object.assign(child.props, { revealKey: 2, contentHeight })
    await flush()
    assert.deepEqual(notifications(outer).at(-1), { phase: 'update', height, targetHeight: height })
    await advance(200)
    assert.deepEqual(notifications(outer).at(-1), { phase: 'end', height, targetHeight: height })
    assert.equal(frames.size, 0)
})

test('Collapse 嵌套限高揭示时外层同步可见占位，完整目标保持不变且只结束一次', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const child = configNode(component, { ...listened, contentHeight: 52, maxRevealHeight: 200 })
    const outer = configNode(component, { ...listened }, child.render)
    mountConfigTree(t, outer.render)
    outer.state.content.value = { getBoundingClientRectAsync: async () => rect(24 + heightOf(child.state)) }
    await flush()
    Object.assign(child.props, { revealKey: 1, contentHeight: 624 })
    await flush()
    await advance(100)
    assert.equal(heightOf(outer.state), 24 + atHalf(52, 200))
    assert.equal(frames.size, 1)
    await advance(100)
    assert.equal(heightOf(outer.state), 648)
    assert.equal(frames.size, 0)
    assert.ok(notifications(outer).every(frame => frame.targetHeight === 648))
    assert.deepEqual(phases(outer).filter(phase => phase !== 'update'), ['start', 'end'])
})

test('Collapse 外层先播完时，等仍在改变占位的内层落位后才发出 expanded', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const inner = configNode(component, { ...listened, expanded: false, contentHeight: 120 })
    const outer = configNode(component, { ...listened, expanded: false, duration: 100 }, inner.render)
    mountConfigTree(t, outer.render)
    outer.state.content.value = { getBoundingClientRectAsync: async () => rect(40 + heightOf(inner.state)) }
    outer.props.expanded = true
    await flush()
    await advance(20)
    inner.props.expanded = true
    await flush()
    await advance(80)
    assert.equal(heightOf(outer.state), 40 + 120 * spring.at(0.4))
    assert.equal(outer.events.some(([name]) => name === 'expanded'), false)
    await advance(120)
    assert.equal(heightOf(outer.state), 160)
    assert.deepEqual(phases(outer).filter(phase => phase !== 'update'), ['start', 'end'])
    assert.deepEqual(actions(outer.events).filter(name => name !== 'resize-frame'), ['expand', 'expanded'])
    assert.equal(actions(outer.events).at(-1), 'expanded')
    assert.equal(frames.size, 0)
})

test('Collapse 嵌套双子层共用高度变化，外层不再二次补间和逐帧量测', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const left = configNode(component, { expanded: false, duration: 200, contentHeight: 80 })
    const right = configNode(component, { expanded: false, duration: 400, contentHeight: 120 })
    const outer = configNode(component, {}, () => [left.render(), right.render()])
    mountConfigTree(t, outer.render)
    let reads = 0
    outer.state.content.value = {
        async getBoundingClientRectAsync() {
            reads++
            return rect(40 + heightOf(left.state) + heightOf(right.state))
        }
    }
    await flush()
    assert.equal(heightOf(outer.state), 40)
    left.props.expanded = right.props.expanded = true
    await flush()
    for (let i = 0; i < 8; i++) {
        await advance(50)
        assert.ok(Math.abs(heightOf(outer.state) - (40 + heightOf(left.state) + heightOf(right.state))) < 1e-7)
        assert.equal(frames.size, i < 3 ? 2 : i < 7 ? 1 : 0)
    }
    assert.equal(reads, 2)
    assert.equal(heightOf(outer.state), 240)
    assert.deepEqual(actions(outer.events), [])
    assert.deepEqual(outer.events, [['resize', 40, 0], ['resize', 240, 0]])
})

test('Collapse 嵌套 Text 逐帧累积的小数误差不启动第二段动画，紧接着收起仍然同步', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const inner = configNode(component, {
        expanded: false, collapsedHeight: 60, contentHeight: 140, duration: 600
    })
    const outer = configNode(component, { duration: 600 }, inner.render)
    mountConfigTree(t, outer.render)
    outer.state.content.value = { getBoundingClientRectAsync: async () => rect(24 + heightOf(inner.state)) }
    await flush()
    inner.props.expanded = true
    await flush()
    for (let i = 0; i < 38; i++) await advance(16)
    assert.equal(frames.size, 0)
    assert.deepEqual(outer.events.at(-1), ['resize', 164, 0])
    inner.props.expanded = false
    await flush()
    await advance(300)
    assert.equal(heightOf(outer.state), 164 - 80 * curveFor(defaultSpring, 600).at(0.5))
    await advance(300)
    assert.equal(frames.size, 0)
    assert.deepEqual(outer.events.at(-1), ['resize', 84, 0])
})

test('Collapse iOS 只在下一次布局后校对嵌套高度，忽略落后于末帧的原生通知', async t => {
    const observers = mockObservers(t)
    const callbacks = new Set()
    const { requestAnimationFrame, cancelAnimationFrame } = globalThis
    globalThis.requestAnimationFrame = fn => { callbacks.add(fn); return fn }
    globalThis.cancelAnimationFrame = fn => callbacks.delete(fn)
    t.after(() => {
        if (requestAnimationFrame) globalThis.requestAnimationFrame = requestAnimationFrame
        else delete globalThis.requestAnimationFrame
        if (cancelAnimationFrame) globalThis.cancelAnimationFrame = cancelAnimationFrame
        else delete globalThis.cancelAnimationFrame
    })
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const inner = configNode(component, { expanded: false, collapsedHeight: 60, contentHeight: 60, duration: 200 })
    const outer = configNode(component, {}, inner.render)
    mountConfigTree(t, outer.render)
    outer.state.content.value = { getBoundingClientRectAsync: async () => rect(24 + heightOf(inner.state)) }
    await flush()
    assert.equal(inner.state.fromZero.value, false)
    Object.assign(inner.props, { expanded: true, contentHeight: 140 })
    await flush()
    await advance(200)
    observers[0].send(163.33)
    assert.equal(frames.size, 0)
    assert.equal(heightOf(outer.state), 164)
    assert.equal(callbacks.size, 1)
    for (const fn of callbacks) fn()
    callbacks.clear()
    await flush()
    assert.deepEqual(outer.events.at(-1), ['resize', 164, 0])
    Object.assign(inner.props, { expanded: false, motion: 'essential', contentHeight: 60 })
    await flush()
    assert.equal(heightOf(outer.state), 84)
    assert.equal(callbacks.size, 1)
    outer.props.contentHeight = 100
    await flush()
    assert.equal(callbacks.size, 0)
})

test('Collapse 微信分支通过 refreshKey 重新量测，给定高度不读取元素', async t => {
    let reads = 0
    const vm = await setup(t, { contentHeight: 120, duration: 0 }, async () => rect(++reads * 50),
        new Set(['MP', 'MP-WEIXIN']))
    await vm.set({ refreshKey: 'one' })
    assert.equal(vm.height(), 120)
    assert.equal(reads, 0)
    await vm.set({ contentHeight: undefined })
    assert.equal(vm.height(), 50)
    await vm.set({ refreshKey: 'two' })
    assert.equal(vm.height(), 100)
    assert.equal(reads, 2)
})

test('Collapse 反复开合与换高只运行一个动画，静止时没有帧和多余量测', async t => {
    let reads = 0
    const vm = await setup(t, { expanded: false, destroyOnCollapse: true, duration: 100 },
        async () => rect(100 + ++reads))
    for (let i = 0; i < 40; i++) {
        await vm.set({ expanded: true })
        await vm.advance(25)
        assert.equal(vm.frames.size, 1)
        await vm.set({ refreshKey: i })
        await vm.advance(25)
        assert.equal(vm.frames.size, 1)
        await vm.set({ expanded: false })
        await vm.advance(25)
        assert.equal(vm.frames.size, 1)
        if (i % 2 === 1) await vm.advance(75)
    }
    assert.equal(vm.frames.size, 0)
    assert.equal(reads, 80)
    assert.equal(vm.height(), 0)
    assert.equal(vm.state.rendered.value, false)
    assert.equal(actions(vm.events).filter(x => x === 'expanded').length, 0)
    assert.equal(actions(vm.events).filter(x => x === 'collapsed').length, 20)
    await vm.advance(1500)
    assert.equal(vm.frames.size, 0)
    assert.equal(reads, 80)
})

test('Collapse 24 个实例中只驱动发生变化的面板，恢复布局不影响兄弟', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const panels = Array.from({ length: 24 }, () => configNode(component, { contentHeight: 180 }))
    mountConfigTree(t, () => panels.map(item => item.render()))
    const changing = panels[13]
    assert.equal(frames.size, 0)
    changing.props.expanded = false
    await nextTick()
    assert.equal(frames.size, 1)
    for (let frame = 0; frame < 25; frame++) await advance(16)
    assert.equal(frames.size, 0)
    for (const panel of panels) {
        if (panel === changing) continue
        assert.equal(heightOf(panel.state), 180)
        assert.deepEqual(panel.events, [['resize', 180, 0]])
    }
})

test('Collapse 非法高度和时长、空内容与无效弹簧参数都能结束当前动作', async t => {
    const vm = await setup(t, { expanded: false, collapsedHeight: -10, duration: NaN, contentHeight: Infinity },
        async () => rect(110))
    assert.equal(vm.height(), 0)
    await vm.set({ expanded: true })
    await vm.advance(360)
    assert.equal(vm.height(), 110)
    await vm.set({ expanded: false, stiffness: -1 })
    assert.equal(vm.frames.size, 0)
    assert.equal(vm.height(), 0)
    await vm.set({ expanded: true, stiffness: undefined, contentHeight: 0 })
    assert.equal(vm.height(), 0)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(actions(vm.events), ['expand', 'expanded', 'collapse', 'collapsed', 'expand', 'expanded'])
})

test('Collapse Web 按布局高度量测，祖先缩放不改变目标尺寸', async t => {
    const vm = await mount(t, 'collapse', {}, hooks, {}, new Set(['WEB']))
    vm.state.content.value = { offsetWidth: 300, offsetHeight: 116, getBoundingClientRectAsync: async () => rect(58) }
    await flush()
    assert.equal(heightOf(vm.state), 116)
})

test('Collapse 连续重新揭示不重挂插槽，自动高度每次只读一次，停播后释放所有监听', async t => {
    const observers = mockObservers(t)
    const { advance, frames } = await timer(t)
    const panel = await view('mio-collapse/mio-collapse', hooks)
    const key = ref(0), show = ref(true)
    const history = []
    let renders = 0, reads = 0
    const { find } = await mountMotionView(t, async () => ({
        render: () => show.value ? h(panel, {
            duration: 160, revealKey: key.value, refreshKey: key.value,
            onResizeFrame: frame => history.push(frame.phase)
        }, () => {
            renders++
            return h('view', { class: 'stable-item' }, String(key.value))
        }) : null
    }))
    const item = find('stable-item')
    find('mio-collapse-content').getBoundingClientRectAsync = async () => {
        reads++
        return rect(key.value % 2 ? 156 : 52)
    }
    await flush()
    assert.equal(find('mio-collapse').style.height, '52px')
    assert.equal(reads, 1)
    for (let i = 1; i <= 20; i++) {
        key.value++
        await flush()
        const start = renders
        assert.equal(frames.size, 1)
        assert.equal(find('mio-collapse-clip').style.height, '0px')
        for (let n = 0; n < 10; n++) await advance(16)
        assert.equal(frames.size, 0)
        assert.equal(reads, i + 1)
        assert.equal(renders, start)
        assert.equal(find('stable-item'), item)
        assert.equal(find('mio-collapse-clip').style.height, '')
        assert.equal(find('mio-collapse-content').style.opacity, '')
        assert.equal(observers.filter(v => v.active).length, 1)
    }
    assert.equal(history.filter(p => p === 'start').length, 20)
    assert.equal(history.filter(p => p === 'end').length, 20)
    assert.equal(history.filter(p => p === 'update').length, 180)
    key.value++
    await flush()
    await advance(16)
    show.value = false
    await flush()
    assert.equal(history.at(-1), 'cancel')
    assert.equal(frames.size, 0)
    assert.equal(observers.filter(v => v.active).length, 0)
})

test('Collapse 等高揭示只改变裁切边界和内容，不重复向宿主写入相同外框高度', async t => {
    const { advance, frames } = await timer(t)
    const panel = await view('mio-collapse/mio-collapse', hooks)
    const version = ref(0)
    const { find } = await mountMotionView(t, async () => ({
        render: () => h(panel, { contentHeight: 52, revealKey: version.value }, () => h('view', String(version.value)))
    }))
    await flush()
    const box = find('mio-collapse')
    const writes = t.mock.method(box.style, 'setProperty')
    version.value++
    await flush()
    await advance(100)
    const clip = parseFloat(find('mio-collapse-clip').style.height)
    assert.ok(clip > 0 && clip < 52)
    for (let i = 0; i < 16; i++) await advance(17)
    assert.equal(box.style.height, '52px')
    assert.equal(writes.mock.calls.filter(({ arguments: args }) => args[0] === 'height').length, 0)
    assert.equal(frames.size, 0)
})

test('Collapse 直接写入容器高度，22 个动画帧无需重建插槽', async t => {
    const { advance, frames } = await timer(t)
    const panel = await view('mio-collapse/mio-collapse', hooks)
    const open = ref(false), text = ref('第一段内容')
    let renders = 0
    const { find } = await mountMotionView(t, async () => ({
        render: () => h(panel, { contentHeight: 100, expanded: open.value }, () => {
            renders++
            return h('view', text.value)
        })
    }))
    await flush()
    assert.equal(find('mio-collapse').style.height, '0px')
    const initialClass = find('mio-collapse').class
    assert.match(initialClass, /mio-collapse-from-zero/)
    open.value = true
    await flush()
    const start = renders
    for (let i = 0; i < 22; i++) await advance(17)
    assert.equal(renders, start)
    assert.equal(frames.size, 0)
    assert.equal(find('mio-collapse').style.height, '100px')
    assert.equal(find('mio-collapse-content').style.opacity, '')
    text.value = '第二段内容'
    await nextTick()
    assert.equal(renders, start + 1)
    assert.equal(find('mio-collapse').class, initialClass)
    assert.equal(find('mio-collapse').style.height, '100px')
})

test('Collapse 外层完全收起时保留内层状态，暂停测量和动画，重开按最新高度落位', async t => {
    const { frames, advance } = await timer(t)
    const component = await loadComponent(mioSource(file), hooks)
    const inner = configNode(component, {})
    const outer = configNode(component, { expanded: false, duration: 120 }, inner.render)
    mountConfigTree(t, outer.render)
    let size = 60, reads = 0
    inner.state.content.value = {
        async getBoundingClientRectAsync() { reads++; return rect(size) }
    }
    outer.state.content.value = { getBoundingClientRectAsync: async () => rect(size + 12) }
    await flush()
    size = 90
    inner.props.refreshKey = 'new'
    await flush()
    assert.equal(reads, 0)
    assert.equal(frames.size, 0)
    outer.props.expanded = true
    await flush()
    assert.equal(heightOf(inner.state), size)
    assert.equal(frames.size, 1)
    await advance(120)
    assert.equal(heightOf(outer.state), size + 12)
    outer.props.expanded = false
    await flush()
    await advance(120)
    const before = reads
    size = 160
    inner.props.refreshKey = 'hidden'
    await flush()
    assert.equal(reads, before)
    assert.equal(frames.size, 0)
})
