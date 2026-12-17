import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, createRenderer, nextTick, ref, watch } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { Modal } = await import(mioSource('components/mio-modal/modal.ts'))
const { transitionDurations } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/engine.ts'))
const duration = transitionDurations.modal

test('原版过渡对照，入场起播时已通知 enter，提前关闭不再补发 enter', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { props, state, events } = await mount(t, 'transition', { show: true })
    await nextTick()
    assert.equal(state.rendered.value, true)
    assert.deepEqual(events, [])
    props.show = false
    await nextTick()
    t.mock.timers.tick(500)
    assert.deepEqual(events, [['after-leave']])
    props.show = true
    await nextTick()
    await nextTick()
    t.mock.timers.tick(32)
    assert.deepEqual(events, [['after-leave'], ['enter']])
    t.mock.timers.tick(duration.enter)
    assert.equal(events.length, 2)
})

test('原版过渡对照，省略进退场时立即开放交互并卸载，初始隐藏没有事件', async t => {
    const { props, state, events } = await mount(t, 'transition', { enter: false, leave: false })
    assert.deepEqual(events, [])
    props.show = true
    await nextTick()
    assert.deepEqual(events, [['enter']])
    props.show = false
    await nextTick()
    assert.equal(state.rendered.value, false)
    assert.deepEqual(events, [['enter'], ['after-leave']])
})

for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'MP-WEIXIN']) {
    test(target + ' 原版过渡对照，退场保留至末帧，中途重开取消上次关闭通知', async t => {
        t.mock.timers.enable({ apis: ['setTimeout'] })
        const targets = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
        const { props, state, events } = await mount(t, 'transition', { show: true, name: 'modal' }, {}, {}, targets)
        await nextTick()
        t.mock.timers.tick(1000)
        const closeToLastFrame = async () => {
            props.show = false
            await nextTick()
            t.mock.timers.tick(duration.leave - 1)
            assert.equal(state.rendered.value, true)
        }
        await closeToLastFrame()
        props.show = true
        await nextTick()
        t.mock.timers.tick(1)
        assert.equal(state.rendered.value, true)
        assert.deepEqual(events, [['enter'], ['enter']])
        await closeToLastFrame()
        t.mock.timers.tick(1)
        assert.equal(state.rendered.value, false)
        assert.deepEqual(events, [['enter'], ['enter'], ['after-leave']])
    })
}

function hostPage(t) {
    const page = {}
    const previous = globalThis.getCurrentPages
    globalThis.getCurrentPages = () => [page]
    t.after(() => {
        if (previous == null) delete globalThis.getCurrentPages
        else globalThis.getCurrentPages = previous
    })
    return { getCurrentInstance: () => ({ proxy: { $page: page } }) }
}

async function mountHost(t, source = 'components/mio-modal/modal-host.uvue') {
    const { state } = await mount(t, source, {}, hostPage(t))
    return state
}

for (const [name, source] of [['正式版'], ['原版对照', 'laboratory/motion/legacy-modal-host.uvue']]) {
    test(name + ' 静态弹窗只在当前退场结束后出队，重复 closed 不结算下一条', async t => {
        const host = await mountHost(t, source)
        const first = Modal.show({ title: 'A' })
        const second = Modal.show({ title: 'B' })
        await nextTick()
        await host.confirm()
        await nextTick()
        assert.equal(host.visible.value, false)
        assert.equal(host.current.value.options.title, 'A')
        host.finish()
        assert.deepEqual(await first, { action: 'confirm' })
        host.finish()
        assert.equal(host.visible.value, true)
        assert.equal(host.current.value.options.title, 'B')
        Modal.hide()
        host.finish()
        assert.deepEqual(await second, { action: 'cancel' })
        assert.equal(host.current.value, null)
    })
}

// 同一棵 Vue 树实际执行宿主、弹窗和过渡模板，避免手动调用 finish 掩盖漏接的事件。
async function view(path, mocks, components = {}) {
    const file = mioSource('components/' + path + '.uvue')
    const source = await loadComponent(file, mocks)
    const { descriptor } = parse(preprocess(file))
    const render = compile(descriptor.template.content, { isCustomElement: tag => !(tag in components) })
    return { ...source, components, render, setup: (props, ctx) => ({ ...source.setup(props, ctx) }) }
}

async function mountStaticModal(t) {
    let now = 0
    const frames = new Set()
    const clock = {
        now: () => now,
        subscribe(tick) { frames.add(tick); return () => frames.delete(tick) }
    }
    async function advance(ms) {
        now += ms
        for (const tick of [...frames]) tick(now)
        await flush()
    }
    const transition = await view('mio-motion-transition/mio-motion-transition', {
        createMotion: options => createMotionEngine(options, undefined, clock)
    })
    const modal = await view('mio-modal/mio-modal', {
        uni: { getWindowInfo: () => ({ screenHeight: 844 }) },
        WIDE_MIN: 600, useFormFactor: () => ({ width: ref(390), height: ref(844), events: ref(0) }),
        useBackManager() {}, useMioTheme: () => ({ isDark: false })
    }, { 'mio-motion-transition': transition })
    const host = await view('mio-modal/modal-host', hostPage(t), { 'mio-modal': modal })
    const nodes = {}
    const renderer = createRenderer({
        createElement(tag) {
            const node = { style: { setProperty() {} } }
            nodes[tag] = node
            return node
        },
        createComment: () => ({}), createText: () => ({}),
        insert(node, parent, anchor) {
            node.parent = parent
            const children = parent.children ??= []
            children.splice(anchor == null ? children.length : children.indexOf(anchor), 0, node)
        },
        remove(node) {
            const { children } = node.parent
            children.splice(children.indexOf(node), 1)
        },
        parentNode: node => node.parent,
        nextSibling(node) {
            const { children } = node.parent
            return children[children.indexOf(node) + 1] ?? null
        },
        setText() {}, setElementText() {},
        patchProp(node, key, _, value) { if (key !== 'style') node[key] = value }
    })
    const app = renderer.createApp(host)
    app.mount({})
    t.after(() => app.unmount())
    return { nodes, frames, advance }
}

test('正式静态 Modal 默认独立驱动遮罩，确认和点击遮罩都等 Motion 退场完成才结算', async t => {
    const { nodes, frames, advance } = await mountStaticModal(t)
    const pending = Promise.withResolvers()
    const results = []
    Modal.show({ showCancel: false, confirmText: '保存', onConfirm: () => pending.promise })
        .then(result => results.push(result.action))
    Modal.show({ showCancel: false, confirmText: '完成', closeOnOverlay: true })
        .then(result => results.push(result.action))
    await flush()
    assert.equal(frames.size, 1)
    assert.equal(nodes['mio-mask'].parent.flatten, false)
    assert.ok(Object.hasOwn(nodes['mio-mask'], 'contained'))
    assert.equal(nodes['mio-mask'].visible, true)
    assert.equal(nodes['mio-mask'].duration, duration.enter)
    nodes['mio-button'].onClick()
    await nextTick()
    assert.equal(nodes['mio-button'].loading, true)
    await advance(duration.enter)
    pending.resolve(true)
    await flush()
    assert.equal(nodes['mio-mask'].visible, false)
    assert.equal(nodes['mio-mask'].duration, duration.leave)
    await advance(duration.leave - 1)
    assert.equal(nodes['mio-button'].text, '保存')
    assert.equal(nodes['mio-button'].loading, true)
    assert.deepEqual(results, [])

    await advance(1)
    assert.deepEqual(results, ['confirm'])
    assert.equal(nodes['mio-button'].text, '完成')
    assert.equal(nodes['mio-mask'].visible, true)
    nodes['mio-mask'].onClick()
    await nextTick()
    await advance(duration.leave - 1)
    assert.deepEqual(results, ['confirm'])
    await advance(1)
    assert.deepEqual(results, ['confirm', 'cancel'])
    assert.equal(frames.size, 0)
})

test('静态弹窗无回调或同步确认时不闪现加载帧', async t => {
    const host = await mountHost(t)
    const frames = []
    const onConfirm = t.mock.fn(() => true)
    t.after(watch(host.loading, value => frames.push(value)))
    for (const options of [{}, { onConfirm }]) {
        const result = Modal.show(options)
        await nextTick()
        await host.confirm()
        await nextTick()
        assert.deepEqual(frames, [])
        assert.equal(host.visible.value, false)
        host.finish()
        assert.deepEqual(await result, { action: 'confirm' })
    }
    assert.equal(onConfirm.mock.callCount(), 1)
})

test('静态弹窗异步确认期间拦截重复操作，返回 false 后保留弹窗', async t => {
    const host = await mountHost(t)
    const pending = Promise.withResolvers()
    const onConfirm = t.mock.fn(() => pending.promise)
    const result = Modal.show({ onConfirm })
    await nextTick()
    const confirming = host.confirm()
    host.confirm()
    Modal.hide()
    assert.equal(onConfirm.mock.callCount(), 1)
    assert.equal(host.loading.value, true)
    assert.equal(host.visible.value, true)
    pending.resolve(false)
    await confirming
    assert.equal(host.loading.value, false)
    assert.equal(host.visible.value, true)
    Modal.hide()
    host.finish()
    assert.deepEqual(await result, { action: 'cancel' })
})
