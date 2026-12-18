import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { ref } from 'vue'
import { mioSource, mount, preprocess } from './runtime.mjs'

const weixin = new Set(['MP-WEIXIN'])
const module = { exports: {} }
Function('module', readFileSync(mioSource('shared/mio/drag-guard.wxs'), 'utf8'))(module)
const guard = module.exports

// 维持屏幕与视口坐标的偏移，防止滑块命中误用屏幕位置。
function point(x, y, id = 0) {
    return { identifier: id, clientX: x, clientY: y, screenX: x + 20, screenY: y + 80 }
}

// 内层执行实际手势逻辑，外层执行同一次事件的 WXS。模拟微信空的 preventDefault。
async function fixture(t, name, values, page = {}) {
    const { state, props, events } = await mount(t, name, values, {
        getCurrentPages: () => [page], useFormFactor: () => ({ events: ref(0) })
    }, {}, weixin)
    const segmented = name === 'segmented'
    const storage = {}
    const thumb = { top: 100, left: 30, height: 32, width: 80 }
    const owner = {
        getState: () => storage,
        selectComponent: selector => selector === '.mio-segmented-plain-thumb' ? { getBoundingClientRect: () => thumb } : null
    }
    if (segmented) {
        state.groupEl.value = { getBoundingClientRectAsync: async () =>
            ({ top: 100, left: 30, height: props.vertical ? 96 : 32, width: props.vertical ? 80 : 240 }) }
        await flush()
    }
    const handlers = {
        start: state.onTouchStart, move: state.onFeedbackTouchMove ?? state.onTouchMove,
        end: state.onFeedbackTouchEnd ?? state.onTouchEnd, cancel: state.onFeedbackTouchCancel ?? state.onTouchCancel
    }
    // 返回本次移动是否被视图层拦截。
    function send(kind, finger, others = []) {
        const done = kind === 'end' || kind === 'cancel'
        const dataset = { axis: state.guardAxis.value, slop: state.DRAG_SLOP }
        if (segmented) Object.assign(dataset, { thumb: '.mio-segmented-plain-thumb', margin: state.THUMB_HIT_MARGIN })
        const event = {
            currentTarget: { dataset }, changedTouches: finger ? [finger] : [],
            touches: done ? others : [...others, finger], preventDefault() {}
        }
        handlers[kind](event)
        return guard[done ? 'finish' : kind](event, owner) === false
    }
    return { state, props, events, send, storage, thumb }
}

const actions = [{ event: 'delete', text: '删除', confirm: true }]

test('侧滑越过阈值才拦截，转向仍然锁住，松手展开后可立即竖滑', async t => {
    const { send, state, events, storage } = await fixture(t, 'swipe-action', { actions })
    assert.equal(send('start', point(90, 40)), false)
    assert.equal(send('move', point(85, 45)), false)
    assert.equal(send('move', point(60, 42)), true)
    assert.equal(state.ctx.currentX, -30)
    assert.equal(send('move', point(55, 140)), true)
    send('end', point(55, 140))
    assert.equal(storage.mioDrag, null)
    assert.deepEqual(events, [['open', 'right']])
    send('start', point(75, 40))
    assert.equal(send('move', point(70, 50)), false)
    assert.equal(send('move', point(15, 50)), false)
    send('end', point(15, 50))
    assert.deepEqual(events, [['open', 'right']])
})

test('斜向等距让给页面，第二指不能抢走首指或提前解锁，系统取消后放行', async t => {
    const { send, storage } = await fixture(t, 'swipe-action', { actions })
    send('start', point(100, 50))
    assert.equal(send('move', point(90, 60)), false)
    const other = point(130, 60, 2)
    send('start', other, [point(90, 60)])
    assert.equal(send('move', point(50, 60, 2), [point(90, 60)]), false)
    send('cancel', null)
    const first = point(60, 51, -1)
    send('start', point(100, 50, -1))
    assert.equal(send('move', first), true)
    send('start', other, [first])
    send('end', other, [first])
    assert.equal(send('move', point(59, 180, -1)), true)
    send('cancel', null)
    assert.equal(storage.mioDrag, null)
})

test('另一行或分段器上的第二根手指不会抢走当前侧滑', async t => {
    const page = {}
    const a = await fixture(t, 'swipe-action', { actions }, page)
    const b = await fixture(t, 'swipe-action', { actions }, page)
    const segment = await fixture(t, 'segmented', { options: ['a', 'b', 'c'], vertical: true }, page)
    a.send('start', point(90, 10))
    const first = point(45, 12)
    assert.equal(a.send('move', first), true)
    for (const other of [b, segment]) {
        other.send('start', point(55, 116, 2), [first])
        assert.equal(other.state.ctx.dragTouchId, null)
        assert.equal(other.send('move', point(10, 150, 2), [first]), false)
        other.send('end', point(10, 150, 2), [first])
        assert.equal(a.state.ctx.dragCancelled, false)
    }
    a.send('cancel', null)
})

test('同页已展开行忙碌时其他行不吞滚动，其他页面和解锁后的侧滑不受影响', async t => {
    const page = {}
    const a = await fixture(t, 'swipe-action', { actions }, page)
    const b = await fixture(t, 'swipe-action', { actions }, page)
    const other = await fixture(t, 'swipe-action', { actions })
    // 先读一遍，确保开关随已展开行变化，不依赖下一次触摸才刷新。
    assert.equal(b.state.guardAxis.value, 'x')
    a.state.ctx.gear.openBy('right')
    a.props.loading = true
    await flush()
    b.send('start', point(110, 60))
    assert.equal(b.state.ctx.dragTouchId, null)
    assert.equal(b.send('move', point(85, 60)), false)
    assert.equal(b.send('move', point(80, 130)), false)
    b.send('end', point(80, 130))
    assert.equal(other.state.guardAxis.value, 'x')
    a.props.loading = false
    await flush()
    b.send('start', point(110, 60))
    assert.equal(b.send('move', point(85, 60)), true)
    assert.equal(b.state.ctx.currentX, -25)
    b.send('cancel', null)
})

test('无动作、禁用、加载、移除及二次确认均不拦截，拖动中禁用也释放', async t => {
    const { send, props, state } = await fixture(t, 'swipe-action', { actions: [] })
    assert.equal(state.guardAxis.value, '')
    props.actions = actions
    await flush()
    for (const prop of ['disabled', 'loading']) {
        send('start', point(80, 40))
        assert.equal(send('move', point(50, 40)), true)
        props[prop] = true
        await flush()
        assert.equal(send('move', point(30, 40)), false)
        send('cancel', null)
        props[prop] = false
        await flush()
    }
    state.ctx.confirming.value = true
    send('start', point(80, 40))
    assert.equal(send('move', point(50, 40)), false)
    send('end', point(50, 40))
    state.removing.value = true
    assert.equal(state.guardAxis.value, '')
})

for (const vertical of [true, false]) {
    test((vertical ? '纵向' : '横向') + '分段器只从滑块沿主轴接管，普通选项仍可滚动页面', async t => {
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
        const { send, events, state } = await fixture(t, 'segmented', { options: ['a', 'b', 'c'], vertical })
        const off = vertical ? point(50, 150) : point(140, 116)
        send('start', off)
        await flush()
        const outside = vertical ? point(50, 215) : point(210, 116)
        assert.equal(send('move', outside), false)
        send('end', outside)
        assert.deepEqual(events, [])
        const origin = point(55, 116)
        const along = vertical ? point(55, 153) : point(140, 116)
        send('start', origin)
        await flush()
        assert.equal(send('move', vertical ? point(70, 118) : point(57, 140)), false)
        assert.equal(send('move', along), false)
        send('end', along)
        assert.deepEqual(events, [])
        send('start', origin)
        // 第一帧已选定方向，量测返回前后发生转向仍由滑块接管。
        assert.equal(send('move', vertical ? point(55, 126) : point(65, 116)), true)
        await flush()
        t.mock.timers.tick(25)
        assert.equal(send('move', vertical ? point(120, 153) : point(140, 210)), true)
        assert.equal(state.ctx.dragOffset.value, vertical ? 32 : 80)
        // 停稳后松手，排除惯性对落点的影响。
        t.mock.timers.tick(120)
        send('end', along)
        assert.deepEqual(events, [['update:modelValue', 'b'], ['change', 'b']])
    })
}

test('纵向分段器按可见滑块而非目标段位命中，边界放宽 4px，禁用和单项放行', async t => {
    const { send, state, props, thumb } = await fixture(t, 'segmented', { options: ['a', 'b', 'c'], vertical: true })
    state.ctx.animatedFrame.value = { raw: 16, position: 16, compression: 0, edge: 0 }
    thumb.top += 16
    send('start', point(50, 111))
    await flush()
    assert.equal(send('move', point(50, 141)), false)
    assert.equal(state.ctx.dragOffset.value, null)
    send('cancel', null)
    send('start', point(50, 112))
    await flush()
    assert.equal(send('move', point(50, 142)), true)
    assert.equal(state.ctx.dragOffset.value, 41)
    props.disabled = true
    await flush()
    assert.equal(send('move', point(50, 164)), false)
    send('cancel', null)
    props.disabled = false
    props.options = ['a']
    await flush()
    assert.equal(state.guardAxis.value, '')
})

test('只有视口坐标时，逻辑层与微信视图层也能同步接管', async t => {
    const row = await fixture(t, 'swipe-action', { actions })
    const seg = await fixture(t, 'segmented', { options: ['a', 'b', 'c'], vertical: true })
    const finger = { identifier: 1, clientX: 65, clientY: 116 }
    row.send('start', finger)
    assert.equal(row.send('move', { ...finger, clientX: 40 }), true)
    assert.equal(row.state.ctx.currentX, -25)
    row.send('end', { ...finger, clientX: 33 })
    assert.deepEqual(row.events, [['open', 'right']])
    seg.send('start', finger)
    await flush()
    assert.equal(seg.send('move', { ...finger, clientY: 151 }), true)
    assert.equal(seg.state.ctx.dragOffset.value, 30)
    seg.send('cancel', null)
})

const holdMs = 700

// 微信触点可以只有视口坐标，事件本身不提供可用的 preventDefault。
async function trigger(t) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const { usePopover } = await import(mioSource('components/mio-popover/popover.ts', weixin))
    const popover = usePopover()
    let request, hide
    popover.attach({
        open(value) { request = value; value.setHidden(true); return true },
        cancel(value) { value.setHidden(false) },
        close() {}
    })
    const { state, props } = await mount(t, 'popover-trigger', { popover, value: 1 }, {
        onPageHide(fn) { hide = fn }
    }, {}, weixin)
    state.anchor.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 80, width: 320, height: 80 }) }
    function blocked() {
        return guard.blockActive({ currentTarget: { dataset: { active: state.guardActive.value } } }) === false
    }
    function send(kind, clientX = 50, clientY = 120) {
        const finger = { identifier: 0, clientX, clientY }
        state['onTouch' + kind]({
            changedTouches: [finger], touches: kind === 'End' || kind === 'Cancel' ? [] : [finger], preventDefault() {}
        })
        return blocked()
    }
    return { state, props, blocked, send, hide, request: () => request }
}

test('微信长按前竖滑交给列表，确认后从量测到拖动、滑选持续拦截，抬手即放行', async t => {
    const { state, send, request, blocked } = await trigger(t)
    send('Start')
    t.mock.timers.tick(200)
    assert.equal(send('Move', 50, 126), false)
    t.mock.timers.tick(holdMs)
    await flush()
    assert.equal(request(), undefined)
    assert.equal(blocked(), false)
    send('End', 50, 126)
    send('Start')
    t.mock.timers.tick(holdMs - 1)
    assert.equal(send('Move', 50, 125), false)
    t.mock.timers.tick(1)
    assert.equal(request(), undefined)
    assert.equal(send('Move', 85, 120), true)
    await flush()
    assert.equal(state.hidden.value, true)
    const slide = request().slide
    assert.equal(slide.moved(), true)
    const box = { left: 20, top: 180, width: 220, height: 120 }
    const hits = []
    slide.layout(box, 110, false)
    slide.bind({
        layout: ref({}), element: () => ({ getBoundingClientRectAsync: async () => box }),
        begin: () => ({ move: (_, y) => hits.push(y), leave() {}, finish: () => hits.push('finish'), cancel() {} })
    })
    await slide.measure()
    slide.bindDrag({ x: () => 0, y: () => 0, move() {}, release() {} })
    slide.frame(1, 0)
    assert.equal(send('Move', 50, 210), true)
    assert.equal(hits.at(-1), 210)
    assert.equal(send('Move', 50, 260), true)
    assert.equal(send('End', 50, 260), false)
    assert.deepEqual(hits.slice(-2), [260, 'finish'])
    assert.equal(state.hidden.value, true)
    request().setHidden(false)
    assert.equal(state.hidden.value, false)
})

test('长按量测超时、系统取消、列表复用和页面隐藏均解除微信拦截', async t => {
    const { state, props, send, request, blocked, hide } = await trigger(t)
    const anchor = state.anchor.value
    state.anchor.value = { getBoundingClientRectAsync: () => new Promise(() => {}) }
    send('Start')
    t.mock.timers.tick(holdMs)
    assert.equal(blocked(), true)
    t.mock.timers.tick(600)
    assert.equal(blocked(), false)
    state.anchor.value = anchor
    for (const stop of [() => send('Cancel'), async () => { props.value++; await flush() }, hide]) {
        send('Start')
        t.mock.timers.tick(holdMs)
        await flush()
        assert.equal(blocked(), true)
        await stop()
        assert.equal(blocked(), false)
        request().setHidden(false)
    }
})

test('拖动拦截只编译到微信，内层保留位移事件', () => {
    for (const name of ['swipe-action', 'segmented', 'popover-trigger']) {
        const file = mioSource('components/mio-' + name + '/mio-' + name + '.uvue')
        const mp = preprocess(file, weixin)
        assert.match(mp, /@touchmove="dragGuard\.(?:move|blockActive)"[\s\S]*@touchmove="on(?:Feedback)?TouchMove"/)
        assert.match(mp, /src="\.\.\/\.\.\/shared\/mio\/drag-guard\.wxs" module="dragGuard"/)
        for (const target of ['APP-ANDROID', 'APP-IOS', 'WEB', 'APP-HARMONY']) {
            assert.doesNotMatch(preprocess(file, new Set([target])), /dragGuard|drag-guard\.wxs/)
        }
    }
})

test('微信滑块在轨道捕获位移，仅把手热区参与拦截，其他端继续使用普通事件', () => {
    const file = mioSource('components/mio-slider/mio-slider.uvue')
    const mp = preprocess(file, weixin)
    assert.match(mp, /mio-slider-field[^>]*@touchmove\.capture="touchMove"/)
    assert.match(mp, /mio-slider-hit[^>]*:data-axis="guardAxis"[^>]*@touchstart="dragGuard.start"[^>]*@touchmove="dragGuard.move"[^>]*@touchend="dragGuard.finish"[^>]*@touchcancel="dragGuard.finish"/)
    assert.doesNotMatch(mp, /data-(?:second-)?thumb=/)
    for (const target of ['APP-ANDROID', 'APP-IOS', 'WEB', 'APP-HARMONY']) {
        const source = preprocess(file, new Set([target]))
        assert.doesNotMatch(source, /dragGuard|drag-guard\.wxs|@touchmove\.capture/)
        assert.match(source, /@touchmove="touchMove"/)
    }
})

// 微信在触下时命中把手，后续事件始终发给同一节点。捕获先于 WXS 冒泡拦截。
async function sliderFixture(t, input = {}) {
    // 只验证捕获和冒泡顺序，整组手势固定在同一帧，避免量测耗时影响松手速度。
    t.mock.method(Date, 'now', () => 1000)
    t.mock.method(performance, 'now', () => Date.now())
    const { state, props, events } = await mount(t, 'slider', {
        haptic: false, modelValue: 50, ...input
    }, { onPageHide() {} }, {}, weixin)
    const storage = {}
    const owner = { getState: () => storage }
    const box = { left: 40, top: 90, width: input.vertical ? 4 : 200, height: input.vertical ? 200 : 4 }
    state.rail.value = { getBoundingClientRectAsync: async () => box }
    await flush()
    let hit
    function send(kind, x, y) {
        const p = point(x, y, -2)
        const done = kind === 'end' || kind === 'cancel'
        const dataset = { axis: state.guardAxis.value, slop: state.DRAG_SLOP }
        const e = { currentTarget: { dataset }, touches: done ? [] : [p], changedTouches: [p], preventDefault() {} }
        if (kind === 'start') {
            const offset = input.vertical ? y - box.top : x - box.left
            hit = state.ratios.value.some(ratio => Math.abs(offset - ratio * 200) <= 22)
            if (hit) guard.start(e, owner)
            state.touchStart(e)
        } else if (done) {
            if (hit) guard.finish(e, owner)
            state.touchEnd(e, kind === 'cancel')
        } else {
            state.touchMove(e)
            return hit && guard.move(e, owner) === false
        }
    }
    return { state, props, events, send, storage, box }
}

test('微信横滑在量测前锁定方向，手指离开热区或转向仍拖动，松手后可以立即滚动', async t => {
    const { state, props, send, storage, box } = await sliderFixture(t)
    const delayed = Promise.withResolvers()
    state.rail.value.getBoundingClientRectAsync = () => delayed.promise
    send('start', 140, 92)
    assert.equal(send('move', 144, 93), false)
    assert.equal(send('move', 155, 94), true)
    assert.equal(send('move', 165, 172), true)
    delayed.resolve(box)
    await flush()
    assert.equal(state.dragging.value, true)
    assert.equal(send('move', 170, 190), true)
    assert.deepEqual(state.values.value, [65])
    props.modelValue = 65
    send('end', 170, 190)
    assert.equal(storage.mioDrag, null)
    send('start', 170, 92)
    assert.equal(send('move', 172, 110), false)
    assert.equal(send('move', 215, 111), false)
    send('end', 215, 111)
    await flush()
    assert.deepEqual(state.values.value, [65])
})

for (const vertical of [false, true]) {
    test('微信' + (vertical ? '竖向' : '横向') + '区间滑块两个把手均能拦截，取消、空轨和只读禁用放行', async t => {
        const { state, props, send, storage } = await sliderFixture(t, { vertical, mode: 'range', modelValue: [20, 80] })
        const at = (kind, offset, cross = 0) => vertical
            ? send(kind, 42 + cross, 90 + offset) : send(kind, 40 + offset, 92 + cross)
        for (const start of [40, 160]) {
            at('start', start)
            await flush()
            assert.equal(at('move', start + 10), true)
            assert.equal(at('move', start + 20, 80), true)
            assert.equal(state.dragging.value, true)
            at('cancel', start + 20, 80)
            assert.equal(storage.mioDrag, null)
            assert.deepEqual(state.values.value, [20, 80])
        }
        at('start', 100)
        await flush()
        assert.equal(at('move', 130), false)
        at('end', 130)
        for (const key of ['readonly', 'disabled']) {
            props[key] = true
            await flush()
            at('start', 40)
            assert.equal(at('move', 60), false)
            at('end', 60)
            props[key] = false
        }
        assert.deepEqual(state.values.value, [20, 80])
    })
}

test('微信进度条捕获横拖位移，折返时继续拦截页面滚动，纵向起手与静态进度条放行', async t => {
    const file = mioSource('components/mio-progress/mio-progress.uvue')
    const mp = preprocess(file, weixin)
    assert.match(mp, /mio-progress-rail[^>]*@touchmove\.capture="touchMove"/)
    assert.match(mp, /mio-progress-hit[^>]*:data-axis="props.pressable \? 'x' : ''"[^>]*@touchmove="dragGuard.move"/)
    const { state, props } = await mount(t, 'progress', {}, {
        onPageShow() {}, onPageHide() {}
    }, {}, weixin)
    state.rail.value = { getBoundingClientRectAsync: async () => ({ top: 0, left: 0, width: 300, height: 44 }) }
    await flush()
    const storage = {}
    const owner = { getState: () => storage }
    function send(kind, x, y) {
        const p = point(x, y)
        const dataset = { axis: state.props.pressable ? 'x' : '', slop: state.DRAG_SLOP }
        const event = { currentTarget: { dataset }, touches: kind === 'finish' ? [] : [p], changedTouches: [p] }
        const handler = { start: state.touchStart, move: state.touchMove, finish: state.touchEnd }[kind]
        handler(event)
        return guard[kind](event, owner) === false
    }
    send('start', 80, 20)
    assert.equal(send('move', 83, 21), false)
    assert.equal(send('move', 110, 22), true)
    assert.equal(send('move', 80, 39), true)
    assert.equal(state.finger.value, 80)
    send('finish', 80, 39)
    assert.equal(storage.mioDrag, null)
    send('start', 80, 20)
    assert.equal(send('move', 81, 30), false)
    assert.equal(send('move', 125, 31), false)
    assert.equal(state.finger.value, null)
    send('finish', 125, 31)
    props.pressable = false
    await flush()
    send('start', 80, 20)
    assert.equal(send('move', 130, 20), false)
    assert.equal(state.finger.value, null)
})
