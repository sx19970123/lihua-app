import assert from 'node:assert/strict'
import test from 'node:test'
import { readonly } from 'vue'
import { setImmediate as flush } from 'node:timers/promises'
import { mioSource, mount } from './runtime.mjs'

const holdMs = 700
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
    const requests = [], cancelled = [], pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', targets))
    const popover = usePopover()
    let hide, reads = 0
    const detach = popover.attach({
        open(request) { requests.push(request); return accept },
        cancel(request) { cancelled.push(request); request.setHidden(false) },
        close() {}
    })
    const app = await mount(t, 'popover-trigger', { value: { id: 1 }, popover }, {
        onPageHide(fn) { hide = fn }
    }, {}, targets)
    app.state.anchor.value = {
        async getBoundingClientRectAsync() { reads++; return rect }
    }
    return { ...app, popover, usePopover, requests, cancelled, pulses, hide, detach, reads: () => reads }
}

test('原卡延迟浮起，提前松手平滑复位，轻点和禁用长按均不量测', async t => {
    const { state, props, reads, events, requests } = await fixture(t)
    t.mock.timers.tick(1000)
    state.onTouchStart(touch())
    t.mock.timers.tick(99)
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    t.mock.timers.tick(1)
    assert.equal(state.contentStyle.value.transform, 'scale(1.07)')
    assert.equal(state.contentStyle.value.transitionDuration, '520ms')
    t.mock.timers.tick(200)
    state.onTouchEnd(lift())
    state.onClick()
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    assert.equal(state.contentStyle.value.transitionDuration, '150ms')
    t.mock.timers.tick(150)
    assert.equal(state.contentStyle.value.transitionDuration, '0ms')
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

test('长按量测原始外壳，松手保留放大比例，隐藏时保留占位，副本退回后恢复原尺寸', async t => {
    const { state, props, reads, events, requests, pulses, cancelled } = await fixture(t)
    props.rootStyle = ['border-radius: 10px', { opacity: 0.8 }]
    await flush()
    state.onTouchStart(touch())
    state.onTouchMove(touch(5))
    t.mock.timers.tick(holdMs - 1)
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
    assert.equal(request.scale, 1.07)
    assert.equal(state.contentStyle.value.transform, 'scale(1.07)')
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
    assert.equal(state.contentStyle.value.transitionDuration, '0ms')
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
        t.mock.timers.tick(holdMs)
        await flush()
        t.mock.timers.tick(650)
        state.onTouchEnd(lift())
        state.onClick()
        assert.equal(state.contentStyle.value.transform, 'scale(1)')
    }
    late.resolve(rect)
    await flush()
    detach()
    state.onTouchStart(touch())
    t.mock.timers.tick(holdMs)
    await flush()
    assert.equal(state.contentStyle.value.transform, 'scale(1)')
    assert.equal(requests.length, 1)
    assert.deepEqual(pulses, [])
    assert.deepEqual(events, [])
})

test('卡片复用、禁用、换控制器或页面退出只撤回当前请求，旧回调不再影响新卡片', async t => {
    const { state, props, hide, unmount, requests, cancelled, usePopover } = await fixture(t)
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
        }, { onPageHide() {} })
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
    const second = await mount(t, 'popover-trigger', { popover, value: { id: 2 } }, { onPageHide() {} })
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
    const next = await mount(t, 'popover-trigger', { popover, value: { id: 2 } }, { onPageHide() {} })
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
