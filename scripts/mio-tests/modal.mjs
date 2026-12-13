import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick, watch } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { Modal } = await import(mioSource('components/mio-modal/modal.ts'))
const { transitionLeaveMs } = await import(mioSource('components/mio-transition/presets.ts'))

for (const target of ['APP-IOS', 'APP-ANDROID', 'WEB', 'MP-WEIXIN']) {
    test(target + ' 弹窗退场保留至末帧，中途重开取消上次关闭通知', async t => {
        t.mock.timers.enable({ apis: ['setTimeout'] })
        const targets = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
        const { props, state, events } = await mount(t, 'transition', { show: true, name: 'modal' }, {}, {}, targets)
        await nextTick()
        t.mock.timers.tick(1000)
        const closeToLastFrame = async () => {
            props.show = false
            await nextTick()
            t.mock.timers.tick(transitionLeaveMs.modal - 1)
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

async function mountHost(t) {
    const page = {}
    const previous = globalThis.getCurrentPages
    globalThis.getCurrentPages = () => [page]
    t.after(() => {
        if (previous == null) delete globalThis.getCurrentPages
        else globalThis.getCurrentPages = previous
    })
    const { state } = await mount(t, 'components/mio-modal/modal-host.uvue', {}, {
        getCurrentInstance: () => ({ proxy: { $page: page } })
    })
    return state
}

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
