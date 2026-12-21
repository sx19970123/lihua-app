import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick } from 'vue'
import { mioSource, mount } from './runtime.mjs'

test('Icon spin 使用真实 Motion 时钟循环，隐藏暂停、恢复续播、关闭或卸载释放', async t => {
    const { h, reactive, ref } = await import('vue')
    const { Provider } = await import('./config-fixture.mjs')
    const { mountMotionView, view } = await import('./motion-view.mjs')
    const props = reactive({ name: 'refresh', size: 20, spin: false })
    const config = reactive({ icon: { motion: 'full', frameRate: 'maximum' } })
    const visible = ref(true)
    let hide, show, starts = 0
    const { find, frames, advance } = await mountMotionView(t, async (_, createMotion) => {
        const spin = await view('mio-icon/parts/icon-spin', {
            onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn },
            createMotion() {
                const fx = createMotion()
                const start = fx.fromTo.bind(fx)
                fx.fromTo = (node, from, timing) => {
                    starts++
                    assert.equal(timing.frameRate, 'maximum')
                    assert.deepEqual([from.rotate, timing.rotate, timing.ease], [0, 360, 'linear'])
                    return start(node, from, timing)
                }
                return fx
            }
        })
        const Icon = await view('mio-icon/mio-icon', { IconSpin: spin }, { 'icon-spin': spin })
        return { render: () => h(Provider, { config }, () => visible.value ? h(Icon, { ...props }) : null) }
    })
    const host = () => find('mio-icon-spin')
    assert.equal(host(), null)
    assert.equal(starts, 0)
    props.spin = true
    await nextTick()
    assert.ok(host())
    await advance(250)
    assert.match(host().style.transform, /rotate\(90deg\)/)
    hide()
    assert.equal(frames.size, 0)
    await advance(500)
    show()
    await nextTick()
    await advance(250)
    assert.match(host().style.transform, /rotate\(180deg\)/)
    Object.assign(props, { name: 'search', rotate: 35, flip: 'both' })
    await nextTick()
    await advance(750)
    assert.match(host().style.transform, /rotate\(90deg\)/)
    assert.equal(starts, 1)
    for (const toggle of [v => { props.spin = v }, v => { config.icon.motion = v ? 'full' : 'essential' },
        v => { props.name = v ? 'search' : '' }]) {
        toggle(false)
        await nextTick()
        assert.equal(host(), null)
        assert.equal(frames.size, 0)
        toggle(true)
        await nextTick()
        assert.ok(host())
        assert.equal(frames.size, 1)
    }
    visible.value = false
    await nextTick()
    assert.equal(frames.size, 0)
})

// 保留真实的 Motion 时间线和订阅清理，只替换帧时钟与平台通知。
async function mountSpin(t, targets) {
    const { frameClock } = await import('./motion-view.mjs')
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
    const timer = frameClock()
    const page = {}
    const app = await mount(t, 'components/mio-icon/parts/icon-spin.uvue', {}, {
        onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn },
        createMotion: () => createMotionEngine({}, undefined, timer.clock)
    }, {}, new Set(targets))
    return { ...app, ...timer, page }
}

function stubProperty(t, host, name, value) {
    const previous = Object.getOwnPropertyDescriptor(host, name)
    host[name] = value
    t.after(() => previous ? Object.defineProperty(host, name, previous) : delete host[name])
}

class SpinNode {
    isConnected = true
    style = { setProperty(key, value) { this[key] = value } }
}

test('Web Icon 在首个相交回调后起播，离屏或减少动态效果时停帧，卸载清理订阅', async t => {
    const observers = [], listeners = new Set()
    const media = { matches: true,
        addEventListener(type, fn) { if (type === 'change') listeners.add(fn) },
        removeEventListener(type, fn) { if (type === 'change') listeners.delete(fn) } }
    async function reduce(value) {
        media.matches = value
        for (const fn of listeners) fn()
        await nextTick()
    }
    stubProperty(t, globalThis, 'matchMedia', () => media)
    stubProperty(t, globalThis, 'Element', SpinNode)
    stubProperty(t, globalThis, 'IntersectionObserver', class {
        constructor(report) { this.report = isIntersecting => report([{ isIntersecting }]) }
        observe() { observers.push(this) }
        disconnect() { this.closed = true }
    })
    const { state, frames, page, unmount, advance } = await mountSpin(t, ['WEB'])
    const sibling = await mountSpin(t, ['WEB'])
    assert.equal(listeners.size, 1)
    sibling.unmount()
    assert.equal(listeners.size, 1)
    const node = new SpinNode()
    state.element.value = node
    await nextTick()
    assert.equal(observers.length, 0)
    assert.equal(frames.size, 0)
    await reduce(false)
    assert.equal(frames.size, 0)
    const first = observers[0]
    first.report(true)
    await nextTick()
    assert.equal(frames.size, 1)
    advance(250)
    first.report(false)
    await nextTick()
    assert.equal(frames.size, 0)
    advance(500)
    assert.match(node.style.transform, /rotate\(90deg\)/)
    first.report(true)
    await nextTick()
    advance(250)
    assert.match(node.style.transform, /rotate\(180deg\)/)
    await reduce(true)
    assert.equal(first.closed, true)
    assert.equal(frames.size, 0)
    assert.match(node.style.transform, /rotate\(0deg\)/)
    await reduce(false)
    first.report(true)
    await nextTick()
    assert.equal(frames.size, 0)
    observers.at(-1).report(true)
    await nextTick()
    assert.equal(frames.size, 1)
    advance(250)
    page.hide()
    await nextTick()
    assert.equal(observers.at(-1).closed, true)
    node.isConnected = false
    await reduce(true)
    node.isConnected = true
    page.show()
    await nextTick()
    assert.match(node.style.transform, /rotate\(0deg\)/)
    await reduce(false)
    assert.equal(frames.size, 0)
    observers.at(-1).report(true)
    await nextTick()
    assert.equal(frames.size, 1)
    unmount()
    assert.equal(frames.size, 0)
    assert.equal(observers.at(-1).closed, true)
    assert.equal(listeners.size, 0)
})

test('Web Icon 无相交接口时，隐藏页新挂载的播放被取消，重连后只恢复一个循环', async t => {
    const { state, frames, page, advance } = await mountSpin(t, ['WEB'])
    const node = new SpinNode()
    node.isConnected = false
    state.element.value = node
    await nextTick()
    assert.equal(frames.size, 0)
    node.isConnected = true
    page.show()
    page.show()
    await nextTick()
    assert.equal(frames.size, 1)
    advance(125)
    assert.match(node.style.transform, /rotate\(45deg\)/)
})

test('App Icon 离屏后只保留低频量测，页面隐藏或卸载后不再读布局', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    stubProperty(t, uni, 'getWindowInfo', () => ({ windowWidth: 375, windowHeight: 640 }))
    const { state, frames, page, unmount } = await mountSpin(t, ['APP', 'APP-ANDROID'])
    let top = 1200, reads = 0
    const node = new SpinNode()
    node.getBoundingClientRectAsync = async () => {
        reads++
        return { top, left: 10, width: 24, height: 24 }
    }
    state.element.value = node
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(reads, 1)
    top = 660
    t.mock.timers.tick(250)
    await flush()
    assert.equal(frames.size, 1)
    page.hide()
    await flush()
    t.mock.timers.tick(1000)
    assert.equal(reads, 2)
    assert.equal(frames.size, 0)
    page.show()
    await flush()
    assert.equal(frames.size, 1)
    unmount()
    t.mock.timers.tick(1000)
    assert.equal(reads, 3)
    assert.equal(frames.size, 0)
})

test('App 多个旋转图标共享窗口读数，稳定远离视口后减半量测，隐藏后不留轮询', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let reads = 0, windows = 0
    stubProperty(t, uni, 'getWindowInfo', () => { windows++; return { windowWidth: 375, windowHeight: 640 } })
    const group = await Promise.all(Array.from({ length: 8 }, () => mountSpin(t, ['APP', 'APP-ANDROID'])))
    for (const { state } of group) {
        const node = new SpinNode()
        node.getBoundingClientRectAsync = async () => {
            reads++
            return { top: 1400, left: 10, width: 24, height: 24 }
        }
        state.element.value = node
    }
    await flush()
    assert.deepEqual([windows, reads], [1, 8])
    for (let i = 0; i < 4; i++) { t.mock.timers.tick(250); await flush() }
    assert.deepEqual([windows, reads], [3, 24])
    for (const { page, frames } of group) {
        assert.equal(frames.size, 0)
        page.hide()
    }
    await flush()
    t.mock.timers.tick(1000)
    await flush()
    assert.deepEqual([windows, reads], [3, 24])
})

test('微信 Icon 在组件内观察旋转层，滚出视口停帧，卸载后忽略延迟回调', async t => {
    const observer = {
        relativeToViewport() { return this },
        observe(selector, report) { this.selector = selector; this.report = report },
        disconnect() { this.closed = true }
    }
    stubProperty(t, uni, 'createIntersectionObserver', () => observer)
    const { state, frames, unmount } = await mountSpin(t, ['MP-WEIXIN'])
    state.element.value = new SpinNode()
    await nextTick()
    assert.equal(observer.selector, '.mio-icon-spin')
    assert.equal(frames.size, 1)
    observer.report({ intersectionRatio: 0 })
    await nextTick()
    assert.equal(frames.size, 0)
    observer.report({ intersectionRatio: 1 })
    await nextTick()
    assert.equal(frames.size, 1)
    unmount()
    assert.equal(observer.closed, true)
    observer.report({ intersectionRatio: 1 })
    await nextTick()
    assert.equal(frames.size, 0)
})
