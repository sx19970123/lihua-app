import test from 'node:test'
import assert from 'node:assert/strict'
import { h, nextTick, reactive } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { mountConfigTree } from './config-fixture.mjs'
import { view } from './motion-view.mjs'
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

test('窄按钮只允许倒计时首尾提示语省略，保留分隔符和小数，独立倒计时不受影响', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
    const label = await view('../shared/mio/count-down/count-down-label')
    const hooks = { onPageHide() {}, onPageShow() {} }
    const components = { 'count-down-label': label }
    const Button = await view('mio-button/mio-button', hooks, components)
    const CountDown = await view('mio-count-down/mio-count-down', hooks, components)
    const hints = html => [...html.matchAll(/<text [^>]*mio-count-down-hint[^>]*>([^<]*)<\/text>/g)].map(m => m[1])
    const render = format => renderToString(h(Button, {
        countdown: { deadline: 19130, format, tabularDigits: false }
    }))
    const format = '剩余mm:ss.SS秒后重新发送'
    const html = await render(format)
    assert.deepEqual(hints(html), ['剩余', '秒后重新发送'])
    assert.match(html, /剩余00:09\.13秒后重新发送/)
    assert.deepEqual(hints(await render('ss.SS')), [])
    assert.deepEqual(hints(await renderToString(h(CountDown, { time: 9130, format }))), [])
})

test('Button 冷却默认使用等宽百分秒，关闭和恢复不重启计时或提前放行', async t => {
    const countdown = { deadline: 10110, format: 's.SS 秒后重发' }
    const { state, tick, click, change, events } = await button(t, { countdown })
    assert.deepEqual(await tabularText('button', state), ['11'])
    await change({ countdown: { ...countdown, tabularDigits: false } })
    assert.deepEqual(await tabularText('button', state), [])
    tick(32)
    await change({ countdown })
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

test('Button 页面先显示再替换或清空冷却，已过期的旧目标不通知', async t => {
    const { hide, show, tick, state, props, events } = await button(t, { countdown: { deadline: 11000 } })
    for (const countdown of [{ deadline: 13000 }, undefined]) {
        hide()
        tick(2000)
        show()
        props.countdown = countdown
        await nextTick()
        assert.deepEqual(events, [])
        assert.equal(state.blocked.value, !!countdown)
    }
    props.countdown = { deadline: 15000 }
    await nextTick()
    tick(1000)
    assert.deepEqual(events, [['countdown-finish']])
})

test('Button 加载遮住毫秒冷却时只等到期，结束加载立即校准，不影响阻止点击', async t => {
    const { change, tick, state, events, click } = await button(t)
    const timer = t.mock.method(globalThis, 'setTimeout')
    await change({ countdown: { deadline: 15000, format: 's.SSS' }, loading: true })
    assert.equal(timer.mock.calls[0].arguments[1], 5000)
    tick(2200)
    await change({ loading: false })
    assert.equal(state.labelText.value, '2.800')
    click()
    tick(16)
    assert.equal(state.labelText.value, '2.784')
    await change({ loading: true })
    assert.equal(timer.mock.calls.at(-1).arguments[1], 2784)
    tick(2784)
    click()
    assert.equal(state.blocked.value, true)
    assert.deepEqual(events, [['countdown-finish']])
})

test('Button 加载期间的超长冷却分段等待，避免定时器溢出后高频空转', async t => {
    const { change, tick, state, events } = await button(t, { loading: true })
    const timer = t.mock.method(globalThis, 'setTimeout')
    const limit = 2 ** 31 - 1
    await change({ countdown: { deadline: Date.now() + limit + 500 } })
    tick(limit)
    assert.equal(state.cooling.value, true)
    assert.deepEqual(timer.mock.calls.map(c => c.arguments[1]), [limit, 500])
    tick(500)
    assert.equal(state.cooling.value, false)
    assert.deepEqual(events, [['countdown-finish']])
})

test('Button 加载状态单独更新，不依赖整组件重渲染也能恢复冷却读数', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
    const Button = await loadComponent(mioSource('components/mio-button/mio-button.uvue'), {
        onPageHide() {}, onPageShow() {}
    })
    const props = reactive({ loading: true, countdown: { deadline: 30000 } })
    let state
    // Vapor 可以单独更新属性。渲染函数不读取 loading，避免 VDOM 的更新钩子代为校准。
    const host = { setup(_, context) {
        state = Button.setup(props, context)
        return () => h('view')
    } }
    mountConfigTree(t, () => h(host))
    t.mock.timers.tick(3200)
    props.loading = false
    await nextTick()
    assert.equal(state.labelText.value, '17 秒')
    t.mock.timers.tick(800)
    assert.equal(state.labelText.value, '16 秒')
})
