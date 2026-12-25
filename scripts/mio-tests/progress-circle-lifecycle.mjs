import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { ref, watch } from 'vue'
import { frameClock } from './motion-view.mjs'
import { mioSource, mount } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const box = { width: 88, height: 120, left: 0, top: 0 }

function replace(t, key, value) {
    const previous = Object.getOwnPropertyDescriptor(uni, key)
    uni[key] = value
    t.after(() => previous ? Object.defineProperty(uni, key, previous) : delete uni[key])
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
    replace(t, 'getWindowInfo', () => ({ windowWidth: 320, windowHeight: 600 }))
    const app = await mount(t, 'progress-circle', props, {
        createMotion: () => createMotionEngine({}, undefined, clock),
        useMioTheme: () => ({ isDark: false }), useReducedMotion: () => reduced,
        onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn }
    }, attached ? { default: () => [] } : {}, targets)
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
    return { ...app, frames, page, reduced,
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
    assert.equal(state.value.value, 100)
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
    assert.equal(state.value.value, 0)
    assert.equal(scale(state.face.value), 1)
    assert.equal(frames.size, 1)
    await set({ phase: 'failed', value: 42 })
    assert.equal(state.value.value, 42)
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
        assert.equal(state.value.value, 23)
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
    assert.equal(state.value.value, 100)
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

test('微信连续上报附带等值样式，首次异步量测可在上报期间生效', async t => {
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
    assert.ok(page.resize)
    unmount()
    assert.equal(page.resize, null)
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
