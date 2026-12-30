import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { readonly } from 'vue'
import { setImmediate as flush } from 'node:timers/promises'
import { mioSource, mount } from './runtime.mjs'
import { frameClock } from './motion-view.mjs'

const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const holdMs = 500
const rect = { left: 16, top: 144, width: 332, height: 96 }

// 用同一坐标系构造触点，保留 WebKit 可出现的负标识符。
function point(dx = 0, id = -1) {
    return { identifier: id, screenX: 50 + dx, screenY: 180 }
}

// 模拟触摸开始或移动。
function touch(dx = 0) {
    const finger = point(dx)
    return { touches: [finger], changedTouches: [finger] }
}

// 仅在 changedTouches 中保留离开的手指。
function lift(dx = 0) {
    return { touches: [], changedTouches: [point(dx)] }
}

// 使用真实控制器和组件，宿主只记录交接请求。
async function fixture(t, accept = true, targets) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const requests = [], cancelled = [], pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
    const popover = usePopover()
    let hide, show, reads = 0
    const detach = popover.attach({
        open(request) { requests.push(request); return accept },
        cancel(request) { cancelled.push(request); request.setHidden(false) },
        close() {}
    })
    const app = await mount(t, 'popover-trigger', { value: { id: 1 }, popover }, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    }, {}, targets)
    app.state.anchor.value = {
        async getBoundingClientRectAsync() { reads++; return rect }
    }
    return { ...app, popover, usePopover, requests, cancelled, pulses, hide, show, detach, reads: () => reads }
}

test('松手到框架补发点击之间换卡、换控制器或离页，不把点击交给新条目', async t => {
    const { state, props, events, hide, show, usePopover } = await fixture(t)
    for (const change of [() => { props.value = { id: 2 } }, () => { props.popover = usePopover() }, hide]) {
        state.onTouchStart(touch())
        state.onTouchEnd(lift())
        change()
        await flush()
        if (change === hide) show()
        state.onClick()
        assert.deepEqual(events, [])
    }
    state.onTouchStart(touch())
    state.onTouchEnd(lift())
    props.value.id = 3
    state.onClick()
    assert.deepEqual(events, [['click', props.value]])
})

test('禁用长按仍区分轻点、滚动、末点偏移和系统取消，全程不量测', async t => {
    const { state, props, events, reads, pulses } = await fixture(t)
    props.disabled = true
    await flush()
    for (const action of ['滚动', '末点偏移', '系统取消', '轻点']) {
        state.onTouchStart(touch())
        if (action === '滚动') state.onTouchMove(touch(6))
        if (action === '系统取消') state.onTouchCancel(lift())
        t.mock.timers.tick(holdMs)
        state.onTouchEnd(lift(action === '末点偏移' ? 6 : 5))
        state.onClick()
    }
    assert.deepEqual(events, [['click', props.value]])
    assert.equal(reads(), 0)
    assert.deepEqual(pulses, [])
})

test('Web 禁用长按仍取消鼠标拖动，普通左键可点击且失焦即清理全局监听', async t => {
    const old = globalThis.window
    const listeners = new Map()
    globalThis.window = {
        addEventListener(name, fn) { listeners.set(name, fn) },
        removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) }
    }
    t.after(() => {
        if (old === undefined) delete globalThis.window
        else globalThis.window = old
    })
    const { state, props, events, reads } = await fixture(t, true, new Set(['WEB']))
    props.disabled = true
    await flush()
    for (const action of ['mousemove', 'blur', 'mouseup']) {
        state.onMouseDown({ ...point(), button: 0 })
        listeners.get(action)?.({ ...point(action === 'mousemove' ? 10 : 0), button: 0 })
        state.onClick()
        assert.equal(listeners.size, 0)
    }
    assert.deepEqual(events, [['click', props.value]])
    assert.equal(reads(), 0)
})

test('Web 第二指落到另一种菜单或空白处，按住的卡片取消预览，松手和卸载清掉监听', async t => {
    const old = globalThis.window
    const view = new EventTarget()
    globalThis.window = view
    t.after(() => {
        if (old === undefined) delete globalThis.window
        else globalThis.window = old
    })
    const { state, requests, events, pulses, reads, hide, show, unmount } = await fixture(t, true, new Set(['WEB']))
    const listeners = () => getEventListeners(view, 'touchstart').length
    const second = point(180, 2)
    const outside = () => view.dispatchEvent(Object.assign(new Event('touchstart'), {
        touches: [point(), second], changedTouches: [second]
    }))
    assert.equal(listeners(), 0)
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs - 1)
    outside()
    t.mock.timers.tick(2)
    await flush()
    state.onTouchEnd(lift())
    state.onClick()
    assert.deepEqual([reads(), requests.length, pulses.length, events.length], [0, 0, 0, 0])
    assert.equal(listeners(), 0)

    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    await flush()
    assert.equal(requests.length, 1)
    assert.equal(listeners(), 1)
    outside()
    assert.equal(listeners(), 0)
    requests[0].setHidden(false)
    for (const finish of [() => state.onTouchEnd(lift()), () => state.onTouchCancel(lift()), hide, unmount]) {
        state.onTouchStart(touch())
        assert.equal(listeners(), 1)
        finish()
        assert.equal(listeners(), 0)
        if (finish === hide) show()
    }
})

test('宿主检查预览时抛错后放弃长按，不影响下一次轻点和重试', async t => {
    const { state, popover, detach, reads, pulses, events, requests } = await fixture(t)
    detach()
    let fail = true
    const warning = t.mock.method(console, 'warn', () => {})
    popover.attach({
        canPreview() {
            if (fail) throw new Error('unavailable')
            return true
        },
        open(request) { requests.push(request); return true },
        close() {}, cancel() {}
    })
    state.onTouchStart(touch())
    t.mock.timers.tick(100)
    t.mock.timers.tick(600)
    state.onTouchEnd(lift())
    state.onClick()
    await flush()
    assert.equal(warning.mock.callCount(), 1)
    assert.equal(reads(), 0)
    assert.deepEqual(events, [])
    fail = false
    state.onTouchStart(touch())
    state.onTouchEnd(lift())
    state.onClick()
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    await flush()
    assert.deepEqual(events, [['click', requests[0].value]])
    assert.deepEqual(pulses, ['light'])
})

test('Android 原卡预读跨过确认时刻，沿用在途读数和首指滑选，只打开及轻震一次', async t => {
    const { state, popover, detach, requests, pulses } = await fixture(t, true, new Set(['APP', 'APP-ANDROID']))
    const pending = Promise.withResolvers()
    const read = t.mock.fn(() => pending.promise)
    const prepare = t.mock.fn(() => true)
    state.anchor.value.getBoundingClientRectAsync = read
    detach()
    popover.attach({ prepare, open(request) { requests.push(request); return true }, close() {}, cancel() {} })
    state.onTouchStart(touch())
    t.mock.timers.tick(100)
    t.mock.timers.tick(holdMs - 100 - 140)
    assert.equal(read.mock.callCount(), 1)
    t.mock.timers.tick(140)
    const finger = { ...point(30), clientX: 80, clientY: 180 }
    state.onTouchMove({ touches: [finger], changedTouches: [finger] })
    pending.resolve(rect)
    await flush()
    assert.equal(read.mock.callCount(), 1)
    assert.equal(prepare.mock.callCount(), 0)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].slide.moved(), true)
    assert.deepEqual(pulses, ['light'])
})

test('Android 预排版提前释放，正式打开重新绑定首指，旧副本不能干扰新手势', async t => {
    const { state, popover, detach, requests, pulses } = await fixture(t, true, new Set(['APP', 'APP-ANDROID']))
    let previous
    detach()
    popover.attach({
        prepare(request) { previous = request; return true },
        open(request) { requests.push(request); request.setHidden(true); return true },
        close() {}, cancel() {}
    })
    state.onTouchStart(touch())
    t.mock.timers.tick(100)
    t.mock.timers.tick(holdMs - 100 - 140)
    await flush()
    // 模拟预排版期间面板量测失败，菜单随插槽卸载。
    previous.slide.cancelActive()
    previous.setHidden(false)
    t.mock.timers.tick(140)
    await flush()
    assert.equal(requests.length, 1)
    previous.setHidden(false)
    assert.equal(state.hidden.value, true)
    const finger = { ...point(22), clientX: 72, clientY: 180 }
    state.onTouchMove({ touches: [finger], changedTouches: [finger] })
    assert.equal(requests[0].slide.moved(), true)
    assert.equal(previous.slide.moved(), false)
    assert.deepEqual(pulses, ['light'])
})

test('触发器离页和卸载后不再接受迟到的触点，前台新按压正常', async t => {
    const { state, reads, events, hide, show, unmount } = await fixture(t)
    for (const leave of [hide, unmount]) {
        leave()
        state.onTouchStart(touch())
        t.mock.timers.tick(holdMs)
        await flush()
        state.onTouchEnd(lift())
        state.onClick()
        assert.equal(reads(), 0)
        if (leave === hide) {
            show()
            state.onTouchStart(touch())
            state.onTouchEnd(lift())
            state.onClick()
        }
    }
    assert.equal(events.length, 1)
})

// 从触发器绑定样式读取 Motion 实际写入的比例。
function scaleOf(state) {
    return Number(state.contentStyle.value.transform.match(/^scale\((.*)\)$/)[1])
}

test('原卡延迟浮起，提前松手平滑复位，轻点和禁用长按均不量测', async t => {
    const { state, props, reads, events, requests } = await fixture(t)
    t.mock.timers.tick(1000)
    state.onTouchStart(touch())
    t.mock.timers.tick(99)
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    t.mock.timers.tick(1)
    assert.equal(scaleOf(state), 1)
    assert.equal(state.lifting.value, true)
    t.mock.timers.tick(200)
    const partial = scaleOf(state)
    assert.ok(partial > 1 && partial < 1.07)
    state.onTouchEnd(lift())
    state.onClick()
    assert.equal(scaleOf(state), partial)
    t.mock.timers.tick(75)
    assert.ok(scaleOf(state) > 1 && scaleOf(state) < partial)
    t.mock.timers.tick(75)
    assert.equal(scaleOf(state), 1)
    assert.equal(state.lifting.value, false)
    props.disabled = true
    await flush()
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    state.onTouchEnd(lift())
    state.onClick()
    assert.equal(reads(), 0)
    assert.deepEqual(requests, [])
    assert.deepEqual(events, [['click', props.value], ['click', props.value]])
})

test('回落过程中换卡或换控制器，新内容不继承旧缩放和旧点击', async t => {
    const { state, props, events, usePopover } = await fixture(t)
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    for (const change of [() => { props.value = { id: 2 } }, () => { props.popover = usePopover() }]) {
        state.onTouchStart(touch())
        t.mock.timers.tick(100)
        time.advance(238)
        state.onTouchEnd(lift())
        assert.ok(scaleOf(state) > 1)
        change()
        await flush()
        state.onClick()
        assert.equal(scaleOf(state), 1)
        assert.equal(time.frames.size, 0)
        assert.deepEqual(events, [])
    }
})

test('回落途中重按沿用当前缩放，交接时按最后绘制的比例接手，隐藏和卸载释放轨道', async t => {
    const { state, requests, hide, show, unmount } = await fixture(t)
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    state.onTouchStart(touch())
    assert.equal(time.frames.size, 0)
    t.mock.timers.tick(100)
    time.advance(260)
    const up = scaleOf(state)
    state.onTouchEnd(lift())
    time.advance(32)
    const down = scaleOf(state)
    assert.ok(1 < down && down < up)
    state.onTouchStart(touch())
    assert.equal(scaleOf(state), down)
    time.advance(100)
    const reversed = scaleOf(state)
    assert.ok(1 < reversed && reversed < down)
    t.mock.timers.tick(100)
    assert.equal(scaleOf(state), reversed)
    assert.equal(time.frames.size, 1)
    time.advance(80)
    const handoff = scaleOf(state)
    assert.ok(reversed < handoff && handoff < 1.07)
    t.mock.timers.tick(600)
    await flush()
    assert.equal(requests[0].scale, handoff)
    requests[0].setHidden(true)
    assert.equal(time.frames.size, 0)
    assert.equal(requests[0].scale, handoff)
    requests[0].setHidden(false)
    assert.equal(scaleOf(state), 1)
    for (const stop of [hide, unmount]) {
        state.onTouchStart(touch())
        t.mock.timers.tick(100)
        time.advance(45)
        assert.equal(time.frames.size, 1)
        stop()
        assert.equal(time.frames.size, 0)
        assert.equal(scaleOf(state), 1)
        if (stop === hide) show()
    }
})

test('Web 只阻止长按松手后落在预览上的合成点击，提前松手仍可轻点', async t => {
    const { state, requests, events } = await fixture(t, true, new Set(['WEB']))
    let prevented = 0
    const up = { ...lift(), preventDefault() { prevented++ } }
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs - 1)
    state.onTouchEnd(up)
    state.onClick()
    assert.equal(prevented, 0)
    assert.equal(events.length, 1)

    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    await flush()
    requests[0].setHidden(true)
    state.onTouchEnd(up)
    assert.equal(prevented, 1)
    assert.equal(state.hidden.value, true)
})

test('Web 从外部类读取原卡裁剪，浮起和回落共用一次读数，内联样式优先', async t => {
    const { state, props, reads } = await fixture(t, true, new Set(['WEB']))
    const original = globalThis.getComputedStyle
    const css = { 'border-radius': '24px', overflow: 'hidden' }
    const lookup = t.mock.fn(() => ({ getPropertyValue: key => css[key] }))
    globalThis.getComputedStyle = lookup
    t.after(() => {
        if (original === undefined) delete globalThis.getComputedStyle
        else globalThis.getComputedStyle = original
    })
    props.rootClass = 'clip'
    await flush()
    state.onTouchStart(touch())
    t.mock.timers.tick(99)
    assert.equal(lookup.mock.callCount(), 0)
    t.mock.timers.tick(1)
    assert.equal(state.rootStyle.value.overflow, 'visible')
    // 外壳解除裁剪后，内层仍沿用浮起前的圆角和裁剪。
    css.overflow = 'visible'
    for (const ms of [48, 120, 180]) {
        t.mock.timers.tick(ms)
        assert.equal(state.contentStyle.value.borderRadius, '24px')
        assert.equal(state.contentStyle.value.overflow, 'hidden')
    }
    state.onTouchEnd(lift())
    t.mock.timers.tick(64)
    assert.equal(state.contentStyle.value.overflow, 'hidden')
    t.mock.timers.tick(100)
    assert.equal(state.rootStyle.value.overflow, undefined)
    assert.equal(state.contentStyle.value.borderRadius, undefined)
    props.rootStyle = { borderRadius: '12px', overflow: 'hidden' }
    await flush()
    state.onTouchStart(touch())
    t.mock.timers.tick(160)
    assert.equal(state.contentStyle.value.borderRadius, '12px')
    assert.equal(lookup.mock.callCount(), 1)
    assert.equal(reads(), 0)
})

test('长按量测原始外壳，松手保留放大比例，隐藏时保留占位，副本退回后恢复原尺寸', async t => {
    const { state, props, reads, events, requests, pulses, cancelled } = await fixture(t)
    props.rootStyle = ['border-radius: 10px', { opacity: 0.8 }]
    await flush()
    state.onTouchStart(touch())
    state.onTouchMove(touch(5))
    t.mock.timers.tick(100)
    t.mock.timers.tick(holdMs - 101)
    const lastScale = scaleOf(state)
    assert.ok(Math.abs(lastScale - 1.07) < 0.00001)
    assert.equal(reads(), 0)
    t.mock.timers.tick(1)
    state.onTouchEnd(lift(5))
    state.onClick()
    await flush()
    assert.equal(reads(), 1)
    assert.equal(requests.length, 1)
    const request = requests[0]
    assert.equal(request.value, props.value)
    assert.deepEqual(request.rect, rect)
    assert.equal(request.scale, lastScale)
    assert.equal(scaleOf(state), lastScale)
    assert.equal(state.hidden.value, false)
    request.setHidden(true)
    state.onTouchCancel(lift())
    state.onClick()
    assert.equal(state.rootStyle.value.opacity, 0)
    assert.equal(state.rootStyle.value['border-radius'], '10px')
    const next = { ...rect, top: 99 }
    state.anchor.value.getBoundingClientRectAsync = async () => next
    assert.deepEqual(await request.readRect(), next)
    request.setHidden(false)
    state.onClick()
    assert.equal(state.rootStyle.value.opacity, 0.8)
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    assert.equal(state.lifting.value, false)
    assert.deepEqual(pulses, ['light'])
    assert.deepEqual(events, [])
    assert.deepEqual(cancelled, [])
    assert.equal(await request.readRect(), null)
    state.onTouchStart(touch())
    state.onTouchEnd(lift())
    state.onClick()
    assert.equal(events.length, 1)
})

test('滚动、多指和系统取消中断长按，忽略非主触点松手', async t => {
    const { state, reads, requests, events, pulses } = await fixture(t)
    for (const interrupt of [
        () => state.onTouchMove(touch(6)),
        () => state.onTouchStart({ touches: [point(), point(0, 2)], changedTouches: [point(0, 2)] }),
        () => state.onTouchCancel({ touches: [], changedTouches: [] })
    ]) {
        state.onTouchStart(touch())
        t.mock.timers.tick(200)
        interrupt()
        state.onTouchEnd(lift())
        state.onClick()
        t.mock.timers.tick(holdMs)
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
    }
    assert.equal(reads(), 0)
    assert.deepEqual(events, [])
    state.onTouchStart(touch())
    state.onTouchEnd({ touches: [point()], changedTouches: [point(0, 2)] })
    t.mock.timers.tick(holdMs)
    await flush()
    assert.equal(requests.length, 1)
    assert.deepEqual(pulses, ['light'])
})

test('量测超时、拒绝、迟到及未绑定宿主均恢复卡片，不触发误点或触感', async t => {
    const { state, events, requests, pulses, detach } = await fixture(t, false)
    const measure = state.anchor.value.getBoundingClientRectAsync
    const late = Promise.withResolvers()
    for (const read of [async () => null, async () => { throw Error('unmounted') }, () => late.promise, measure]) {
        state.anchor.value.getBoundingClientRectAsync = read
        state.onTouchStart(touch())
        t.mock.timers.tick(100)
        t.mock.timers.tick(holdMs - 100)
        await flush()
        t.mock.timers.tick(600)
        t.mock.timers.tick(150)
        state.onTouchEnd(lift())
        state.onClick()
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
    }
    late.resolve(rect)
    await flush()
    detach()
    state.onTouchStart(touch())
    t.mock.timers.tick(100)
    t.mock.timers.tick(holdMs - 100)
    await flush()
    t.mock.timers.tick(150)
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    assert.equal(requests.length, 1)
    assert.deepEqual(pulses, [])
    assert.deepEqual(events, [])
})

test('卡片复用、禁用、换控制器或页面退出只撤回当前请求，旧回调不再影响新卡片', async t => {
    const { state, props, hide, show, unmount, requests, cancelled, usePopover } = await fixture(t)
    const original = props.popover
    for (const change of [
        () => { props.value = { id: 2 } },
        () => { props.disabled = true },
        () => { props.popover = usePopover() },
        hide,
        unmount
    ]) {
        props.disabled = false
        props.popover = original
        await flush()
        state.onTouchStart(touch())
        t.mock.timers.tick(holdMs)
        await flush()
        const request = requests.at(-1)
        request.setHidden(true)
        if (requests.length > 1) requests.at(-2).setHidden(false)
        assert.equal(state.hidden.value, true)
        change()
        await flush()
        assert.equal(state.hidden.value, false)
        assert.equal(cancelled.at(-1), request)
        request.setHidden(true)
        assert.equal(state.hidden.value, false)
        assert.equal(await request.readRect(), null)
        if (change === hide) show()
    }
    assert.equal(requests.length, 5)
    assert.equal(cancelled.length, 5)
})

test('量测中的卡片替换不会误开，新请求未隐藏就被收起也立即复位', async t => {
    const { state, props, requests, pulses, cancelled } = await fixture(t)
    const late = Promise.withResolvers()
    state.anchor.value.getBoundingClientRectAsync = () => late.promise
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    props.value = { id: 2 }
    await flush()
    state.anchor.value.getBoundingClientRectAsync = async () => rect
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    late.resolve(rect)
    await flush()
    assert.deepEqual(requests.map(request => request.value.id), [2])
    requests[0].setHidden(false)
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    assert.deepEqual(cancelled, [])
    assert.deepEqual(pulses, ['light'])
})

test('快速滚动不改卡片样式，长按成功后首指继续移动不带动页面', async t => {
    const { state, requests } = await fixture(t)
    const initial = state.contentStyle.value
    let prevented = 0
    const move = { ...touch(10), preventDefault() { prevented++ } }
    state.onTouchStart(touch())
    t.mock.timers.tick(30)
    state.onTouchMove(move)
    assert.equal(prevented, 0)
    assert.equal(state.contentStyle.value, initial)
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    await flush()
    state.onTouchMove(move)
    assert.equal(prevented, 1)
    assert.equal(requests.length, 1)
    state.onTouchEnd(lift(10))
    requests[0].setHidden(true)
    assert.equal(state.hidden.value, true)
})

test('原卡量测尚未返回时第二根手指介入，取消整次长按', async t => {
    const { state, pulses, requests } = await fixture(t)
    const pending = Promise.withResolvers()
    state.anchor.value.getBoundingClientRectAsync = () => pending.promise
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    state.onTouchStart({ touches: [point(), point(0, 2)], changedTouches: [point(0, 2)] })
    pending.resolve(rect)
    await flush()
    assert.deepEqual(pulses, [])
    assert.deepEqual(requests, [])
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
})

for (const measuring of [false, true]) {
    test('第二指落在同一控制器的另一张卡片，取消' + (measuring ? '量测' : '计时') + '且不误点', async t => {
        const first = await fixture(t)
        const second = await mount(t, 'popover-trigger', {
            popover: readonly(first.popover), value: { id: 2 }, disabled: measuring
        }, { onPageHide() {}, onPageShow() {} })
        assert.notEqual(first.props.popover, second.props.popover)
        const late = Promise.withResolvers()
        if (measuring) first.state.anchor.value.getBoundingClientRectAsync = () => late.promise
        first.state.onTouchStart(touch())
        t.mock.timers.tick(measuring ? holdMs : holdMs - 1)
        const other = point(180, 2)
        second.state.onTouchStart({ touches: [point(), other], changedTouches: [other] })
        late.resolve(rect)
        t.mock.timers.tick(150)
        await flush()
        assert.equal(first.state.contentStyle.value.transform, 'scale(1)')
        assert.deepEqual(first.requests, [])
        assert.deepEqual(first.pulses, [])
        first.state.onTouchEnd({ touches: [other], changedTouches: [point()] })
        second.state.onTouchEnd({ touches: [], changedTouches: [other] })
        first.state.onClick()
        second.state.onClick()
        assert.deepEqual(first.events, [])
        assert.deepEqual(second.events, [])
        first.state.onTouchStart(touch())
        first.state.onTouchEnd(lift())
        first.state.onClick()
        assert.equal(first.events.length, 1)
    })
}

test('未满长按时首指抬起仍留有其他触点，忽略补发的点击', async t => {
    const { state, events, requests } = await fixture(t)
    state.onTouchStart(touch())
    t.mock.timers.tick(100)
    state.onTouchEnd({ touches: [point(40, 2)], changedTouches: [point()] })
    state.onClick()
    t.mock.timers.tick(holdMs)
    await flush()
    assert.deepEqual(events, [])
    assert.deepEqual(requests, [])
})

test('控制器关闭或宿主重绑会取消在途按压，迟到的量测不能在新宿主上打开', async t => {
    const { popover, state, requests, pulses, detach, reads } = await fixture(t)
    state.onTouchStart(touch())
    t.mock.timers.tick(150)
    popover.close()
    t.mock.timers.tick(holdMs)
    await flush()
    assert.equal(reads(), 0)
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    const read = state.anchor.value.getBoundingClientRectAsync
    for (const action of ['close', 'detach']) {
        const late = Promise.withResolvers()
        state.anchor.value.getBoundingClientRectAsync = () => late.promise
        state.onTouchStart(touch())
        t.mock.timers.tick(holdMs)
        state.onTouchEnd(lift())
        if (action === 'close') popover.close()
        else {
            detach()
            popover.attach({
                open(request) { requests.push(request); return true },
                close() {}, cancel() {}
            })
        }
        late.resolve(rect)
        await flush()
        assert.deepEqual(requests, [])
        assert.deepEqual(pulses, [])
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
    }
    state.anchor.value.getBoundingClientRectAsync = read
    state.onTouchStart(touch())
    detach()
    t.mock.timers.tick(holdMs)
    await flush()
    assert.equal(requests.length, 1)
})

test('按压按控制器隔离，新卡片替代旧量测时旧回调不会影响新长按', async t => {
    const { popover, state, requests, pulses, usePopover } = await fixture(t)
    const late = Promise.withResolvers()
    state.anchor.value.getBoundingClientRectAsync = () => late.promise
    const other = usePopover()
    const second = await mount(t, 'popover-trigger', { popover, value: { id: 2 } }, { onPageHide() {}, onPageShow() {} })
    second.state.anchor.value = { getBoundingClientRectAsync: async () => rect }
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    state.onTouchEnd(lift())
    second.state.onTouchStart(touch())
    late.resolve(rect)
    await flush()
    assert.deepEqual(requests, [])
    other.close()
    t.mock.timers.tick(holdMs)
    await flush()
    assert.deepEqual(requests.map(request => request.value.id), [2])
    assert.deepEqual(pulses, ['light'])
})

test('交接后第二指落在另一张卡片只取消滑选，原卡仍由当前预览恢复', async t => {
    const { state, popover, requests, cancelled, pulses } = await fixture(t)
    const next = await mount(t, 'popover-trigger', { popover, value: { id: 2 } }, { onPageHide() {}, onPageShow() {} })
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    await flush()
    const request = requests[0]
    request.setHidden(true)
    const other = point(130, 2)
    next.state.onTouchStart({ touches: [point(), other], changedTouches: [other] })
    next.state.onTouchEnd({ touches: [point()], changedTouches: [other] })
    const end = { ...point(40), clientX: 90, clientY: 180 }
    state.onTouchEnd({ touches: [], changedTouches: [end] })
    assert.equal(request.slide.moved(), false)
    assert.equal(state.hidden.value, true)
    assert.deepEqual(cancelled, [])
    assert.deepEqual(pulses, ['light'])
    request.setHidden(false)
    assert.equal(state.hidden.value, false)
})

test('短时长不会被浮起延迟拖慢，提前转滚动取消，异常时长恢复默认值', async t => {
    const { state, props, requests, pulses, reads, events } = await fixture(t)
    props.holdDuration = 80
    await flush()
    state.onTouchStart(touch())
    t.mock.timers.tick(79)
    state.onTouchMove(touch(8))
    state.onTouchEnd(lift(8))
    state.onClick()
    t.mock.timers.tick(1)
    assert.equal(reads(), 0)
    assert.deepEqual(events, [])
    for (const duration of [80, 0, -1, Infinity, NaN, 2 ** 31]) {
        props.holdDuration = duration
        await flush()
        const before = requests.length
        state.onTouchStart(touch())
        t.mock.timers.tick((duration === 80 ? 80 : holdMs) - 1)
        await flush()
        assert.equal(reads(), before)
        t.mock.timers.tick(1)
        await flush()
        assert.equal(requests.length, before + 1)
        assert.equal(pulses.length, requests.length)
        requests[before].setHidden(false)
    }
})
