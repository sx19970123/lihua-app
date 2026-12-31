import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock } from './motion-view.mjs'
import { loadComponent, mioSource } from './runtime.mjs'

const Switch = await loadComponent(mioSource('components/mio-switch/mio-switch.uvue'), {
    onPageHide() {}, onPageShow() {}, useMioTheme: () => ({ isDark: false })
})
const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))

test('Switch 同页重挂共用显隐回调，离页取消当前拖动并丢弃旧量测，返回后只补测一次', async t => {
    const hides = [], shows = [], pending = []
    const original = uni.createSelectorQuery
    t.after(() => {
        if (original) uni.createSelectorQuery = original
        else delete uni.createSelectorQuery
    })
    uni.createSelectorQuery = () => ({
        in() { return this }, select() { return this }, boundingClientRect() { return this },
        exec(fn) { pending.push(width => fn([{ width }])) }
    })
    const component = await loadComponent(mioSource('components/mio-switch/mio-switch.uvue'), {
        onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) }
    })
    const control = configNode(component, { haptic: false })
    const visible = ref(true)
    mountConfigTree(t, () => visible.value ? control.render() : null)
    const first = control.state
    visible.value = false
    await nextTick()
    const oldRevision = first.viewRevision.value
    visible.value = true
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [1, 1])
    const { state, props } = control
    state.railElement.value = {}
    await nextTick()
    pending.at(-1)(60)
    for (const width of [90, 120]) {
        const { length, revision } = state.viewPlan.value
        state.onViewSample({ phase: 'hold', revision, length })
        state.onViewSample({ phase: 'move', revision, length, raw: 30, speed: 0 })
        assert.equal(state.viewDragging.value, true)
        const count = pending.length
        hides[0]()
        assert.equal(state.viewDragging.value, false)
        assert.equal(first.viewRevision.value, oldRevision)
        pending.at(-1)(500)
        assert.equal(state.distance.value, length)
        props.rootStyle = { width: width + 'px' }
        await nextTick()
        assert.equal(pending.length, count)
        shows[0]()
        await nextTick()
        assert.equal(pending.length, count + 1)
        pending.at(-1)(width)
        assert.equal(state.distance.value, width)
    }
    assert.deepEqual(control.events, [])
})

function setup(t, options = {}, input = {}) {
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    const feedback = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => feedback.push(type))
    const item = configNode(Switch, input)
    mountConfigTree(t, item.render, options)
    const { state } = item
    function sample(phase, raw = 0, speed = 0) {
        const { length, revision } = state.viewPlan.value
        state.onViewSample({ phase, length, revision, raw, speed, age: 0 })
    }
    return { ...item, feedback, sample, advance: time.advance }
}

function press(state) {
    const point = { identifier: 1, clientX: 20, clientY: 20 }
    state.touchStart({ touches: [point], changedTouches: [point] })
    return () => state.touchEnd({ touches: [], changedTouches: [point] }, false)
}

function tap(state) {
    const release = press(state)
    release()
}

test('Switch 按字段读取组件和平台默认值，Props 与就近配置可撤销，兄弟独立', async t => {
    const app = { round: false, disabled: true, haptic: false, frameRate: 'maximum',
        switch: { size: 'small', checkedColor: 'success', platform: { 'app-ios': { size: 'large' } } } }
    const local = ref({ size: 'medium', readonly: true, frameRate: 'system',
        switch: { checkedColor: '', uncheckedColor: '', thumbColor: '', elastic: false, maxStretch: 0 } })
    const a = configNode(Switch, { disabled: false, readonly: false, haptic: true, thumbShape: 'capsule' })
    const b = configNode(Switch)
    mountConfigTree(t, () => h('view', [h(Provider, { config: local.value }, a.render), b.render()]), app)
    const snapshot = ({ state: s }) => [s.height.value, s.thumbShape.value, s.viewActive.value,
        s.config.haptic.value, s.config.elastic.value, s.maxStretch.value, s.viewPlan.value.preferHighFrameRate]
    assert.deepEqual(snapshot(a), [28, 'capsule', true, true, false, 0, false])
    assert.deepEqual(snapshot(b), [32, 'circle', false, false, true, 12, undefined])
    assert.deepEqual([a.state.checkedColor.value, a.state.uncheckedColor.value, a.state.thumbColor.value], ['', '', ''])
    a.props.thumbShape = a.props.haptic = a.props.disabled = undefined
    local.value.switch = { disabled: false, maxStretch: 4 }
    await nextTick()
    assert.deepEqual(snapshot(a), [28, 'circle', true, false, true, 4, false])
    local.value = undefined
    await nextTick()
    assert.deepEqual(snapshot(a), snapshot(b))
    assert.equal(a.state.checkedColor.value, 'success')
})

test('Switch 原生跟手计划区分申请高刷、本次跟随系统和撤销偏好', async t => {
    const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
    const plans = []
    const bridge = createBridge({
        listenMotionScenes() {}, prepareMotionNode: () => true, stopMotion() {},
        attachMotionFollow(_, area, data) { plans.push(JSON.parse(data)); return true },
        syncMotionFollow(_, data) { plans.push(JSON.parse(data)); return true }
    })
    const options = reactive({ frameRate: 'maximum' })
    const { state } = setup(t, options)
    const driver = bridge.attachFollow({}, {}, {}, state.viewPlan.value, assert.fail)
    t.after(() => driver.dispose())
    options.switch = { frameRate: 'system' }
    assert.ok(driver.sync(state.viewPlan.value))
    delete options.switch
    delete options.frameRate
    assert.ok(driver.sync(state.viewPlan.value))
    assert.deepEqual(plans.map(p => p.preferHighFrameRate), [true, false, undefined])
    assert.equal(Object.hasOwn(plans[2], 'preferHighFrameRate'), false)
})

test('Switch 脚本按压、落位和 UIKit 系统开关不读取原生跟手偏好', t => {
    const options = { haptic: false, get frameRate() { assert.fail('本路径不应请求刷新率') } }
    const { state, advance } = setup(t, options, { checkedText: '开' })
    assert.equal(state.motionPath.value, 'script')
    tap(state)
    advance(500)
    assert.equal(state.progress.value, 1)
    const system = configNode(Switch, { useNative: true })
    mountConfigTree(t, system.render, options)
    assert.equal(system.state.motionPath.value, 'system')
    system.state.nativeSelect(true)
    assert.equal(system.state.progress.value, 1)
})

test('Switch 拉长上限 0 保留碰撞与越界，切换必要动效不丢拖动、提交与单次触感', async t => {
    const options = reactive({ switch: { maxStretch: 0 } })
    const { sample, advance, state, events, feedback } = setup(t, options)
    const end = state.minTravel.value
    sample('hold')
    advance(60)
    assert.equal(state.thumbStretch.value, 0)
    sample('move', -12)
    assert.ok(state.pull.value < 0)
    sample('move', end, 1.2)
    assert.ok(state.collision.value)
    assert.deepEqual(feedback, ['light'])
    options.motion = 'essential'
    await nextTick()
    assert.equal(state.collision.value, null)
    sample('move', end + 10)
    assert.equal(state.pull.value, 0)
    sample('release', end, 1.2)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
    assert.deepEqual(feedback, ['light'])
    options.haptic = false
    sample('hold')
    sample('move', 0, -1.2)
    sample('release', 0, -1.2)
    assert.equal(state.collision.value, null)
    assert.equal(events.at(-1)[1], false)
    assert.deepEqual(feedback, ['light'])
})

test('Switch 轻点途中开关必要动效，不恢复旧拉伸，后续手势恢复完整动效', async t => {
    const options = reactive({ motion: 'full' })
    const { sample, advance, state } = setup(t, options, { maxStretch: 5 })
    sample('hold')
    sample('release')
    advance(24)
    assert.ok(state.thumbStretch.value > 0)
    options.motion = 'essential'
    await nextTick()
    assert.equal(state.thumbStretch.value, 0)
    advance(30)
    options.motion = undefined
    await nextTick()
    assert.equal(state.thumbStretch.value, 0)
    advance(300)
    assert.equal(state.progress.value, 1)
    sample('hold')
    advance(60)
    assert.ok(state.thumbStretch.value > 0)
})

test('Switch 等待期间改变外观和 loading 不取消业务确认，触感以提交时的配置为准', async t => {
    const options = reactive({ haptic: false })
    const approval = Promise.withResolvers()
    const { state, props, events, feedback } = setup(t, options, { beforeChange: () => approval.promise })
    tap(state)
    assert.equal(state.busy.value, true)
    options.motion = 'essential'
    options.haptic = true
    options.size = 'small'
    props.loading = true
    await nextTick()
    assert.equal(state.progress.value, 0)
    approval.resolve(true)
    await nextTick()
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
    assert.deepEqual(feedback, ['light'])
    assert.equal(state.busy.value, true)
    props.loading = false
    await nextTick()
    assert.equal(state.busy.value, false)
})

test('Switch 只读或禁用再撤销，旧确认不能覆盖新请求，拒绝和异常均不触发震动', async t => {
    const options = reactive({})
    const requests = []
    const { state, events, feedback } = setup(t, options, { beforeChange() {
        const task = Promise.withResolvers()
        requests.push(task)
        return task.promise
    } })
    for (const key of ['readonly', 'disabled']) {
        tap(state)
        assert.equal(state.busy.value, true)
        options[key] = true
        await nextTick()
        assert.equal(state.busy.value, false)
        tap(state)
        options[key] = undefined
        await nextTick()
    }
    tap(state)
    assert.equal(requests.length, 3)
    requests[0].resolve(true)
    requests[1].resolve(true)
    await nextTick()
    assert.equal(state.busy.value, true)
    requests[2].resolve(false)
    await nextTick()
    tap(state)
    requests[3].reject(new Error('保存失败'))
    await nextTick()
    assert.equal(state.busy.value, false)
    assert.deepEqual([events, feedback], [[], []])
})

test('Switch 脚本手势在松手同一轮被锁定，既不切换也不发起确认', async t => {
    const options = reactive({})
    const { state, props, events, feedback } = setup(t, options, { checkedText: '开启' })
    const release = press(state)
    options.disabled = true
    release()
    assert.deepEqual([events, feedback], [[], []])
    options.disabled = false
    const confirm = t.mock.fn(() => true)
    props.beforeChange = confirm
    await nextTick()
    const releaseGuarded = press(state)
    options.readonly = true
    releaseGuarded()
    assert.equal(confirm.mock.callCount(), 0)
    assert.deepEqual([events, feedback], [[], []])
})

test('Switch 等待时同一轮加锁再解除，旧确认仍然失效', async t => {
    const options = reactive({})
    const approval = Promise.withResolvers()
    const { state, events, feedback } = setup(t, options, { beforeChange: () => approval.promise })
    tap(state)
    assert.equal(state.busy.value, true)
    options.readonly = true
    options.disabled = true
    options.readonly = options.disabled = undefined
    approval.resolve(true)
    await nextTick()
    assert.equal(state.busy.value, false)
    assert.deepEqual([events, feedback], [[], []])
})

test('Switch 同步确认中开启只读，松手后不残留按压形变', async t => {
    const options = reactive({})
    const { state, advance, events, feedback } = setup(t, options, { beforeChange() {
        options.readonly = true
        return true
    } })
    const release = press(state)
    await nextTick()
    advance(50)
    assert.ok(state.thumbStretch.value > 0)
    release()
    await nextTick()
    advance(600)
    assert.equal(state.thumbStretch.value, 0)
    assert.equal(state.progress.value, 0)
    assert.deepEqual([events, feedback], [[], []])
})

test('Switch iOS 系统路径遵守只读和异步撤销，不重复轻震', async t => {
    const options = reactive({ readonly: true })
    const approval = Promise.withResolvers()
    const { state, events, feedback } = setup(t, options, { useNative: true, beforeChange: () => approval.promise })
    assert.equal(state.native.value, true)
    state.nativeSelect(true)
    assert.equal(state.busy.value, false)
    options.readonly = false
    await nextTick()
    state.nativeSelect(true)
    assert.equal(state.progress.value, 1)
    options.disabled = true
    await nextTick()
    assert.equal(state.progress.value, 0)
    approval.resolve(true)
    await nextTick()
    assert.deepEqual([events, feedback], [[], []])
})
