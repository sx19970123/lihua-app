import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { markRaw } from 'vue'
import { mount } from './runtime.mjs'

function replace(t, key, value) {
    const previous = Object.getOwnPropertyDescriptor(uni, key)
    uni[key] = value
    t.after(() => previous ? Object.defineProperty(uni, key, previous) : delete uni[key])
}

const box = { width: 88, height: 120, left: 0, top: 0 }

// 真实入口负责阶段、量测和调度。绘制路径另有用例，这里记录收到的画布和帧。
async function fixture(t, props, { attached = true, measure = async () => box, targets } = {}) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const requests = [], frames = [], page = {}
    replace(t, 'createCanvasContextAsync', request => requests.push(request))
    replace(t, 'getWindowInfo', () => ({ windowWidth: 320, windowHeight: 600 }))
    const app = await mount(t, 'progress-circle', props, {
        useMioTheme: () => ({ isDark: false }),
        onPageHide(fn) { page.hide = fn },
        onPageShow(fn) { page.show = fn },
        drawCircle(ctx, frame) { frames.push({ ctx, ...frame }) }
    }, attached ? { default: () => [] } : {}, targets)
    if (targets?.has('MP-WEIXIN')) {
        replace(t, 'onWindowResize', fn => { page.resize = fn })
        replace(t, 'offWindowResize', fn => { if (page.resize === fn) page.resize = null })
    }
    app.state.root.value = markRaw({ getBoundingClientRectAsync: measure })
    await flush()
    return { ...app, requests, frames, page,
        async tick(ms) { t.mock.timers.tick(ms); await flush() },
        async set(values) { Object.assign(app.props, values); await flush() },
        async ready(request = requests.at(-1)) {
            const side = app.state.side.value
            const ctx = {
                canvas: { width: side * 3, height: side * 3 },
                scale(x, y) { this.ratio = [x, y] },
                setTransform(...matrix) { this.matrix = matrix }
            }
            request.success({ getContext: () => ctx })
            await flush()
            return ctx
        } }
}

test('已完成的上传首次挂载、返回页面和后台完成后均不重播散开', async t => {
    const { state, requests, page, set } = await fixture(t, { phase: 'completed', mask: true })
    assert.equal(state.shown.value, false)
    assert.equal(requests.length, 0)
    page.hide()
    await flush()
    page.show()
    await flush()
    assert.equal(state.shown.value, false)
    assert.equal(requests.length, 0)
    await set({ phase: 'running', value: 60 })
    assert.equal(requests.length, 1)
    page.hide()
    await flush()
    await set({ phase: 'completed' })
    page.show()
    await flush()
    assert.equal(state.shown.value, false)
    assert.equal(requests.length, 1)
})

test('扇形满格等待收尾，完成才退场并释放画布，新任务重建并可中途失败', async t => {
    const { state, set, tick, ready, requests, frames } = await fixture(t, { variant: 'sector', value: 100 })
    const first = await ready()
    assert.equal(frames.at(-1).value, 100)
    assert.equal(state.shown.value, true)
    await set({ phase: 'finishing' })
    await tick(300)
    assert.ok(frames.at(-1).strength > 0)
    await set({ phase: 'completed' })
    await tick(160)
    assert.ok(state.exit.value > 0 && state.exit.value < 1)
    assert.equal(state.context.value, first)
    await tick(299)
    assert.equal(state.shown.value, true)
    await tick(17)
    assert.equal(state.shown.value, false)
    assert.equal(state.context.value, null)
    await set({ phase: 'preparing' })
    assert.equal(requests.length, 2)
    const second = await ready()
    await tick(500)
    assert.equal(frames.at(-1).ctx, second)
    assert.equal(frames.at(-1).value, 0)
    assert.ok(frames.at(-1).strength > 0)
    await set({ phase: 'running', value: 42 })
    await set({ phase: 'failed' })
    assert.equal(frames.at(-1).value, 42)
    assert.equal(frames.at(-1).strength, 0)
    const count = frames.length
    await tick(500)
    assert.equal(frames.length, count)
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
    const { state, set, tick, ready, frames } = await fixture(t, { phase: 'finishing' }, {
        targets: new Set(['MP-WEIXIN'])
    })
    assert.equal(selector, '.mio-progress-circle')
    await ready()
    await tick(300)
    assert.ok(frames.at(-1).strength > 0)
    report({ intersectionRatio: 0 })
    await flush()
    const count = frames.length
    await tick(300)
    await set({ phase: 'completed' })
    assert.ok(closed)
    report({ intersectionRatio: 1 })
    await tick(32)
    assert.equal(state.shown.value, false)
    assert.equal(frames.length, count)
})

test('外壳变化合并为一次补测，先显示已有尺寸，再应用最新短边', async t => {
    const pending = []
    const { state, set, unmount, requests } = await fixture(t, { size: '50%' }, {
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
    const count = requests.length
    unmount()
    pending.shift()({ ...box, width: 32 })
    await flush()
    assert.equal(state.metrics.value.diameter, 56)
    assert.equal(requests.length, count)
})

test('Web 初始化失败后重试，旧尺寸的画布回调不能覆盖当前高清画布', async t => {
    replace(t, 'getDeviceInfo', () => ({ devicePixelRatio: 2 }))
    const { state, requests, ready, tick, set, frames } = await fixture(t, { size: 48 }, {
        attached: false, targets: new Set(['WEB'])
    })
    requests[0].fail()
    await tick(50)
    requests[1].success({ getContext: () => null })
    await tick(100)
    const stale = requests.at(-1)
    await set({ size: 64 })
    const current = await ready()
    assert.deepEqual([current.canvas.width, current.canvas.height], [128, 128])
    assert.deepEqual(current.ratio, [2, 2])
    await ready(stale)
    assert.equal(state.context.value, current)
    assert.equal(frames.at(-1).ctx, current)
    await set({ phase: 'completed' })
    await tick(500)
    assert.equal(state.shown.value, true)
    assert.equal(state.fill.value, 100)
})

test('隐藏取消画布重试，恢复后可重新绘制，卸载丢弃在途回调', async t => {
    const { state, page, requests, frames, tick, ready, set, unmount } = await fixture(t, { phase: 'preparing' }, {
        attached: false, targets: new Set(['APP', 'APP-ANDROID'])
    })
    requests[0].fail()
    page.hide()
    await tick(0)
    await tick(500)
    assert.equal(requests.length, 1)
    page.show()
    await flush()
    assert.equal(requests.length, 2)
    await ready()
    await tick(450)
    assert.ok(frames.at(-1).strength > 0)
    await set({ size: 60 })
    const count = frames.length
    unmount()
    await ready()
    await tick(500)
    assert.equal(state.context.value, null)
    assert.equal(frames.length, count)
    assert.equal(requests.length, 3)
})

test('App 三倍屏按画布实际像素缩放，页面恢复重用上下文时不累乘', async t => {
    const { state, requests, ready, page, tick, frames } = await fixture(t, { size: 48 }, { attached: false })
    requests[0].success({ getContext: () => ({ canvas: { width: 0 } }) })
    await tick(40)
    assert.equal(requests.length, 2)
    const ctx = await ready()
    assert.deepEqual(ctx.matrix, [3, 0, 0, 3, 0, 0])
    assert.equal(frames.at(-1).side, 48)
    page.hide()
    await flush()
    assert.equal(state.context.value, null)
    ctx.matrix = null
    page.show()
    await flush()
    requests.at(-1).success({ getContext: () => ctx })
    await flush()
    assert.deepEqual(ctx.matrix, [3, 0, 0, 3, 0, 0])
    assert.equal(state.context.value, ctx)
})

test('准备阶段等待画布就绪才入场，离页返回后从当前角度继续', async t => {
    const { state, tick, ready, page, frames } = await fixture(t, { phase: 'preparing', mask: true })
    await tick(1000)
    assert.equal(state.maskOpacity.value, 0)
    assert.equal(state.active.value, false)
    await ready()
    assert.equal(frames.at(-1).appear, 0)
    await tick(300)
    assert.equal(frames.at(-1).appear, 1)
    await tick(400)
    const before = frames.at(-1)
    assert.ok(before.strength > 0)
    page.hide()
    await flush()
    await tick(1600)
    page.show()
    await flush()
    await ready()
    assert.equal(frames.at(-1).appear, 1)
    assert.equal(frames.at(-1).angle, before.angle)
    await tick(32)
    assert.ok(frames.at(-1).angle > before.angle)
})

test('iOS 动态缩放跳过旧尺寸位图，等待新画布时保持原遮罩', async t => {
    replace(t, 'getDeviceInfo', () => ({ devicePixelRatio: 3 }))
    const { state, tick, ready, requests, frames, set } = await fixture(t, { size: 40, mask: true, value: 60 })
    let old = await ready()
    for (const size of [24, 42]) {
        await set({ size })
        const count = requests.length
        requests.at(-1).success({ getContext: () => old })
        await flush()
        assert.equal(state.context.value, null)
        assert.equal(state.maskOpacity.value, 1)
        await tick(16)
        assert.equal(requests.length, count + 1)
        old = await ready()
        assert.deepEqual(old.matrix, [3, 0, 0, 3, 0, 0])
        assert.equal(frames.at(-1).diameter, size)
    }
})
