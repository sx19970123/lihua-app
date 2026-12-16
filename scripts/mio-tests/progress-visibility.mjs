import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { markRaw } from 'vue'
import { mount } from './runtime.mjs'

// 测试结束后还原设备接口，允许单文件和总入口共用相同环境。
function replace(t, host, key, value) {
    const previous = Object.getOwnPropertyDescriptor(host, key)
    host[key] = value
    t.after(() => previous ? Object.defineProperty(host, key, previous) : delete host[key])
}

async function fixture(t, targets) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const page = {}
    const app = await mount(t, 'progress', { value: 50 }, {
        useMioTheme: () => ({ isDark: false }),
        onPageHide(fn) { page.hide = fn },
        onPageShow(fn) { page.show = fn }
    }, {}, targets)
    replace(t, globalThis, 'requestAnimationFrame', fn => setTimeout(fn, 16))
    replace(t, globalThis, 'cancelAnimationFrame', id => clearTimeout(id))
    return { ...app, page,
        async tick(ms) { t.mock.timers.tick(ms); await flush() },
        async set(values) { Object.assign(app.props, values); await flush() } }
}

// 先让交互模块完成初次量宽，再单独统计持续动效的读数。
async function nativeFixture(t, targets) {
    replace(t, uni, 'getWindowInfo', () => ({ windowWidth: 320, windowHeight: 600 }))
    const app = await fixture(t, targets)
    const rail = { reads: 0, box: { width: 180, height: 44, left: 30, top: 900 },
        async getBoundingClientRectAsync() { this.reads++; return this.box } }
    app.state.rail.value = markRaw(rail)
    await flush()
    rail.reads = 0
    return { ...app, rail }
}

test('App 离屏暂停循环并低频复测，提前恢复，静态进度不跟踪视口', async t => {
    const { state, rail, set, tick } = await nativeFixture(t)
    await tick(500)
    assert.equal(rail.reads, 0)
    await set({ pulse: true })
    assert.equal(state.inView.value, false)
    await set({ value: 78 })
    await tick(249)
    assert.equal(rail.reads, 1)
    assert.equal(state.cycle.value, 0)
    assert.equal(state.fill.value, 78)
    rail.box.top = 635
    await tick(1)
    assert.equal(state.inView.value, true)
    await tick(32)
    assert.ok(state.cycle.value > 0)
    rail.box.left = -300
    await tick(218)
    assert.equal(state.inView.value, false)
    const paused = state.cycle.value
    assert.ok(paused > 0)
    await tick(250)
    assert.equal(state.cycle.value, paused)
    rail.box.left = 30
    await tick(250)
    assert.equal(state.inView.value, true)
    assert.equal(state.cycle.value, paused)
    await tick(32)
    assert.ok(state.cycle.value > paused)
    await set({ pulse: false })
    await tick(800)
    assert.equal(rail.reads, 5)
    assert.equal(state.inView.value, true)
})

test('App 量测未返回时先播放且不重复发起，隐藏和卸载后忽略旧结果', async t => {
    const { state, rail, page, set, tick, unmount } = await nativeFixture(t, new Set(['APP', 'APP-ANDROID']))
    const first = Promise.withResolvers()
    const outside = rail.box
    rail.box = first.promise
    await set({ phase: 'preparing' })
    await tick(600)
    assert.ok(state.cycle.value > 0)
    assert.equal(rail.reads, 1)
    page.hide()
    await flush()
    first.resolve(outside)
    await flush()
    await tick(600)
    assert.equal(state.inView.value, true)
    assert.equal(rail.reads, 1)
    const second = Promise.withResolvers()
    rail.box = second.promise
    page.show()
    await flush()
    const reads = rail.reads
    assert.ok(reads > 1)
    unmount()
    second.resolve(outside)
    await flush()
    await tick(600)
    assert.equal(state.inView.value, true)
    assert.equal(rail.reads, reads)
})

test('App 量测连续失败时保持可见并停止复测，下次进入动效重新判断', async t => {
    const { state, rail, set, tick } = await nativeFixture(t)
    await set({ phase: 'finishing' })
    const outside = rail.box
    rail.box = null
    await tick(250)
    assert.equal(state.inView.value, true)
    await tick(250)
    await tick(800)
    assert.equal(rail.reads, 3)
    await set({ phase: 'completed' })
    rail.box = outside
    await set({ phase: 'preparing' })
    assert.equal(state.inView.value, false)
})

// Web 和小程序从各自的相交回调接收进出视口通知。
async function observedFixture(t, target) {
    const observers = []
    class Rail {}
    if (target === 'WEB') {
        replace(t, globalThis, 'Element', Rail)
        replace(t, globalThis, 'IntersectionObserver', class {
            constructor(fn, options) {
                this.report = visible => fn([{ isIntersecting: visible }])
                this.margin = options.rootMargin
                observers.push(this)
            }
            observe(element) { this.target = element }
            disconnect() { this.closed = true }
        })
    } else {
        replace(t, uni, 'createIntersectionObserver', (owner, options) => {
            const observer = { owner, options,
                relativeToViewport(margin) { this.margin = margin; return this },
                observe(selector, fn) {
                    this.target = selector
                    this.report = visible => fn({ intersectionRatio: visible ? 1 : 0 })
                },
                disconnect() { this.closed = true } }
            observers.push(observer)
            return observer
        })
    }
    const app = await fixture(t, new Set([target]))
    app.state.rail.value = markRaw(new Rail())
    await flush()
    assert.equal(observers.length, 0)
    return { ...app, observers, Rail }
}

// 三端共用 16ms 帧时钟，统计动画调度时排除低频量测与停更计时。
async function withoutFrames(t, run) {
    const timer = t.mock.method(globalThis, 'setTimeout')
    try {
        await run()
        assert.equal(timer.mock.calls.filter(call => call.arguments[1] === 16).length, 0)
    } finally {
        timer.mock.restore()
    }
}

// 在补间中途离屏，后续上报应直接同步，不再排队绘制。
async function checkOffscreenFill(t, { state, set, tick }, show) {
    await set({ pulse: true })
    await tick(200)
    await set({ value: 80 })
    await tick(32)
    assert.ok(state.fill.value > 50 && state.fill.value < 80)
    await show(false)
    assert.equal(state.inView.value, false)
    assert.equal(state.fill.value, 80)
    await withoutFrames(t, async () => {
        for (const value of [85, 62, 70]) {
            await set({ value })
            assert.equal(state.fill.value, value)
            assert.equal(state.text.value, value + '%')
            assert.equal(state.effect.value, 'pulse')
            assert.equal(state.inView.value, false)
            await tick(32)
        }
    })
    await show(true)
    assert.equal(state.inView.value, true)
    await tick(32)
    assert.equal(state.fill.value, 70)
    await set({ value: 90 })
    await tick(32)
    assert.ok(state.fill.value > 70 && state.fill.value < 90)
    await tick(224)
    assert.equal(state.fill.value, 90)
}

test('App 无脉冲时只在连续上报期间监测视口，离屏直接落位，停更后停止复测', async t => {
    const { state, rail, tick, set } = await nativeFixture(t)
    await tick(500)
    assert.equal(rail.reads, 0)
    for (const value of [52, 54, 56, 58]) {
        await set({ value })
        await tick(100)
    }
    assert.ok(rail.reads > 0)
    await withoutFrames(t, async () => {
        for (const value of [60, 62, 64, 66, 68, 70]) {
            await set({ value })
            assert.equal(state.effect.value, '')
            assert.equal(state.inView.value, false)
            assert.equal(state.fill.value, value)
            await tick(100)
        }
        await tick(400)
        const settled = rail.reads
        await tick(600)
        assert.equal(rail.reads, settled)
        assert.equal(state.fill.value, 70)
    })
})

test('App 离屏时停止填充动画并直接同步进度，回到视口后只对新值插值', async t => {
    const app = await nativeFixture(t)
    app.rail.box.top = 30
    await checkOffscreenFill(t, app, async visible => {
        app.rail.box.top = visible ? 30 : 900
        // 首次离屏发生在第 232ms，等下一次视口量测。
        await app.tick(visible ? 250 : 18)
    })
})

for (const target of ['WEB', 'MP-WEIXIN']) {
    test(target + ' 离屏时停止填充动画并直接同步进度，回到视口后只对新值插值', async t => {
        const app = await observedFixture(t, target)
        await checkOffscreenFill(t, app, async visible => {
            app.observers[0].report(visible)
            await flush()
        })
        assert.equal(app.observers.length, 1)
        assert.ok(!app.observers[0].closed)
    })

    test(target + ' 按需观察准备色块与扫光，换轨和隐藏后旧回调失效', async t => {
        const { state, page, set, unmount, observers, Rail } = await observedFixture(t, target)
        await set({ phase: 'preparing' })
        const [first] = observers
        if (target === 'WEB') {
            assert.equal(first.target, state.rail.value)
            assert.equal(first.margin, '64px')
        } else {
            assert.ok(first.owner)
            assert.equal(first.target, '.mio-progress-rail')
            assert.equal(first.options.initialRatio, 1)
            assert.equal(first.margin.bottom, 64)
        }
        first.report(false)
        assert.equal(state.layers.value[1].motion, 'mio-progress-prepare mio-progress-paused')
        assert.equal(state.layers.value[1].counter, 'mio-progress-counter mio-progress-paused')
        await set({ phase: 'finishing' })
        assert.equal(state.shine.value, 'mio-progress-finish mio-progress-paused')
        await set({ phase: 'running', pulse: true })
        assert.equal(state.shine.value, 'mio-progress-pulse mio-progress-paused')
        assert.equal(observers.length, 1)
        first.report(true)
        assert.equal(state.shine.value, 'mio-progress-pulse')
        state.rail.value = markRaw(new Rail())
        await flush()
        assert.equal(first.closed, true)
        first.report(false)
        assert.equal(state.inView.value, true)
        page.hide()
        await flush()
        assert.equal(observers[1].closed, true)
        page.show()
        await flush()
        observers[1].report(false)
        assert.equal(state.inView.value, true)
        unmount()
        assert.equal(observers[2].closed, true)
    })
}
