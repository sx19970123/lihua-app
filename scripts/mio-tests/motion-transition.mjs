import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { frameClock, mountMotionView } from './motion-view.mjs'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const { transitionStrategies, transitionDurations, playMotion } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const legacy = await import(mioSource('components/mio-transition/presets.ts'))

// 控制显示时钟与原生通知的到达次序，执行真实的组件、轨迹和播放引擎。
async function transition(t, props = {}, options = {}) {
    const { clock, frames, advance } = frameClock()
    const plans = [], reports = [], styles = {}, page = {}
    const backend = options.ios ? createBridge({
        prepareMotionNode: () => true,
        playMotion(id, data, end) {
            plans.push({ ...JSON.parse(data), end })
            if (options.sync) end()
            return true
        },
        stopMotion() {}
    }) : undefined
    const scope = { report: (...args) => reports.push(args), ...options.scope }
    const node = {
        style: { setProperty(key, value) { styles[key] = value } },
        getBoundingClientRectAsync: options.measure
    }
    const vm = await mount(t, 'motion-transition', props, {
        inject: () => scope,
        onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn },
        ...(options.nextTick && { transitionLayout: () => ({ afterRender: options.nextTick, afterRemoval: cb => cb() }) }),
        createMotion: settings => createMotionEngine(settings, backend, clock)
    })
    vm.state.element.value = options.node === undefined ? node : options.node
    // 默认从隐藏开始，等模板引用就绪后起播。
    async function show(value) {
        vm.props.show = value
        await nextTick()
        await nextTick()
    }
    return { ...vm, show, advance, node, frames, plans, styles, reports, page }
}

test('退场完成后同步重开必须换节点，清除旧插槽、透明度与整屏位移', async t => {
    for (const first of ['fade', 'slide-bottom']) {
        const show = ref(true), name = ref(first), enter = ref(true)
        const log = []
        const content = {
            setup() {
                onMounted(() => log.push('mount'))
                onUnmounted(() => log.push('unmount'))
                return () => h('view')
            }
        }
        const { find, advance, frames } = await mountMotionView(t, async transition => {
            transition.mounted = function () {
                this.$el.getBoundingClientRectAsync = async () => ({ height: 800 })
            }
            return {
                render: () => h(transition, {
                    show: show.value, name: name.value, enter: enter.value, fullscreen: true,
                    onAfterLeave() {
                        name.value = 'fade'
                        enter.value = first !== 'fade'
                        show.value = true
                    }
                }, () => h(content))
            }
        })
        await flush()
        await advance(360)
        const before = find('mio-motion-transition')
        show.value = false
        await flush()
        await advance(300)
        await advance(200)
        const after = find('mio-motion-transition')
        assert.deepEqual(log, ['mount', 'unmount', 'mount'])
        assert.notEqual(after, before)
        assert.equal(after.style.opacity ?? '1', '1')
        assert.equal(after.style.transform, undefined)
        assert.equal(frames.size, 0)
    }
})

test('微信等待本实例提交挂载和移除，旧视图迟到的回调不通知下一轮', async t => {
    const pending = []
    const proxy = { $nextTick() {
        const view = Promise.withResolvers()
        pending.push(view.resolve)
        return view.promise
    } }
    const vm = await mount(t, 'motion-transition', { motion: 'essential', show: true }, {
        getCurrentInstance: () => ({ proxy }), onPageShow() {}, onPageHide() {}, createMotion: assert.fail
    }, {}, new Set(['MP', 'MP-WEIXIN']))
    await flush()
    assert.deepEqual(vm.events, [['enter']])
    pending.shift()()
    await flush()
    vm.props.show = false
    await flush()
    assert.equal(vm.state.rendered.value, false)
    assert.deepEqual(vm.events, [['enter'], ['after-enter']])
    pending.shift()()
    await flush()
    assert.deepEqual(vm.events.at(-1), ['after-leave'])
    vm.props.show = true
    await flush()
    vm.props.show = false
    await flush()
    vm.unmount()
    pending.forEach(ready => ready())
    await flush()
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave'], ['enter']])
})

test('插槽变高和关闭在同一轮提交时，按更新后的节点高度滑出', async t => {
    const height = ref(64), show = ref(true), reads = []
    const { find, advance } = await mountMotionView(t, async transition => {
        transition.mounted = function () {
            this.$el.getBoundingClientRectAsync = () => {
                const size = this.$el.children.find(child => child.tag === 'view').height
                reads.push(size)
                return Promise.resolve({ height: size })
            }
        }
        return { render: () => h(transition, { name: 'slide-bottom', show: show.value },
            () => h('view', { height: height.value })) }
    })
    await flush()
    await advance(360)
    height.value = 200
    show.value = false
    await flush()
    const layer = find('mio-motion-transition')
    await advance(300)
    assert.deepEqual(reads, [64, 200])
    assert.match(layer.style.transform, /translate\(0px, 200px\)/)
    assert.equal(find('mio-motion-transition'), null)
})

test('滑入途中关闭立即冻结，等待新高度时不再前进，收到高度才折返', async t => {
    const pending = Promise.withResolvers()
    let reads = 0
    const vm = await transition(t, { name: 'slide-bottom' },
        { measure: () => ++reads === 1 ? { height: 800 } : pending.promise })
    await vm.show(true)
    await flush()
    vm.advance(40)
    const start = vm.styles.transform
    await vm.show(false)
    vm.advance(80)
    assert.equal(vm.styles.transform, start)
    assert.equal(vm.frames.size, 0)
    pending.resolve({ height: 830 })
    await flush()
    assert.equal(vm.styles.transform, start)
    vm.advance(300)
    assert.match(vm.styles.transform, /translate\(0px, 830px\)/)
    assert.deepEqual(vm.events, [['enter'], ['after-leave']])
})

test('首轮滑入高度为零只跳过入场，内容长高后仍能正常退场', async t => {
    const heights = [0, 120]
    const vm = await transition(t, { name: 'slide-bottom' }, { measure: () => ({ height: heights.shift() }) })
    await vm.show(true)
    await flush()
    assert.equal(vm.reports[0][1], 'instant')
    await vm.show(false)
    await flush()
    assert.equal(heights.length, 0)
    vm.advance(299)
    assert.equal(vm.state.rendered.value, true)
    vm.advance(1)
    assert.match(vm.styles.transform, /translate\(0px, 120px\)/)
    assert.equal(vm.state.rendered.value, false)
})

test('入场与退场量测无响应会及时收尾，迟到的高度不能再发事件或启动播放', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const first = Promise.withResolvers(), last = Promise.withResolvers()
    let reads = 0
    const vm = await transition(t, { name: 'slide-bottom' },
        { measure: () => ++reads === 1 ? first.promise : last.promise })
    await vm.show(true)
    await flush()
    t.mock.timers.tick(300)
    await flush()
    assert.deepEqual(vm.events, [['enter'], ['after-enter']])
    await vm.show(false)
    await flush()
    first.resolve({ height: 800 })
    await flush()
    assert.equal(vm.state.rendered.value, true)
    t.mock.timers.tick(300)
    await flush()
    last.resolve({ height: 800 })
    await flush()
    assert.equal(vm.state.rendered.value, false)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave']])
})

test('同一张策略表覆盖原版全部预设，容器保留名称校验且不自行调度动画', async () => {
    for (const name of Object.keys(legacy.transitionEnterMs)) {
        assert.equal(transitionStrategies[name].duration, transitionDurations[name])
        assert.equal(transitionDurations[name].enter, legacy.transitionEnterMs[name])
        assert.equal(transitionDurations[name].leave, legacy.transitionLeaveMs[name])
    }
    for (const [name, duration] of Object.entries(legacy.motionPresets)) {
        assert.equal(transitionStrategies[name].duration, duration)
        assert.equal(transitionDurations[name], undefined)
    }
    const file = mioSource('components/mio-motion-transition/mio-motion-transition.uvue')
    const component = await loadComponent(file, { createMotion: createMotionEngine })
    assert.equal(component.props.name.type, String)
    assert.equal(component.props.name.default, 'modal')
    assert.equal(component.props.motion.type, String)
    assert.equal(component.props.frameRate.type, String)
    const source = preprocess(file)
    assert.doesNotMatch(source, /setTimeout|setInterval|requestAnimationFrame|\.animate\(|@keyframes|transition-property|mio-native-/)
    assert.match(source, /v-if="rendered".*:flatten="false"/)
})

test('实例、平台、局部和应用偏好逐层撤销，只在提交时间线时选择刷新率', async t => {
    const plans = [], local = ref(undefined)
    const app = ref({ motionTransition: { motion: 'essential', frameRate: 'maximum' } })
    const backend = createBridge({
        prepareMotionNode: () => true,
        playMotion(id, data, end) { plans.push({ ...JSON.parse(data), end }); return true },
        stopMotion() {}
    })
    let engines = 0
    const component = await loadComponent(mioSource('components/mio-motion-transition/mio-motion-transition.uvue'), {
        onPageHide() {}, onPageShow() {},
        createMotion(options) { engines++; return createMotionEngine(options, backend) }
    })
    const a = configNode(component), b = configNode(component)
    mountConfigTree(t, () => [h(Provider, { config: local.value }, a.render), b.render()], app)
    a.state.element.value = { style: { setProperty() {} } }
    b.state.element.value = { style: { setProperty() {} } }
    a.props.show = b.props.show = true
    await flush()
    assert.equal(engines, 0)
    assert.deepEqual(a.events, [['enter'], ['after-enter']])
    local.value = { motion: 'full', motionTransition: { platform: { 'app-ios': { frameRate: 'system' } } } }
    await flush()
    assert.equal(plans.length, 0)
    a.props.show = b.props.show = false
    await flush()
    assert.equal(engines, 1)
    assert.equal(plans[0].preferHighFrameRate, false)
    assert.equal(b.state.rendered.value, false)
    a.props.frameRate = 'maximum'
    await flush()
    assert.equal(plans.length, 1)
    a.props.show = true
    await flush()
    assert.equal(plans[1].preferHighFrameRate, true)
    a.props.motion = 'essential'
    await flush()
    plans[0].end()
    plans[1].end()
    assert.deepEqual(a.events, [['enter'], ['after-enter'], ['enter'], ['after-enter']])
    assert.equal(a.state.rendered.value, true)
    delete a.props.motion
    delete a.props.frameRate
    a.props.show = false
    await flush()
    assert.equal(plans[2].preferHighFrameRate, false)
    local.value = undefined
    await flush()
    assert.equal(a.state.rendered.value, false)
    assert.equal(a.events.filter(([e]) => e === 'after-leave').length, 1)
    a.props.motion = 'full'
    a.props.show = true
    await flush()
    assert.equal(plans[3].preferHighFrameRate, true)
    app.value = undefined
    a.props.show = false
    await flush()
    assert.equal(plans[4].preferHighFrameRate, undefined)
    plans[4].end()
    assert.deepEqual(b.events, [['enter'], ['after-enter'], ['after-leave']])
})

test('系统减少动态效果优先于显式完整动效，切换或离页时只收尾一次，恢复不重播', async t => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
    const listeners = new Set()
    const media = {
        matches: false,
        addEventListener(_, fn) { listeners.add(fn) },
        removeEventListener(_, fn) { listeners.delete(fn) }
    }
    globalThis.matchMedia = () => media
    t.after(() => descriptor ? Object.defineProperty(globalThis, 'matchMedia', descriptor) : delete globalThis.matchMedia)
    const vm = await transition(t, { motion: 'full' })
    const second = await transition(t, { name: 'slide-bottom' }, { measure: assert.fail })
    assert.equal(listeners.size, 1)
    await vm.show(true)
    vm.advance(50)
    media.matches = true
    listeners.forEach(update => update())
    await second.show(true)
    await flush()
    assert.equal(vm.styles.opacity, '1')
    assert.match(vm.styles.transform, /scale\(1, 1\)/)
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(vm.events, [['enter'], ['after-enter']])
    assert.deepEqual(second.events, vm.events)
    media.matches = false
    listeners.forEach(update => update())
    await flush()
    assert.equal(vm.frames.size, 0)
    await vm.show(false)
    vm.advance(90)
    vm.page.hide()
    await flush()
    assert.equal(vm.frames.size, 0)
    assert.equal(vm.state.rendered.value, false)
    await vm.show(true)
    vm.page.show()
    await flush()
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave'], ['enter'], ['after-enter']])
    vm.unmount()
    second.unmount()
    assert.equal(listeners.size, 0)
})

test('关闭动效会取消在途高度读取，重新启用后从下次操作开始生效', async t => {
    const pending = Promise.withResolvers()
    let reads = 0
    const vm = await transition(t, { name: 'slide-bottom' },
        { measure: () => ++reads === 1 ? pending.promise : { height: 80 } })
    await vm.show(true)
    vm.props.motion = 'essential'
    await flush()
    assert.equal(vm.state.hiddenStart.value, false)
    assert.deepEqual(vm.events, [['enter'], ['after-enter']])
    pending.resolve({ height: 220 })
    delete vm.props.motion
    await flush()
    assert.equal(vm.frames.size, 0)
    await vm.show(false)
    await flush()
    assert.equal(vm.frames.size, 1)
    vm.advance(300)
    assert.match(vm.styles.transform, /translate\(0px, 80px\)/)
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave']])
})

test('跳过动画的 after-enter 能访问新插槽，未挂载或已卸载的节点没有完成通知', async t => {
    const events = []
    const child = { setup() { onMounted(() => events.push('mounted')); return () => h('view') } }
    await mountMotionView(t, async transition => ({
        render: () => h(transition, {
            show: true, enter: false, onEnter: () => events.push('enter'),
            onAfterEnter: () => events.push('after-enter')
        }, () => h(child))
    }))
    await flush()
    assert.deepEqual(events, ['enter', 'mounted', 'after-enter'])
    let ready
    const vm = await transition(t, { show: true, enter: false }, { nextTick: cb => { ready = cb } })
    vm.unmount()
    ready()
    assert.deepEqual(vm.events, [['enter']])
})

test('跳过入场时父级在 enter 里立即关闭，不补发 after-enter', async t => {
    const events = [], show = ref(false)
    const { find, frames } = await mountMotionView(t, async transition => ({
        render: () => h(transition, {
            show: show.value, enter: false, leave: false,
            onEnter() { events.push('enter'); show.value = false },
            onAfterEnter: () => events.push('after-enter'),
            onAfterLeave: () => events.push('after-leave')
        }, () => h('view'))
    }))
    show.value = true
    await flush()
    assert.equal(find('mio-motion-transition'), null)
    assert.deepEqual(events, ['enter', 'after-leave'])
    assert.equal(frames.size, 0)
})

test('平台在提交期间同步结束也先 enter 再 after-enter，重复完成无效', async t => {
    const vm = await transition(t, {}, { ios: true, sync: true })
    await vm.show(true)
    assert.deepEqual(vm.events, [['enter'], ['after-enter']])
    await vm.show(false)
    vm.plans.forEach(plan => plan.end())
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave']])
    assert.equal(vm.state.rendered.value, false)
    assert.equal(vm.frames.size, 0)
})

test('三种预设反复打断后没有帧任务，只有首次滑入和每次滑出需要量测', async t => {
    for (const name of ['modal', 'fade', 'slide-bottom']) {
        const measure = t.mock.fn(() => ({ height: 800 }))
        const vm = await transition(t, { name }, { measure })
        for (let i = 0; i < 10; i++) {
            await vm.show(true)
            await flush()
            vm.advance(60)
            await vm.show(false)
            await flush()
            vm.advance(60)
            await vm.show(true)
            vm.advance(360)
            assert.equal(vm.frames.size, 0)
            await vm.show(false)
            await flush()
            vm.advance(300)
            assert.equal(vm.frames.size, 0)
            assert.equal(vm.state.rendered.value, false)
        }
        assert.equal(measure.mock.callCount(), name === 'slide-bottom' ? 30 : 0)
        assert.equal(vm.events.filter(([e]) => e === 'after-enter').length, 10)
        assert.equal(vm.events.filter(([e]) => e === 'after-leave').length, 10)
    }
})

test('等待滑出高度时卸载会清除超时，旧结果不再触发退场', async t => {
    const clear = t.mock.method(globalThis, 'clearTimeout')
    const last = Promise.withResolvers()
    const vm = await transition(t, { name: 'slide-bottom', enter: false }, { measure: () => last.promise })
    await vm.show(true)
    await vm.show(false)
    const cleared = clear.mock.callCount()
    vm.unmount()
    assert.equal(clear.mock.callCount(), cleared + 1)
    last.resolve({ height: 420 })
    await flush()
    assert.equal(vm.frames.size, 0)
    assert.deepEqual(vm.events, [['enter'], ['after-enter']])
})

test('逐毫秒对照裁剪动画的原版曲线，起播不重复写入零，结束后释放时钟', async () => {
    const { clock, frames, advance } = frameClock()
    const fx = createMotionEngine({}, undefined, clock)
    for (const [name, duration] of Object.entries(legacy.motionPresets)) {
        const original = await import(mioSource(`components/mio-transition/effects/${name}.ts`))
        const values = []
        playMotion(fx, name, value => values.push(value))
        assert.deepEqual(values, [])
        for (let ms = 1; ms <= duration; ms++) {
            advance(1)
            assert.equal(values[ms - 1], original.ease(ms / duration), name + ' ' + ms + 'ms')
        }
        assert.equal(values.length, duration)
        assert.equal(values.at(-1), 1)
        assert.equal(frames.size, 0)
    }
})

test('同一预设可以并发播放，取消、重复取消和实例销毁均不补发终点', () => {
    const { clock, frames, advance } = frameClock()
    const fx = createMotionEngine({}, undefined, clock)
    const first = [], second = []
    const stop = playMotion(fx, 'move', value => first.push(value))
    playMotion(fx, 'move', value => second.push(value))
    advance(50)
    stop()
    stop()
    advance(50)
    fx.dispose()
    advance(400)
    assert.equal(first.length, 1)
    assert.equal(first[0], second[0])
    assert.equal(second.length, 2)
    assert.ok(second[0] < second[1] && second[1] < 1)
    assert.equal(frames.size, 0)
})

test('一次挂载沿用同一策略，卸载后才切换到新预设的量测和轨迹', async t => {
    const measure = t.mock.fn(async () => ({ height: 72 }))
    const vm = await transition(t, { name: 'fade' }, { measure })
    await vm.show(true)
    vm.advance(200)
    vm.props.name = 'slide-bottom'
    await vm.show(false)
    vm.advance(90)
    vm.props.enter = false
    await vm.show(true)
    assert.equal(vm.styles.opacity, '1')
    assert.equal(vm.styles.transform, undefined)
    assert.equal(measure.mock.callCount(), 0)
    await vm.show(false)
    vm.advance(180)
    assert.equal(vm.state.rendered.value, false)
    vm.props.enter = true
    await vm.show(true)
    await flush()
    assert.equal(measure.mock.callCount(), 1)
    assert.match(vm.styles.transform, /translate\(0px, 72px\)/)
    vm.advance(360)
    assert.match(vm.styles.transform, /translate\(0px, 0px\)/)
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['enter'], ['after-enter'], ['after-leave'], ['enter'], ['after-enter']])
})

test('初始可见的弹窗等模板引用就绪后播放，渲染前被关闭时不发 enter', async t => {
    for (const close of [true, false]) {
        let ready
        const vm = await transition(t, { show: true }, { ios: true, nextTick: cb => { ready = cb } })
        assert.equal(vm.state.rendered.value, true)
        assert.deepEqual(vm.events, [])
        if (close) await vm.show(false)
        await ready()
        assert.equal(vm.plans.length, close ? 0 : 1)
        assert.deepEqual(vm.events, close ? [['after-leave']] : [['enter']])
    }
})

test('Motion 弹窗先挂载再通知 enter，退场第 120ms 结束缩放，第 280ms 才卸载', async t => {
    const { show, advance, events, styles, state, frames } = await transition(t)
    assert.equal(state.rendered.value, false)
    assert.equal(state.fallbackStyle.value, '')
    await show(true)
    assert.equal(state.fallbackStyle.value, '')
    assert.deepEqual(events, [['enter']])
    assert.equal(styles.opacity, '0')
    assert.match(styles.transform, /scale\(1.18, 1.18\)/)
    advance(320)
    assert.equal(styles.opacity, '1')
    assert.match(styles.transform, /scale\(1, 1\)/)
    assert.deepEqual(events, [['enter'], ['after-enter']])
    await show(false)
    advance(120)
    assert.match(styles.transform, /scale\(1.01, 1.01\)/)
    assert.ok(+styles.opacity > 0 && +styles.opacity < 1)
    advance(159)
    assert.equal(state.rendered.value, true)
    advance(1)
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events, [['enter'], ['after-enter'], ['after-leave']])
    assert.equal(frames.size, 0)
})

test('通用时钟入场中关闭、退场最后 1ms 重开，插槽和画面不中断', async t => {
    const { show, advance, styles, events, state, frames } = await transition(t)
    await show(true)
    advance(90)
    const early = { ...styles }
    await show(false)
    assert.deepEqual(styles, early)
    advance(279)
    const last = { ...styles }
    await show(true)
    assert.deepEqual(styles, last)
    advance(1)
    assert.equal(state.rendered.value, true)
    assert.equal(frames.size, 1)
    advance(319)
    assert.equal(styles.opacity, '1')
    await show(false)
    advance(280)
    assert.deepEqual(events, [['enter'], ['enter'], ['after-enter'], ['after-leave']])
})

test('iOS 通过一个节点提交透明度和缩放，旧完成与卸载后的失败通知均无效', async t => {
    const { show, advance, plans, events, state, reports, unmount } = await transition(t, {}, { ios: true })
    await show(true)
    assert.equal(plans.length, 1)
    assert.equal(plans[0].layers.length, 1)
    assert.deepEqual(plans[0].layers[0].opacity.curves, [[.33, 1, .67, 1]])
    assert.deepEqual(plans[0].layers[0].transform.curves, [[.33, .9, .6, 1]])
    advance(110)
    await show(false)
    const layer = plans[1].layers[0]
    assert.ok(layer.opacity.values[0][0] > 0 && layer.opacity.values[0][0] < 1)
    assert.deepEqual(layer.transform.times, [0, 120 / 280, 1])
    advance(140)
    await show(true)
    plans[1].end()
    plans[0].end('上一轮失效')
    assert.equal(state.rendered.value, true)
    assert.equal(plans.length, 3)
    assert.ok(reports.every(entry => entry[1] === 'ios'))
    unmount()
    plans[2].end('已卸载')
    assert.deepEqual(events, [['enter'], ['enter']])
    assert.equal(reports.length, 3)
})

test('iOS 在途失效后整组交给脚本，不重复入场和退场通知', async t => {
    const vm = await transition(t, {}, { ios: true })
    await vm.show(true)
    vm.advance(100)
    vm.plans[0].end('视图失效')
    assert.deepEqual(vm.reports.at(-1), [true, 'script', '视图失效'])
    assert.ok(+vm.styles.opacity > 0 && +vm.styles.opacity < 1)
    vm.advance(220)
    await vm.show(false)
    vm.plans[1].end('退场回退')
    vm.advance(280)
    vm.plans[1].end()
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave']])
})

test('淡入不写变换，跳过动画时立即收尾，多个实例的时钟和清理互不影响', async t => {
    const a = await transition(t, { name: 'fade' })
    const b = await transition(t, { enter: false, leave: false })
    await a.show(true)
    await b.show(true)
    a.advance(100)
    assert.ok(+a.styles.opacity > 0 && +a.styles.opacity < 1)
    assert.equal(a.styles.transform, undefined)
    assert.equal(b.frames.size, 0)
    await b.show(false)
    assert.deepEqual(b.events, [['enter'], ['after-enter'], ['after-leave']])
    a.advance(100)
    assert.equal(a.styles.opacity, '1')
    await a.show(false)
    a.advance(180)
    assert.deepEqual(a.events, [['enter'], ['after-enter'], ['after-leave']])
})

test('底部滑入按真实高度移动，退场重量，折返不重复读取布局', async t => {
    const heights = [76.5, 110]
    const vm = await transition(t, { name: 'slide-bottom', fullscreen: true },
        { measure: async () => ({ height: heights.shift() }) })
    await vm.show(true)
    await flush()
    assert.match(vm.styles.transform, /76.5px/)
    assert.equal(vm.styles.opacity, '1')
    vm.advance(360)
    await vm.show(false)
    await flush()
    vm.advance(240)
    const leaving = vm.styles.transform
    assert.ok(parseFloat(leaving.split(',')[1]) > 100)
    await vm.show(true)
    assert.equal(vm.styles.transform, leaving)
    vm.advance(360)
    assert.match(vm.styles.transform, /translate\(0px, 0px\)/)
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['enter'], ['after-enter']])
})

test('等待首帧量测时关闭或销毁，晚到的高度不会启动播放', async t => {
    for (const unmount of [false, true]) {
        const pending = Promise.withResolvers()
        const vm = await transition(t, { name: 'slide-bottom' }, { measure: () => pending.promise })
        await vm.show(true)
        if (unmount) vm.unmount()
        else await vm.show(false)
        pending.resolve({ height: 200 })
        await flush()
        assert.deepEqual(vm.events, unmount ? [] : [['after-leave']])
        assert.equal(vm.frames.size, 0)
    }
})

test('空引用、不可写节点或无效高度均恢复交互，关闭不会卡住', async t => {
    for (const options of [{ node: null }, { node: {} }, { measure: async () => ({ height: NaN }) },
        { measure: async () => { throw new Error('量测失败') } }]) {
        const vm = await transition(t, { name: options.measure ? 'slide-bottom' : 'modal' }, options)
        await vm.show(true)
        await flush()
        if (options.measure) assert.equal(vm.state.hiddenStart.value, false)
        else assert.match(vm.state.fallbackStyle.value, /opacity:1/)
        assert.equal(vm.reports[0][1], 'instant')
        await vm.show(false)
        await flush()
        assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['after-leave']])
    }
})

test('重开时改为跳过入场，取消旧播放并立即恢复到终点', async t => {
    const vm = await transition(t, {}, { ios: true })
    await vm.show(true)
    vm.plans[0].end()
    await vm.show(false)
    vm.advance(140)
    vm.props.enter = false
    await vm.show(true)
    vm.plans[1].end()
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['enter'], ['after-enter']])
    assert.equal(vm.styles.opacity, '1')
    assert.match(vm.styles.transform, /scale\(1, 1\)/)
    assert.equal(vm.frames.size, 0)
    assert.equal(vm.reports.at(-1)[1], 'instant')
})

test('跳过入场时节点已断开，恢复静态样式，上一轮退场不能移除插槽', async t => {
    const vm = await transition(t, { name: 'fade' })
    await vm.show(true)
    vm.advance(200)
    await vm.show(false)
    vm.advance(75)
    vm.node.isConnected = false
    vm.props.enter = false
    await vm.show(true)
    vm.advance(180)
    assert.equal(vm.frames.size, 0)
    assert.match(vm.state.fallbackStyle.value, /opacity:1/)
    assert.deepEqual(vm.events, [['enter'], ['after-enter'], ['enter'], ['after-enter']])
    await vm.show(false)
    assert.deepEqual(vm.events.at(-1), ['after-leave'])
})

test('离场高度晚于重开返回时，旧量测不会改写位移或触发卸载', async t => {
    const pending = Promise.withResolvers()
    let count = 0
    const vm = await transition(t, { name: 'slide-bottom' },
        { measure: () => count++ === 0 ? { height: 60 } : pending.promise })
    await vm.show(true)
    await flush()
    vm.advance(140)
    await vm.show(false)
    await vm.show(true)
    pending.resolve({ height: 90 })
    await flush()
    vm.advance(360)
    assert.match(vm.styles.transform, /translate\(0px, 0px\)/)
    assert.deepEqual(vm.events, [['enter'], ['enter'], ['after-enter']])
    assert.equal(vm.state.rendered.value, true)
    assert.equal(vm.frames.size, 0)
})

// 让对照页给正式弹窗提供编排，保留真实的显隐组件、遮罩轨道与播放引擎。
async function panel(t, grouped) {
    let scope
    const writes = []
    const page = await demo(t)
    page.state.groupMask.value = grouped
    const modal = await mount(t, 'modal', { visible: true }, {
        inject: key => page.scopes[key],
        provide: (_, value) => { scope = value },
        useBackManager() {}, useFormFactor: () => ({}), WIDE_MIN: 600,
        useMioTheme: () => ({ isDark: false })
    })
    modal.state.mask.value = { setProgress: (value, keep) => writes.push([value, keep]) }
    const vm = await transition(t, {}, { ios: true, scope })
    let received = 0
    function notify() {
        for (const [event] of vm.events.slice(received)) {
            if (event === 'enter') modal.state.onEnter()
            if (event === 'after-enter') modal.state.finishEnter()
            if (event === 'after-leave') modal.state.finishClose()
        }
        received = vm.events.length
    }
    async function show(value) {
        modal.props.visible = value
        await vm.show(value)
        notify()
    }
    await show(true)
    return { ...vm, show, writes, modal, notify }
}

test('入场中切至必要动效，遮罩和面板同步落位，恢复后从完整遮罩退场', async t => {
    for (const grouped of [true, false]) {
        const vm = await panel(t, grouped)
        vm.advance(110)
        vm.props.motion = 'essential'
        await flush()
        vm.notify()
        assert.equal(vm.writes.at(-1)[0], 1)
        assert.equal(vm.styles.opacity, '1')
        assert.equal(vm.frames.size, 0)
        assert.deepEqual(vm.events, [['enter'], ['after-enter']])
        vm.props.motion = 'full'
        await vm.show(false)
        if (grouped) {
            vm.advance(140)
            assert.ok(Math.abs(vm.writes.at(-1)[0] - 0.125) < 1e-5)
            vm.advance(140)
        } else vm.plans.at(-1).end()
        vm.notify()
        assert.deepEqual(vm.modal.events, [['closed']])
    }
})

test('正式 Modal 面板起播即可确认，退场锁交互并保留加载，末帧才 closed', async t => {
    const { modal, plans, show, writes, notify } = await panel(t, false)
    const { state, props, events } = modal
    assert.equal(plans.length, 1)
    assert.equal(state.entered.value, true)
    state.confirm()
    assert.deepEqual(events, [['confirm']])
    props.confirmLoading = true
    await nextTick()
    await show(false)
    props.confirmLoading = false
    await nextTick()
    assert.equal(state.displayConfirmLoading.value, true)
    assert.equal(state.entered.value, false)
    state.cancel()
    state.confirm()
    plans[0].end()
    notify()
    assert.equal(state.rendered.value, true)
    assert.deepEqual(events, [['confirm']])
    plans[1].end()
    notify()
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events, [['confirm'], ['closed']])
    assert.deepEqual(writes, [])
})

test('同播遮罩与面板共用一个时钟，中途重开保留遮罩进度和插槽', async t => {
    const { modal, plans, writes, frames, advance, styles, show, notify } = await panel(t, true)
    assert.equal(plans.length, 0)
    assert.equal(frames.size, 1)
    assert.deepEqual(writes[0], [0, true])
    advance(160)
    assert.ok(Math.abs(writes.at(-1)[0] - 0.875) < 1e-5)
    assert.ok(+styles.opacity > 0 && +styles.opacity < 1)
    advance(160)
    assert.deepEqual(writes.at(-1), [1, true])
    await show(false)
    advance(140)
    const middle = writes.at(-1)
    assert.ok(Math.abs(middle[0] - 0.125) < 1e-5)
    await show(true)
    assert.deepEqual(writes.at(-1), middle)
    assert.equal(frames.size, 1)
    advance(320)
    notify()
    assert.deepEqual(modal.events, [])
    assert.equal(modal.state.entered.value, true)
    await show(false)
    advance(280)
    notify()
    assert.deepEqual(writes.at(-1), [0, true])
    assert.deepEqual(modal.events, [['closed']])
    assert.equal(frames.size, 0)
})

async function demo(t) {
    const scopes = {}
    let hide
    const vm = await mount(t, 'pages/component/motion-transition.uvue', {}, {
        motion: createMotionEngine(),
        provide: (key, value) => { scopes[key] = value },
        onHide: fn => { hide = fn }, supportsGlass: () => true
    })
    return { ...vm, hide, scopes }
}

test('对照页手动关闭、切换实现、页面隐藏与卸载都能取消计划中的重开', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { state, hide, unmount } = await demo(t)
    for (const stop of [state.close, () => state.selectRoute('script'), hide, unmount]) {
        state.run('reopen')
        assert.equal(state.visible.value, true)
        t.mock.timers.tick(500)
        assert.equal(state.visible.value, false)
        stop()
        t.mock.timers.tick(140)
        assert.equal(state.visible.value, false)
    }
})

test('弹窗与插槽各自上报播放路径，同时切换兼容模式时保留预设', async t => {
    const { state, scopes } = await demo(t)
    const preview = scopes['mio-motion-transition-scope']
    const modal = scopes['mio-modal-motion-scope'](() => {})
    modal.report(true, 'ios', null)
    preview.report(true, 'script', '插槽回退')
    assert.equal(state.path.value, 'iOS 图层')
    assert.equal(state.previewPath.value, '通用时钟')
    assert.equal(state.reason.value, '')
    state.preset.value = 'slide-bottom'
    await nextTick()
    state.selectRoute('script')
    assert.equal(modal.driver(), 'script')
    assert.equal(preview.driver(), 'script')
    assert.equal(state.name.value, 'slide-bottom')
    assert.equal(state.entries.value.length, 0)
})
