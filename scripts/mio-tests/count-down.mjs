import assert from 'node:assert/strict'
import test from 'node:test'
import { getCurrentInstance, h, nextTick, reactive, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, view } from './motion-view.mjs'
import { tabularText } from './tabular-number.mjs'

const epoch = 100_000

// 通过 Vue 实际暴露的组件 ref 操作计时，记录每次 change 的剩余毫秒和 finish 顺序。
async function setup(t, input, slots) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    let api, hide, show
    const vm = await mount(t, 'count-down', { ...input, ref: value => { api = value } }, {
        onPageHide(fn) { hide = fn },
        onPageShow(fn) { show = fn },
    }, slots)
    return {
        ...vm, api, hide, show,
        tick: ms => t.mock.timers.tick(ms),
        change: async props => { Object.assign(vm.props, props); await nextTick() },
        current: () => vm.state.current.value,
        log: () => vm.events.map(([name, value]) => name === 'change' ? value.remaining : name),
    }
}

test('CountDown 自动开始，对齐秒边界更新，归零先派发最终快照再完成', async t => {
    const { current, state, tick, events, log } = await setup(t, { time: 2001 })
    assert.equal(current().text, '00:00:03')
    assert.equal(current().running, true)
    assert.equal(state.instant.value, true)
    assert.deepEqual(events, [])
    tick(1)
    assert.equal(state.instant.value, false)
    assert.deepEqual(events, [['change', current()]])
    tick(1000)
    tick(999)
    assert.equal(current().text, '00:00:01')
    assert.deepEqual(log(), [2000, 1000])
    tick(1)
    assert.equal(current().running, false)
    assert.deepEqual(events.slice(-2), [['change', current()], ['finish']])
    assert.deepEqual(log(), [2000, 1000, 0, 'finish'])
})

test('CountDown 同步 change 占用时间不推迟截止点，回调中暂停会撤销下一次唤醒', async t => {
    const { api, tick, events, current, log } = await setup(t, { time: 2000 })
    const push = events.push.bind(events)
    events.push = event => {
        const length = push(event)
        if (event[1]?.remaining === 1000) {
            t.mock.timers.setTime(Date.now() + 250)
            if (length > 1) api.pause()
        }
        return length
    }
    tick(1000)
    tick(750)
    assert.deepEqual(log(), [1000, 0, 'finish'])
    api.start()
    tick(1000)
    tick(2000)
    assert.equal(current().remaining, 750)
    assert.deepEqual(log(), [1000, 0, 'finish', 1000])
})

test('CountDown 手动开始，暂停冻结精确余量，反复调用和切页不改变进度', async t => {
    const { api, current, tick, hide, show, log, state, change } = await setup(t, { time: 2500, autoStart: false })
    tick(5000)
    assert.equal(current().running, false)
    api.start()
    tick(320)
    api.start()
    api.pause()
    hide()
    tick(10000)
    show()
    api.pause()
    assert.equal(current().remaining, 2180)
    assert.equal(current().running, false)
    api.start()
    tick(180)
    assert.deepEqual(log(), [2000])
    api.reset()
    tick(3000)
    assert.equal(state.instant.value, true)
    assert.equal(current().remaining, 2500)
    await change({ time: 500 })
    tick(500)
    assert.equal(current().running, false)
    assert.equal(current().remaining, 500)
    assert.deepEqual(log(), [2000])
})

test('CountDown 固定截止时间优先，重置和继续重算余量，暂停期间超时只结算一次', async t => {
    const { api, current, tick, log, change } = await setup(t, { time: 1000, deadline: epoch + 5000 })
    tick(250)
    api.reset()
    assert.equal(current().remaining, 4750)
    tick(1000)
    assert.equal(current().running, false)
    api.start()
    assert.equal(current().remaining, 3750)
    api.pause()
    await change({ time: 8000 })
    tick(1500)
    assert.equal(current().remaining, 3750)
    api.start()
    assert.equal(current().remaining, 2250)
    api.pause()
    tick(10000)
    assert.deepEqual(log(), [2250])
    api.start()
    api.start()
    assert.equal(current().running, false)
    assert.deepEqual(log(), [2250, 0, 'finish'])
})

test('CountDown 后台不刷新，恢复直接校准，跳过中间秒数并只补一次到期', async t => {
    const { tick, hide, show, current, log, state } = await setup(t, { time: 6000 })
    tick(1000)
    hide()
    tick(2250)
    assert.deepEqual(log(), [5000])
    show()
    await nextTick()
    assert.equal(current().remaining, 2750)
    assert.equal(state.instant.value, true)
    tick(750)
    assert.equal(state.instant.value, false)
    hide()
    tick(5000)
    assert.deepEqual(log(), [5000, 2750, 2000])
    show()
    hide()
    show()
    await nextTick()
    assert.equal(state.instant.value, true)
    assert.deepEqual(log(), [5000, 2750, 2000, 0, 'finish'])
})

test('CountDown 回到前台时父页面同时换格式和截止时间，丢弃已取消的旧到期事件', async t => {
    const { props, tick, current, hide, show, log } = await setup(t, { deadline: epoch + 2000 })
    hide()
    tick(3000)
    props.format = 's 秒'
    props.deadline = Date.now() + 3000
    show()
    await nextTick()
    assert.deepEqual(log(), [])
    assert.equal(current().text, '3 秒')
    tick(1000)
    tick(2000)
    assert.deepEqual(log(), [2000, 0, 'finish'])
})

test('CountDown 先收到显示回调，同一轮再更新父级目标，不结算旧截止时间', async t => {
    const { props, tick, current, hide, show, log } = await setup(t, { deadline: epoch + 2000 })
    hide()
    tick(3000)
    show()
    props.deadline = Date.now() + 3000
    await nextTick()
    assert.deepEqual(log(), [])
    assert.equal(current().remaining, 3000)
    tick(3000)
    assert.deepEqual(log(), [0, 'finish'])
})

test('CountDown 恢复当轮重置或暂停后不重新调度，继续时只结算当前轮', async t => {
    const { api, tick, hide, show, log, current } = await setup(t, { time: 2000 })
    hide()
    tick(3000)
    show()
    api.reset()
    await nextTick()
    assert.equal(current().running, false)
    api.start()
    hide()
    tick(500)
    show()
    api.pause()
    await nextTick()
    tick(2000)
    assert.equal(current().remaining, 1500)
    assert.deepEqual(log(), [])
    api.start()
    tick(1500)
    assert.deepEqual(log(), [0, 'finish'])
})

test('CountDown 无效初值和已过期目标保持静止，换源与卸载取消旧回调', async t => {
    const { api, tick, current, change, unmount, log } = await setup(t, {})
    // 故意传入字符串，开发版 Vue 会同时报告属性类型错误。
    const warn = t.mock.method(console, 'warn', message => assert.match(message, /Invalid prop: .*"time"/))
    for (const input of [{ time: -1 }, { time: Infinity }, { time: '5000' }, { time: 1000, deadline: epoch }, { deadline: NaN }]) {
        await change(input)
        api.start()
        assert.equal(current().remaining, 0)
        assert.equal(current().running, false)
    }
    warn.mock.restore()
    await change({ deadline: epoch + 500 })
    tick(250)
    await change({ deadline: undefined, time: 2500 })
    tick(500)
    assert.deepEqual(log(), [2000])
    await change({ deadline: Date.now() + 3500 })
    assert.equal(current().remaining, 3500)
    tick(500)
    unmount()
    tick(5000)
    assert.deepEqual(log(), [2000, 3000])
})

test('CountDown 切换格式、动效和样式保留截止时刻，按新精度调度', async t => {
    const { tick, state, current, change, log } = await setup(t, { time: 2250 })
    tick(250)
    tick(200)
    await change({ format: 's.S', animated: false, rootStyle: { fontSize: '28px', color: 'red', padding: '4px' } })
    assert.equal(current().text, '1.8')
    assert.equal(state.instant.value, true)
    assert.equal(state.style.value.root.padding, '4px')
    assert.equal(state.style.value.text.fontSize, '28px')
    assert.equal(state.style.value.text.color, 'red')
    assert.deepEqual(log(), [2000])
    tick(100)
    assert.equal(current().text, '1.7')
    await change({ animated: true, rootStyle: undefined, format: 'mm:ss' })
    assert.equal(state.style.value.text.color, undefined)
    assert.equal(state.style.value.root.padding, undefined)
    tick(700)
    tick(1000)
    assert.deepEqual(log(), [2000, 1700, 1000, 0, 'finish'])
})

test('CountDown 分钟精度只在显示变化时通知，重置后等待手动开始', async t => {
    const { api, tick, current, log } = await setup(t, { time: 61000, format: 'mm' })
    tick(1000)
    tick(1000)
    assert.equal(current().text, '01')
    assert.deepEqual(log(), [60000])
    api.reset()
    tick(61000)
    assert.equal(current().text, '02')
    assert.equal(current().running, false)
    assert.deepEqual(log(), [60000])
})

test('CountDown 默认展示按分钟、小时和天唤醒，跨边界与归零不延迟', async t => {
    const { tick, current, log, change } = await setup(t, {})
    const timer = t.mock.method(globalThis, 'setTimeout')
    for (const [format, unit] of [['mm', 60000], ['HH', 3600000], ['DD', 86400000]]) {
        const before = timer.mock.callCount()
        await change({ time: unit + 1250, format })
        assert.equal(current().text, '02')
        tick(1250)
        assert.equal(current().text, '01')
        tick(unit - 1)
        assert.equal(current().text, '01')
        tick(1)
        assert.equal(current().text, '00')
        assert.deepEqual(log().slice(-3), [unit, 0, 'finish'])
        assert.deepEqual(timer.mock.calls.slice(before).map(c => c.arguments[1]), [1250, unit])
    }
})

test('CountDown 分钟格式的自定义插槽仍按秒更新总秒数，显示相同时不重复发 change', async t => {
    const { tick, current, log } = await setup(t, { time: 61000, format: 'mm' }, { default: () => null })
    tick(1000)
    tick(1000)
    assert.equal(current().totalSeconds, 59)
    assert.equal(current().text, '01')
    assert.deepEqual(log(), [60000])
})

test('CountDown 动态挂载插槽的第一次渲染已校准，移除后恢复按分钟唤醒', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    const timer = t.mock.method(globalThis, 'setTimeout')
    const Countdown = await view('mio-count-down/mio-count-down', { onPageHide() {}, onPageShow() {} })
    const custom = ref(false)
    const seconds = []
    const slot = ({ totalSeconds }) => { seconds.push(totalSeconds); return h('text', String(totalSeconds)) }
    mountConfigTree(t, () => h(Countdown, { time: 120000, format: 'mm' }, custom.value ? { default: slot } : undefined))
    t.mock.timers.tick(27000)
    custom.value = true
    await nextTick()
    assert.deepEqual(seconds, [93])
    t.mock.timers.tick(1000)
    await nextTick()
    assert.deepEqual(seconds, [93, 92])
    custom.value = false
    await nextTick()
    assert.equal(timer.mock.calls.at(-1).arguments[1], 32000)
})

test('CountDown 后台由默认读数切换为插槽，返回时仍通知跨过的显示边界', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    let hide, show
    const Countdown = await view('mio-count-down/mio-count-down', {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    const custom = ref(false)
    const changes = []
    const props = { time: 120000, format: 'mm', onChange: value => changes.push(value.totalSeconds) }
    mountConfigTree(t, () => h(Countdown, props, custom.value ? { default: () => h('text') } : undefined))
    hide()
    t.mock.timers.tick(68000)
    custom.value = true
    await nextTick()
    assert.deepEqual(changes, [])
    show()
    await nextTick()
    assert.deepEqual(changes, [52])
    t.mock.timers.tick(52000)
    assert.deepEqual(changes, [52, 0])
})

test('iOS 倒计时的独立标点和单位自然测宽，单个小数位和事件文本保持原样', async t => {
    const { state, current, change, events, tick } = await setup(t, { time: 669130, format: 'mm:ss.SS 秒后重发' })
    const Label = await view('../shared/mio/count-down/count-down-label', {}, {
        'mio-count-to': props => h('text', String(props.value).padStart(props['min-digits'], '0'))
    })
    for (const [format, raw, shown] of [
        ['mm:ss.SS 秒后重发', '11:09.13 秒后重发', '11:\u200b09.\u200b13 秒后重发'],
        ['mm:ss.S%', '11:09.2%', '11:\u200b09.\u200b2%\u200b'],
        ['mm:ss[W]', '11:10W', '11:\u200b10W\u200b']
    ]) {
        await change({ format })
        const html = await renderToString(h(Label, { parts: state.display.value.parts, instant: true, textStyle: {} }))
        assert.equal(html.replace(/<[^>]*>/g, ''), shown)
        assert.equal(current().text, raw)
    }
    tick(130)
    assert.equal(events.at(-1)[1].text, '11:09W')
})

test('CountDown 切换等宽和滚动后百分秒保留前导零，按原时刻归零', async t => {
    const { state, tick, change, current, log } = await setup(t, { time: 110, format: 'mm:ss.SS 秒' })
    assert.deepEqual(await tabularText('count-down', state), [])
    await change({ tabularDigits: true })
    assert.deepEqual(await tabularText('count-down', state), ['11'])
    tick(16)
    assert.deepEqual(await tabularText('count-down', state), ['10'])
    await change({ animated: false })
    tick(16)
    assert.equal(current().text, '00:00.08 秒')
    assert.deepEqual(await tabularText('count-down', state), ['08'])
    await change({ tabularDigits: false })
    assert.deepEqual(await tabularText('count-down', state), [])
    tick(78)
    assert.deepEqual(log(), [94, 78, 0, 'finish'])
})

test('CountDown 等宽数字按应用、平台和局部配置继承，显式 false 和逐层撤销不重启', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    const Countdown = await loadComponent(mioSource('components/mio-count-down/mio-count-down.uvue'), {
        onPageHide() {}, onPageShow() {}
    })
    const app = ref({ countDown: { tabularDigits: false, platform: { 'app-ios': { tabularDigits: true } } } })
    const local = ref({ countDown: { tabularDigits: false } })
    const a = configNode(Countdown, { time: 500, format: 's.SS', animated: false })
    const b = configNode(Countdown, { time: 500, format: 's.SS' })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, a.render), b.render()], app)
    const read = item => tabularText('count-down', item.state)
    assert.deepEqual(await read(a), [])
    assert.deepEqual(await read(b), ['50'])
    t.mock.timers.tick(200)
    a.props.tabularDigits = true
    await nextTick()
    assert.deepEqual(await read(a), ['30'])
    delete a.props.tabularDigits
    await nextTick()
    assert.deepEqual(await read(a), [])
    local.value = undefined
    await nextTick()
    assert.deepEqual(await read(a), ['30'])
    a.props.tabularDigits = false
    await nextTick()
    assert.deepEqual(await read(a), [])
    assert.deepEqual(await read(b), ['30'])
    app.value = undefined
    await nextTick()
    assert.deepEqual(await read(b), [])
    t.mock.timers.tick(300)
    for (const item of [a, b]) assert.deepEqual(item.events.map(([name]) => name), ['change', 'change', 'finish'])
})

test('CountDown 真实模板将动效偏好交给内置 CountTo，滚动中降级、撤销和关闭均不影响到期', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
    const time = frameClock()
    const hooks = { onPageHide() {}, onPageShow() {} }
    const CountTo = await loadComponent(mioSource('components/mio-count-to/mio-count-to.uvue'), {
        ...hooks, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    let number
    const label = await view('../shared/mio/count-down/count-down-label', {}, {
        'mio-count-to': { ...CountTo, setup(props, context) {
            number = CountTo.setup(props, context)
            return () => h('text')
        } }
    })
    const Countdown = await view('mio-count-down/mio-count-down', hooks, {
        'mio-config-provider': Provider, 'count-down-label': label
    })
    const local = ref({ countDown: { motion: 'full' } })
    const props = reactive({ time: 5000, format: 'ss', tabularDigits: true })
    let finished = 0
    mountConfigTree(t, () => h(Provider, { config: local.value }, () =>
        h(Countdown, { ...props, onFinish: () => finished++ })), { motion: 'essential', countTo: { motion: 'full' } })
    const read = () => number.layout.value.glyphs.map(g => g.char).join('')
    const second = async () => { t.mock.timers.tick(1000); await nextTick() }
    assert.equal(read(), '05')
    await second()
    time.advance(48)
    assert.equal(time.frames.size, 1)
    local.value = { countDown: { motion: 'essential' } }
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(read(), '04')
    local.value = undefined
    await nextTick()
    await second()
    assert.equal(read(), '03')
    assert.equal(time.frames.size, 0)
    local.value = { motion: 'full' }
    await nextTick()
    await second()
    assert.equal(time.frames.size, 1)
    props.animated = false
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(read(), '02')
    await second()
    assert.equal(read(), '01')
    assert.equal(finished, 0)
    await second()
    assert.equal(read(), '00')
    assert.equal(finished, 1)
})

test('CountDown 毫秒显示限制刷新频率，最后不足一帧仍按截止时间结束', async t => {
    const { current, tick, log } = await setup(t, { time: 35, format: 's.SSS' })
    assert.equal(current().text, '0.035')
    tick(15)
    assert.deepEqual(log(), [])
    tick(1)
    assert.equal(current().text, '0.019')
    tick(16)
    tick(3)
    assert.equal(current().text, '0.000')
    assert.deepEqual(log(), [19, 3, 0, 'finish'])
})

test('CountDown 回到前台后立即卸载，取消排队中的到期通知', async t => {
    const { tick, hide, show, unmount, log } = await setup(t, { time: 1000 })
    hide()
    tick(2000)
    show()
    unmount()
    await nextTick()
    assert.deepEqual(log(), [])
})

test('CountDown 异步操作保留的旧 ref 在卸载后不能重启计时或触发完成', async t => {
    const { api, tick, unmount, log } = await setup(t, { deadline: epoch + 2000 })
    api.pause()
    unmount()
    const timer = t.mock.method(globalThis, 'setTimeout')
    api.start()
    tick(3000)
    api.pause()
    api.reset()
    api.start()
    assert.equal(timer.mock.callCount(), 0)
    assert.deepEqual(log(), [])
})

test('CountDown 页面被覆盖后才首次挂载，返回前不启动定时器，前台实例照常运行', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    const timer = t.mock.method(globalThis, 'setTimeout')
    const previous = globalThis.getCurrentPages
    t.after(() => {
        if (previous == null) delete globalThis.getCurrentPages
        else globalThis.getCurrentPages = previous
    })
    for (const flags of [new Set(['APP', 'APP-IOS']), new Set(['WEB'])]) {
        const background = {}, active = {}
        const stack = [background, active]
        globalThis.getCurrentPages = () => stack
        const shows = []
        const Countdown = await loadComponent(mioSource('components/mio-count-down/mio-count-down.uvue', flags), {
            onPageHide() {}, onPageShow(fn) { shows.push(fn); fn() }
        }, flags)
        function onPage(page) {
            const item = configNode(Countdown, { time: 500 })
            const host = { setup() {
                getCurrentInstance().appContext.config.globalProperties.$page = page
                return item.render
            } }
            mountConfigTree(t, () => h(host))
            return item.events
        }
        const count = timer.mock.callCount()
        const first = onPage(background)
        const second = onPage(active)
        assert.equal(timer.mock.callCount() - count, 1)
        t.mock.timers.tick(1000)
        assert.deepEqual(first, [])
        assert.deepEqual(second.map(([name]) => name), ['change', 'finish'])
        stack.pop()
        shows[0]()
        await nextTick()
        assert.deepEqual(first.map(([name]) => name), ['change', 'finish'])
    }
})

test('CountDown 同页换项共用显隐状态，隐藏期间新挂载的实例和旧回调都不调度', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    const hides = [], shows = []
    const lifecycle = { onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) } }
    const Countdown = await loadComponent(mioSource('components/mio-count-down/mio-count-down.uvue'), lifecycle)
    const Button = await loadComponent(mioSource('components/mio-button/mio-button.uvue'), lifecycle)
    const CountTo = await loadComponent(mioSource('components/mio-count-to/mio-count-to.uvue'), {
        ...lifecycle, createMotion: assert.fail
    })
    const first = configNode(Countdown, { time: 1000 })
    const next = configNode(Countdown, { time: 2000 })
    const button = configNode(Button, { countdown: { deadline: epoch + 3000 } })
    const number = configNode(CountTo, { value: 1, mode: 'roll' })
    const other = configNode(Countdown, { time: 1000 })
    const replace = ref(false)
    mountConfigTree(t, () => replace.value ? [next.render(), button.render(), number.render()] : first.render())
    mountConfigTree(t, other.render)
    hides[0]()
    replace.value = true
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [2, 2])
    number.props.value = 0
    await nextTick()
    t.mock.timers.tick(4000)
    assert.deepEqual(other.events.map(([name]) => name), ['change', 'finish'])
    assert.deepEqual([...first.events, ...next.events, ...button.events, ...number.events], [])
    shows[0]()
    await nextTick()
    assert.deepEqual(first.events, [])
    assert.deepEqual(next.events.map(([name]) => name), ['change', 'finish'])
    assert.deepEqual(button.events, [['countdown-finish']])
})

for (const restartOn of ['change', 'finish']) {
    test(`CountDown 在归零的 ${restartOn} 回调中重启，旧回调不干扰新一轮`, async t => {
        const { api, tick, current, events, log } = await setup(t, { time: 500 })
        // 挂载器通过 events.push 接收组件同步派发的事件，模拟父级在首轮回调中重启。
        const push = events.push.bind(events)
        events.push = event => {
            const length = push(event)
            if (event[0] === restartOn) {
                events.push = push
                api.start()
            }
            return length
        }
        tick(500)
        assert.equal(current().remaining, 500)
        assert.equal(current().running, true)
        tick(500)
        assert.equal(current().running, false)
        assert.deepEqual(log(), restartOn === 'change' ? [0, 0, 'finish'] : [0, 'finish', 0, 'finish'])
    })
}
