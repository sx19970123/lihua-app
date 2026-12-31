import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { ref, watch } from 'vue'
import { frameClock } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const box = { width: 88, height: 120, left: 0, top: 0 }

function replace(t, key, value, host = uni) {
    const previous = Object.getOwnPropertyDescriptor(host, key)
    host[key] = value
    t.after(() => previous ? Object.defineProperty(host, key, previous) : delete host[key])
}

function element() {
    return { style: { setProperty(key, value) { this[key] = value } } }
}

function scale(node) {
    return Number(node.style.transform.match(/scale\(([-.\d]+)/)[1])
}

// 真正的 Motion 播放器与页面生命周期共用可控时钟。只模拟原生节点挂载、量测和视口。
async function fixture(t, props, { attached = true, measure = async () => box, targets } = {}) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const { frames, clock, advance } = frameClock()
    const page = {}, reduced = ref(false)
    const slots = attached ? { default: () => [] } : {}
    replace(t, 'getWindowInfo', () => ({ windowWidth: 320, windowHeight: 600 }))
    const app = await mount(t, 'progress-circle', props, {
        createMotion: () => createMotionEngine({}, undefined, clock),
        useMioTheme: () => ({ isDark: false }), useReducedMotion: () => reduced,
        onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn }
    }, slots, targets)
    if (targets?.has('MP-WEIXIN')) {
        replace(t, 'onWindowResize', fn => { page.resize = fn })
        replace(t, 'offWindowResize', fn => { if (page.resize === fn) page.resize = null })
    }
    const { state } = app
    const stop = watch([state.shown, state.spinning], ([shown, spinning]) => {
        for (const node of [state.layer, state.face, state.piece]) node.value = shown ? node.value ?? element() : null
        state.arc.value = shown && spinning ? state.arc.value ?? element() : null
    }, { immediate: true })
    t.after(stop)
    state.root.value = { getBoundingClientRectAsync: measure }
    await flush()
    return { ...app, frames, page, reduced, slots,
        async tick(ms) { t.mock.timers.tick(ms); advance(ms); await flush() },
        async set(values) { Object.assign(app.props, values); await flush() } }
}

test('已完成的上传首次挂载、返回页面和后台完成后均不重播散开', async t => {
    const { state, page, set, frames } = await fixture(t, { phase: 'completed', mask: true })
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
    page.hide()
    await flush()
    page.show()
    await flush()
    assert.equal(state.shown.value, false)
    await set({ phase: 'running', value: 60 })
    assert.ok(state.shown.value)
    page.hide()
    await flush()
    await set({ phase: 'completed' })
    page.show()
    await flush()
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
})

test('满格不会结束，扇形完成从当前呼吸尺寸收起，外环散开和遮罩淡出后停帧', async t => {
    const { state, set, tick, frames } = await fixture(t, { variant: 'sector', value: 100, mask: true })
    assert.equal(state.percent.value, 100)
    assert.ok(state.shown.value)
    assert.equal(frames.size, 0)
    await set({ phase: 'finishing' })
    await tick(400)
    const disk = state.piece.value, outer = state.face.value, layer = state.layer.value
    const before = scale(disk)
    assert.ok(before < 1 && before > .91)
    await set({ phase: 'completed' })
    assert.equal(scale(disk), before)
    assert.equal(scale(outer), 1)
    await tick(80)
    assert.ok(scale(disk) < before && scale(disk) > 0)
    assert.ok(scale(outer) > 1)
    assert.ok(+layer.style.opacity < 1 && +layer.style.opacity > 0)
    await tick(90)
    assert.equal(scale(disk), 0)
    assert.equal(state.shown.value, true)
    await tick(210)
    assert.equal(+layer.style.opacity, 0)
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
    await set({ phase: 'preparing' })
    assert.ok(state.arc.value)
    await tick(500)
    assert.equal(state.percent.value, 0)
    assert.equal(scale(state.face.value), 1)
    assert.equal(frames.size, 1)
    await set({ phase: 'failed', value: 42 })
    assert.equal(state.percent.value, 42)
    assert.equal(state.colors.value.icon, 'close')
    assert.equal(frames.size, 0)
})

test('Android 退场中换图重试先重置旧节点，过期退场不能取消新入场或隐藏遮罩', async t => {
    const { state, set, tick, frames } = await fixture(t, { phase: 'finishing', mask: true }, {
        targets: new Set(['APP', 'APP-ANDROID'])
    })
    for (const variant of ['ring', 'sector']) {
        await set({ variant, phase: 'finishing' })
        await tick(440)
        await set({ phase: 'completed' })
        await tick(160)
        const face = state.face.value
        assert.ok(scale(face) > 1)
        assert.ok(+state.layer.value.style.opacity < 1)
        await set({ phase: 'preparing', size: 40 })
        assert.equal(state.face.value, face)
        assert.equal(+state.layer.value.style.opacity, 1)
        assert.equal(scale(state.piece.value), 1)
        assert.equal(scale(face), .07)
        await tick(150)
        assert.ok(+face.style.opacity > 0 && +face.style.opacity < 1)
        await tick(350)
        assert.equal(+face.style.opacity, 1)
        assert.equal(scale(face), 1)
        assert.ok(state.shown.value)
        assert.equal(frames.size, 1)
        await set({ phase: 'failed', value: 23 })
        assert.equal(state.percent.value, 23)
        assert.equal(state.colors.value.icon, 'close')
        assert.equal(frames.size, 0)
    }
})

test('独立圆环离页暂停，回页从原角度继续，切换模式只保留一个循环，完成常显', async t => {
    const { state, page, frames, set, tick } = await fixture(t, { percent: 65, phase: 'preparing' }, {
        attached: false, targets: new Set(['APP', 'APP-HARMONY'])
    })
    await tick(400)
    const mark = state.arc.value.style.transform
    assert.match(mark, /rotate\(180deg\)/)
    page.hide()
    await flush()
    assert.equal(frames.size, 0)
    await tick(900)
    page.show()
    await flush()
    assert.equal(state.arc.value.style.transform, mark)
    await tick(200)
    assert.match(state.arc.value.style.transform, /rotate\(270deg\)/)
    await set({ phase: 'finishing', size: 64, strokeWidth: 4 })
    assert.equal(state.arcBox.value.width, '64px')
    assert.equal(state.arcStyle.value.borderWidth, '4px')
    assert.equal(state.label.value, '收尾中')
    await set({ variant: 'sector' })
    assert.equal(state.arc.value, null)
    await tick(300)
    assert.ok(scale(state.piece.value) < 1)
    assert.equal(frames.size, 1)
    await set({ variant: 'ring' })
    assert.equal(scale(state.piece.value), 1)
    assert.ok(state.arc.value)
    assert.equal(frames.size, 1)
    await set({ phase: 'completed' })
    assert.equal(state.percent.value, 100)
    assert.equal(state.shown.value, true)
    assert.equal(state.label.value, '已完成')
    assert.equal(frames.size, 0)
})

test('运行时开启减少动效会停止循环，结束或隐藏中断退场后无残余帧', async t => {
    const { state, set, tick, page, frames, reduced, unmount } = await fixture(t, { phase: 'preparing' }, {
        targets: new Set(['WEB'])
    })
    await tick(100)
    reduced.value = true
    await flush()
    assert.equal(scale(state.face.value), 1)
    assert.equal(frames.size, 0)
    await set({ phase: 'finishing' })
    await set({ phase: 'completed' })
    assert.equal(state.shown.value, false)
    reduced.value = false
    await flush()
    await set({ phase: 'finishing' })
    await tick(400)
    await set({ phase: 'completed' })
    await tick(150)
    page.hide()
    await flush()
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
    page.show()
    await flush()
    assert.equal(state.shown.value, false)
    await set({ phase: 'preparing' })
    assert.ok(frames.size > 0)
    unmount()
    assert.equal(frames.size, 0)
})

test('微信连续上报附带等值样式不打断异步量测，更改外径仍会补测', async t => {
    let reads = 0
    const style = { width: '88px' }
    const { state, set, tick, page, unmount } = await fixture(t, { rootStyle: style, value: 0 }, {
        targets: new Set(['MP-WEIXIN']),
        measure() {
            reads++
            return new Promise(resolve => setTimeout(() => resolve(box), 40))
        }
    })
    for (let value = 1; value <= 10; value++) {
        await tick(16)
        await set({ value, rootStyle: { ...style } })
    }
    assert.equal(state.shown.value, true)
    assert.equal(reads, 1)
    await set({ size: '50%' })
    await tick(40)
    assert.equal(reads, 2)
    assert.equal(state.metrics.value.diameter, 44)
    assert.ok(page.resize)
    unmount()
    assert.equal(page.resize, null)
})

for (const target of ['WEB', 'MP-WEIXIN']) {
    test(`${target} 附图连续上报不安排停更检查，撤下图片只跟踪剩余时间`, async t => {
        const { state, set, tick, slots } = await fixture(t, { value: 10, mask: true }, { targets: new Set([target]) })
        const timer = t.mock.method(globalThis, 'setTimeout')
        await set({ value: 20 })
        await tick(16)
        await set({ value: 30 })
        await tick(100)
        assert.equal(state.observe.value, true)
        assert.equal(timer.mock.callCount(), 0)
        delete slots.default
        await set({ mask: false })
        assert.equal(state.attached.value, false)
        await tick(119)
        assert.equal(state.observe.value, true)
        await tick(1)
        assert.equal(state.observe.value, false)
        slots.default = () => []
        await set({ mask: true, value: 40 })
        await tick(16)
        await set({ value: 50 })
        await tick(300)
        assert.equal(state.observe.value, true)
        delete slots.default
        await set({ mask: false })
        assert.equal(state.observe.value, false)
        assert.deepEqual(timer.mock.calls.map(call => call.arguments[1]), [120])
    })
}

test('附图圆环只改外径时复用短边，宿主缩放或量测失败后重新读取', async t => {
    let resize, width = 88, reads = 0
    replace(t, 'UniResizeObserver', class {
        constructor(fn) { resize = fn }
        observe() {}
        disconnect() {}
    }, globalThis)
    const { state, set, tick } = await fixture(t, { size: 24 }, {
        targets: new Set(['WEB']), measure: async () => { reads++; return width == null ? null : { ...box, width } }
    })
    await set({ size: 34 })
    assert.equal(state.metrics.value.diameter, 34)
    await set({ size: '50%' })
    assert.equal(state.metrics.value.diameter, 44)
    assert.equal(reads, 1)
    width = 60
    resize()
    await flush()
    assert.equal(reads, 2)
    assert.equal(state.metrics.value.diameter, 30)
    width = null
    resize()
    await flush()
    for (const ms of [40, 80, 120]) await tick(ms)
    assert.equal(state.metrics.value.diameter, 30)
    width = 100
    await set({ size: '40%' })
    assert.equal(state.metrics.value.diameter, 40)
})

test('微信只观察环形外壳，离屏收尾期间完成后不再绘制散开', async t => {
    let selector, report, closed = false
    replace(t, 'createIntersectionObserver', () => ({
        relativeToViewport() { return this },
        observe(name, fn) { selector = name; report = fn },
        disconnect() { closed = true }
    }))
    const { state, set, tick, frames } = await fixture(t, { phase: 'finishing' }, {
        targets: new Set(['MP-WEIXIN'])
    })
    assert.equal(selector, '.mio-progress-circle')
    await tick(300)
    assert.equal(frames.size, 1)
    report({ intersectionRatio: 0 })
    await flush()
    assert.equal(frames.size, 0)
    await tick(300)
    await set({ phase: 'completed' })
    assert.ok(closed)
    report({ intersectionRatio: 1 })
    await tick(32)
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
})

test('外壳变化合并为一次补测，先显示已有尺寸，再应用最新短边', async t => {
    const pending = []
    const { state, set, unmount } = await fixture(t, { size: '50%' }, {
        measure: () => new Promise(resolve => pending.push(resolve))
    })
    await set({ rootStyle: { width: '96px' } })
    await set({ rootStyle: { width: '112px' } })
    assert.equal(pending.length, 1)
    pending.shift()(box)
    await flush()
    assert.equal(state.metrics.value.diameter, 44)
    assert.equal(pending.length, 1)
    pending.shift()({ ...box, width: 112 })
    await flush()
    assert.equal(state.metrics.value.diameter, 56)
    await set({ rootClass: 'narrow' })
    unmount()
    pending.shift()({ ...box, width: 32 })
    await flush()
    assert.equal(state.metrics.value.diameter, 56)
})

test('App 量测尺寸和首轮视口共用一次读数，离屏暂停并忽略旧页面迟到的回调', async t => {
    const pending = []
    const { state, tick, page, frames, unmount } = await fixture(t, { phase: 'finishing', variant: 'sector' }, {
        measure: () => new Promise(resolve => pending.push(resolve))
    })
    assert.equal(pending.length, 1)
    pending.shift()(box)
    await flush()
    assert.equal(frames.size, 1)
    await tick(250)
    pending.shift()({ ...box, top: 1200 })
    await flush()
    assert.equal(frames.size, 0)
    await tick(250)
    page.hide()
    await flush()
    page.show()
    await flush()
    assert.equal(pending.length, 2)
    pending.pop()(box)
    await flush()
    pending.pop()({ ...box, width: 44, top: 1200 })
    await flush()
    assert.equal(state.metrics.value.diameter, 35)
    assert.equal(frames.size, 1)
    unmount()
    assert.equal(frames.size, 0)
    await tick(1000)
    assert.equal(pending.length, 0)
})

test('多组准备和收尾共用 Motion 帧请求，整页隐藏和卸载均释放最后一帧', async t => {
    const callbacks = new Set()
    const page = {}
    const apps = []
    for (let i = 0; i < 24; i++) {
        const app = await mount(t, 'progress-circle', {
            variant: i % 2 ? 'ring' : 'sector', phase: i % 3 ? 'finishing' : 'preparing'
        }, {
            createMotion: () => createMotionEngine(), useMioTheme: () => ({ isDark: false }),
            onPageHide(fn) { (page.hide ??= []).push(fn) }, onPageShow(fn) { (page.show ??= []).push(fn) }
        })
        apps.push(app)
    }
    for (const [key, value] of [
        ['requestAnimationFrame', fn => { callbacks.add(fn); return fn }],
        ['cancelAnimationFrame', fn => callbacks.delete(fn)]
    ]) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key)
        globalThis[key] = value
        t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key])
    }
    for (const { state } of apps) {
        state.face.value = element()
        state.piece.value = element()
        if (state.spinning.value) state.arc.value = element()
    }
    await flush()
    assert.equal(callbacks.size, 1)
    for (const fn of page.hide) fn()
    await flush()
    assert.equal(callbacks.size, 0)
    for (const fn of page.show) fn()
    await flush()
    assert.equal(callbacks.size, 1)
    for (const app of apps) app.unmount()
    assert.equal(callbacks.size, 0)
})

test('Android Motion 接管一条进度轨道，重定向不重建场景，收尾时释放且拒绝旧通知', async t => {
    const { clock, frames } = frameClock()
    const sessions = []
    const backend = {
        path: 'android',
        attachScene(nodes, plan, receive) {
            const session = { nodes, plan, receive, revision: 0, disposed: false }
            sessions.push(session)
            return {
                path: 'android',
                read: () => ({ revision: session.revision, positions: [0], events: [] }),
                update(revision, tracks) { Object.assign(session, { revision, tracks }); return true },
                dispose() { session.disposed = true }
            }
        }
    }
    const { props, state } = await mount(t, 'components/mio-progress-circle/parts/circle-sweep.uvue', {
        value: 31, stroke: 0, diameter: 37.5, color: '#ffffff', animated: true
    }, { createMotion: () => createMotionEngine({}, backend, clock) }, {}, new Set(['APP', 'APP-ANDROID']))
    for (const key of ['right', 'left', 'bottom']) state[key].value = element()
    await flush()
    assert.equal(sessions.length, 0)
    for (const value of [52, 67, 99.8, 100]) {
        props.value = value
        await flush()
        assert.equal(sessions.length, 1)
        assert.deepEqual(sessions[0].plan.inputs, [31])
        assert.equal(sessions[0].nodes.length, 3)
        assert.equal(sessions[0].tracks.length, 1)
        assert.equal(sessions[0].tracks[0].spans.at(-1).to, value)
        assert.equal(frames.size, 0)
    }
    const stale = { revision: sessions[0].revision, positions: [sessions[0].tracks[0].duration], events: [] }
    props.animated = false
    await flush()
    assert.ok(sessions[0].disposed)
    assert.ok(state.whole.value)
    sessions[0].receive(stale)
    await flush()
    assert.ok(state.whole.value)
    assert.equal(state.partial.value, false)
    assert.equal(frames.size, 0)
})

test('图片收起至零宽立即停播，重测后按新尺寸恢复，后台不执行补测', async t => {
    let width = 88, reads = 0
    const { state, set, frames, tick, page } = await fixture(t, { phase: 'finishing', variant: 'sector' }, {
        targets: new Set(['WEB']), measure: async () => { reads++; return { ...box, width } }
    })
    assert.equal(frames.size, 1)
    width = 0
    await set({ rootClass: 'folded' })
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
    width = 100
    await tick(40)
    assert.equal(state.metrics.value.diameter, 40)
    assert.equal(frames.size, 1)
    width = 0
    await set({ rootClass: 'hidden' })
    page.hide()
    await flush()
    const count = reads
    await tick(500)
    assert.equal(reads, count)
    assert.equal(frames.size, 0)
})

test('App 停报后不轮询，直接完成时按图片当前位置决定是否退场', async t => {
    let top = 1200, reads = 0
    const { state, set, tick, frames } = await fixture(t, { mask: true, value: 30 }, {
        measure: async () => { reads++; return { ...box, top } }
    })
    await set({ value: 40 })
    await tick(80)
    await set({ value: 60 })
    assert.equal(state.inView.value, false)
    await tick(250)
    const before = reads
    await tick(2000)
    assert.equal(reads, before)
    await set({ phase: 'completed' })
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
    // 离屏期间停更，滚回后即使没有再上报也要正常退场。
    await set({ phase: 'running', value: 5 })
    await tick(500)
    top = 20
    await set({ phase: 'completed' })
    assert.equal(state.leaving.value, true)
    await tick(380)
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
})

test('App 完成时量测迟到或不返回，不可遮住新任务或永久保留遮罩', async t => {
    const pending = []
    let hold = false
    const { state, set, tick, frames } = await fixture(t, { mask: true, value: 33 }, {
        measure: () => hold ? new Promise(resolve => pending.push(resolve)) : Promise.resolve(box)
    })
    hold = true
    await set({ phase: 'completed' })
    assert.equal(pending.length, 1)
    await set({ phase: 'running', value: 15 })
    await tick(320)
    await set({ phase: 'completed' })
    pending.shift()(box)
    await tick(40)
    assert.equal(frames.size, 0)
    assert.equal(state.shown.value, true)
    await tick(500)
    assert.equal(state.shown.value, false)
    pending.shift()(box)
    await tick(500)
    assert.equal(frames.size, 0)
})

test('系统减少动效归位扇形，恢复后重新呼吸。基础档停掉呼吸且退场只淡出', async t => {
    const { state, tick, set, frames, reduced } = await fixture(t, { variant: 'sector', phase: 'finishing' })
    const disk = state.piece.value
    await tick(430)
    assert.ok(scale(disk) < 1)
    reduced.value = true
    await tick(0)
    assert.equal(scale(disk), 1)
    assert.equal(frames.size, 0)
    reduced.value = false
    await tick(0)
    await tick(430)
    assert.ok(scale(disk) < 1)
    await set({ motion: 'essential' })
    assert.equal(scale(disk), 1)
    assert.equal(frames.size, 0)
    await set({ phase: 'completed' })
    await tick(80)
    assert.ok(+state.layer.value.style.opacity > 0 && +state.layer.value.style.opacity < 1)
    assert.equal(state.face.value.style.transform, undefined)
    assert.equal(scale(disk), 1)
    await tick(80)
    assert.equal(state.shown.value, false)
    assert.equal(frames.size, 0)
    await set({ phase: 'preparing' })
    assert.equal(state.face.value.style.transform, undefined)
    await tick(400)
    assert.match(state.arc.value.style.transform, /rotate\(180deg\)/)
    await set({ variant: 'ring', phase: 'finishing' })
    assert.equal(frames.size, 1)
    await set({ phase: 'completed' })
    await tick(40)
    await set({ phase: 'running', value: 50 })
    assert.equal(+state.layer.value.style.opacity, 1)
    assert.equal(frames.size, 0)
})

test('微信附图任务停报后仍能收到滚出视口的通知，完成后撤销订阅', async t => {
    let report, subscriptions = 0
    replace(t, 'createIntersectionObserver', () => ({
        relativeToViewport() { return this },
        observe(name, callback) { subscriptions++; report = callback },
        disconnect() { subscriptions-- }
    }))
    const { state, set, tick, frames } = await fixture(t, { mask: true, value: 10 }, {
        targets: new Set(['MP-WEIXIN'])
    })
    await set({ value: 30 })
    await tick(40)
    await set({ value: 40 })
    await tick(500)
    assert.equal(subscriptions, 1)
    report({ intersectionRatio: 0 })
    await tick(0)
    await set({ phase: 'completed' })
    assert.equal(state.shown.value, false)
    assert.equal(subscriptions, 0)
    assert.equal(frames.size, 0)
})

test('常驻的已完成图片不再量测，重试仅恢复一个尺寸观察器，退场和卸载都释放', async t => {
    const observers = new Set()
    replace(t, 'UniResizeObserver', class {
        observe() { observers.add(this) }
        disconnect() { observers.delete(this) }
    }, globalThis)
    let reads = 0
    const { state, set, tick, frames, page, unmount } = await fixture(t, { phase: 'completed', mask: true }, {
        targets: new Set(['WEB']), measure: async () => { reads++; return box }
    })
    await set({ rootStyle: { width: '88px' } })
    assert.equal(reads, 0)
    assert.equal(observers.size, 0)
    for (let i = 0; i < 12; i++) {
        await set({ phase: 'preparing' })
        await tick(350)
        assert.equal(observers.size, 1)
        assert.equal(frames.size, 1)
        await set({ phase: 'completed' })
        assert.ok(state.leaving.value)
        await tick(380)
        assert.equal(frames.size, 0)
        assert.equal(observers.size, 0)
    }
    page.hide()
    await tick(50)
    page.show()
    await tick(500)
    assert.equal(reads, 12)
    await set({ phase: 'running' })
    assert.equal(observers.size, 1)
    unmount()
    assert.equal(observers.size, 0)
    assert.equal(frames.size, 0)
})

test('App 收起至零宽后重新展开时恢复视口跟踪，窗口边缘外不再循环', async t => {
    let width = 88, top = 20, reads = 0
    const { state, set, tick, frames } = await fixture(t, { phase: 'finishing' }, {
        measure: async () => { reads++; return { ...box, width, top } }
    })
    assert.equal(frames.size, 1)
    width = 0
    await set({ rootClass: 'folded' })
    await tick(250)
    await tick(250)
    assert.equal(frames.size, 0)
    await tick(250)
    const idle = reads
    await tick(1000)
    assert.equal(reads, idle)
    top = 620
    width = 100
    await set({ rootClass: 'normal' })
    assert.equal(state.metrics.value.diameter, 50)
    await tick(250)
    assert.equal(frames.size, 0)
    top = 430
    await tick(500)
    assert.equal(frames.size, 1)
    top = 620
    await tick(250)
    assert.equal(frames.size, 0)
})

test('退场中切到暂停或失败直接落位，清掉旧动画且不播放重试入场', async t => {
    const { set, state, frames, tick } = await fixture(t, { phase: 'running', mask: true, value: 38 })
    for (const phase of ['paused', 'failed']) {
        await set({ phase: 'completed' })
        await tick(120)
        assert.equal(state.leaving.value, true)
        await set({ phase })
        assert.equal(state.leaving.value, false)
        assert.equal(frames.size, 0)
        assert.equal(+state.layer.value.style.opacity, 1)
        assert.equal(scale(state.face.value), 1)
        assert.equal(state.percent.value, 38)
    }
})
