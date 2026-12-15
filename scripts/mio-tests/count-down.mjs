import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mount } from './runtime.mjs'
import { tabularText } from './tabular-number.mjs'

const epoch = 100_000

// 通过 Vue 实际暴露的组件 ref 操作计时，记录每次 change 的剩余毫秒和 finish 顺序。
async function setup(t, input) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: epoch })
    let api, hide, show
    const vm = await mount(t, 'count-down', { ...input, ref: value => { api = value } }, {
        onPageHide(fn) { hide = fn },
        onPageShow(fn) { show = fn },
    })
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
