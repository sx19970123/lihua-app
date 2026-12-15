import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { mount } from './runtime.mjs'
import { tabularText } from './tabular-number.mjs'

// 固定系统时间，通过真实的按钮入口切换截止时间和禁用状态。
async function button(t, props = {}, platform = 'APP-IOS') {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
    let hide, show
    const vm = await mount(t, 'button', { text: '获取验证码', ...props }, {
        onPageHide(fn) { hide = fn },
        onPageShow(fn) { show = fn },
        useMioTheme: () => ({ isDark: false })
    }, {}, new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform]))
    const { state } = vm
    return {
        ...vm, hide, show,
        click: () => state.onClick('tap'),
        tick: ms => t.mock.timers.tick(ms),
        change: async patch => { Object.assign(vm.props, patch); await nextTick() }
    }
}

test('Button 普通点击不开始冷却，截止时间生效后阻止点击，到期只通知一次', async t => {
    const { click, change, tick, state, events } = await button(t)
    const original = state.foreground.value
    click()
    assert.deepEqual(events, [['click', 'tap']])
    assert.equal(state.cooling.value, false)
    await change({ countdown: { deadline: 70000, format: 's 秒后重发' } })
    assert.equal(state.labelText.value, '60 秒后重发')
    assert.equal(state.blocked.value, true)
    assert.notEqual(state.foreground.value, original)
    click()
    tick(1000)
    assert.equal(state.labelText.value, '59 秒后重发')
    await change({ countdown: { deadline: 70000, format: 'mm:ss' } })
    assert.equal(state.labelText.value, '00:59')
    tick(58999)
    assert.equal(state.labelText.value, '00:01')
    click()
    tick(1)
    assert.equal(state.blocked.value, false)
    assert.equal(state.foreground.value, original)
    assert.equal(state.labelText.value, '获取验证码')
    click()
    tick(60000)
    assert.deepEqual(events, [['click', 'tap'], ['countdown-finish'], ['click', 'tap']])
})

test('Button 冷却配置只切换百分秒等宽显示，不重启计时或提前放行', async t => {
    const countdown = { deadline: 10110, format: 's.SS 秒后重发' }
    const { state, tick, click, change, events } = await button(t, { countdown })
    assert.deepEqual(await tabularText('button', state), [])
    tick(32)
    await change({ countdown: { ...countdown, tabularDigits: true } })
    assert.equal(state.labelText.value, '0.08 秒后重发')
    assert.deepEqual(await tabularText('button', state), ['08'])
    click()
    assert.deepEqual(events, [])
    tick(78)
    assert.equal(state.labelText.value, '获取验证码')
    assert.deepEqual(events, [['countdown-finish']])
})

test('Button 冷却结束保留原有 disabled 和 loading，不改变接口返回前的加载反馈', async t => {
    const { change, click, tick, state, events } = await button(t, {
        countdown: { deadline: 12500 }, disabled: true, loading: true, size: 'small'
    }, 'WEB')
    assert.equal(state.showCountdown.value, false)
    tick(1000)
    await change({ loading: false })
    assert.equal(state.labelText.value, '2 秒')
    assert.equal(state.countStyle.value.color, state.foreground.value)
    assert.equal(state.countStyle.value.fontSize, '13px')
    tick(1500)
    assert.equal(state.blocked.value, true)
    click()
    await change({ disabled: false, loading: true, countdown: { deadline: 13000 } })
    tick(500)
    click()
    assert.deepEqual(events, [['countdown-finish'], ['countdown-finish']])
    await change({ loading: false })
    assert.equal(state.blocked.value, false)
})

test('Button 未设置、已过期或无效的截止时间不调度，取消和卸载不补发事件', async t => {
    const { change, tick, state, events, unmount } = await button(t, {}, 'MP-WEIXIN')
    const timer = t.mock.method(globalThis, 'setTimeout')
    for (const deadline of [NaN, Infinity, -1, 0, 5000, 10000, '15000', Number.MAX_VALUE]) {
        await change({ countdown: { deadline } })
        assert.equal(state.blocked.value, false)
    }
    assert.equal(timer.mock.callCount(), 0)
    await change({ countdown: { deadline: 12000 } })
    await change({ countdown: undefined })
    assert.equal(state.labelText.value, '获取验证码')
    tick(3000)
    await change({ countdown: { deadline: 15000 } })
    unmount()
    tick(5000)
    assert.deepEqual(events, [])
})

test('Button 同值配置不重启，隐藏期间替换截止时间，恢复只结算新一轮', async t => {
    const { change, tick, hide, show, state, events } = await button(t, { countdown: { deadline: 12500 } })
    tick(300)
    await change({ countdown: { deadline: 12500 } })
    tick(200)
    assert.equal(state.labelText.value, '2 秒')
    hide()
    await change({ countdown: { deadline: 15000 } })
    tick(3000)
    show()
    await nextTick()
    assert.equal(state.labelText.value, '2 秒')
    assert.deepEqual(events, [])
    hide()
    tick(2000)
    assert.deepEqual(events, [])
    show()
    show()
    await nextTick()
    assert.equal(state.blocked.value, false)
    assert.deepEqual(events, [['countdown-finish']])
})
