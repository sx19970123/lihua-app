import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { mount } from './runtime.mjs'

const path = 'components/mio-slider/parts/native-slider.uvue'
const host = { steps: 6, stops: true, index: 2, disabled: false, locked: false, tint: '#3355FF', trackTint: '', thumbTint: '' }

async function slider(t, props = {}) {
    let hide
    const app = await mount(t, 'slider', { useNative: true, ...props }, { onPageHide(fn) { hide = fn }, onPageShow() {} })
    assert.equal(app.state.nativeActive.value, true)
    return { ...app, input: app.state.onNativeInput, hide }
}

test('原生拖动与惯性共用一次提交，分档的业务值保留小数，选择相同档位不重复通知', async t => {
    const { state, props, input, events } = await slider(t,
        { min: 0.5, max: 2, step: 0.25, showStops: true, modelValue: 1 })
    assert.equal(state.nativeSteps.value, 6)
    assert.equal(state.nativeIndex.value, 2)
    const key = state.nativeKey.value
    input('start', 2 / 6)
    input('input', 3 / 6)
    props.modelValue = 1.25
    await nextTick()
    assert.equal(state.nativeIndex.value, 3)
    assert.equal(state.nativeKey.value, key)
    input('input', 3 / 6)
    input('input', 4 / 6)
    props.modelValue = 1.5
    input('end', 4 / 6)
    input('select', 4 / 6)
    await nextTick()
    assert.deepEqual(events, [
        ['drag-start', 1], ['update:modelValue', 1.25], ['update:modelValue', 1.5],
        ['drag-end', 1.5], ['change', 1.5]
    ])
})

test('原生未绑定时保留自己的值，切换实现或数轴不会补交未结束的拖动', async t => {
    const { state, props, input, events } = await slider(t, { min: -30, max: 70 })
    input('select', 0.5)
    await nextTick()
    assert.deepEqual(events, [['update:modelValue', 20], ['change', 20]])
    input('start', 0.5)
    input('input', 0.7)
    props.useNative = false
    await nextTick()
    input('end', 0.9)
    assert.deepEqual(state.values.value, [40])
    props.useNative = true
    await nextTick()
    assert.equal(state.nativeIndex.value, 70)
    input('start', 0.7)
    const revision = state.viewPlan.value.revision
    props.max = 170
    await nextTick()
    assert.equal(state.viewPlan.value.revision, revision + 1)
    input('end', 1)
    await nextTick()
    assert.deepEqual(state.values.value, [40])
    assert.deepEqual(events.slice(2), [
        ['drag-start', 20], ['update:modelValue', 40], ['drag-end', 40], ['drag-start', 40], ['drag-end', 40]
    ])
})

test('原生拖动中切换到自绘，按父级最后接受的值结束拖动', async t => {
    const { state, props, input, events } = await slider(t, { modelValue: 20 })
    input('start', 0.2)
    input('input', 0.6)
    await nextTick()
    props.useNative = false
    await nextTick()
    input('end', 0.6)
    await nextTick()
    assert.deepEqual(state.values.value, [20])
    assert.deepEqual(events, [['drag-start', 20], ['update:modelValue', 60], ['drag-end', 20]])
})

test('原生受控拒绝、外部改值和只读状态阻止旧值提交', async t => {
    const { state, props, input, events } = await slider(t, { modelValue: 60 })
    input('select', 0.8)
    await nextTick()
    assert.equal(state.nativeIndex.value, 60)
    input('start', 0.6)
    input('input', 0.7)
    props.modelValue = 23
    await nextTick()
    input('end', 0.9)
    props.readonly = true
    await nextTick()
    input('select', 1)
    assert.equal(state.nativeIndex.value, 23)
    assert.deepEqual(events, [
        ['update:modelValue', 80], ['drag-start', 60], ['update:modelValue', 70], ['drag-end', 23]
    ])
})

test('原生取消、页面隐藏、拖动中禁用均恢复起点并丢弃迟到的结束回调', async t => {
    for (const reason of ['cancel', 'hide', 'disabled']) {
        const { state, props, input, events, hide } = await slider(t)
        input('start', 0)
        input('input', 0.35)
        if (reason === 'hide') hide()
        else if (reason === 'disabled') props.disabled = true
        else input('cancel', 0.35)
        await nextTick()
        input('end', 0.4)
        await nextTick()
        assert.equal(state.nativeIndex.value, 0)
        assert.deepEqual(events, [
            ['drag-start', 0], ['update:modelValue', 35], ['update:modelValue', 0], ['drag-end', 0]
        ], reason)
    }
})

test('桥接只回写外部变动，卸载后停止向页面派发系统事件', async t => {
    const calls = [], detached = []
    let input, id
    const { props, events, unmount } = await mount(t, path, { ...host }, {
        attachSlider(key, steps, stops, report) {
            id = key
            input = report
            assert.deepEqual([steps, stops], [6, true])
            return true
        },
        updateSlider(key, ...args) { calls.push([key, ...args]) },
        detachSlider(key) { detached.push(key) }
    })
    assert.deepEqual(calls, [[id, 2, false, false, '#3355FF', '', '']])
    input('start', 2)
    input('input', 3)
    props.index = 3
    await nextTick()
    assert.equal(calls.length, 1)
    input('end', 3)
    input('select', 7)
    input('select', NaN)
    Object.assign(props, { index: 5, locked: true, thumbTint: '#FF4400' })
    await nextTick()
    assert.deepEqual(calls.slice(1), [[id, 5, false, true, '#3355FF', '', '#FF4400']])
    input('select', 1)
    unmount()
    input('input', 4)
    assert.deepEqual(events, [['input', 'start', 2 / 6], ['input', 'input', 0.5], ['input', 'end', 0.5]])
    assert.deepEqual(detached, [id])
})

test('原生输入与取消发生在同帧或不同帧时，都只向系统回写一次起点', async t => {
    for (const sameFrame of [true, false]) {
        const updates = []
        let input
        const { props } = await mount(t, path, { ...host }, {
            attachSlider(_id, _steps, _stops, report) {
                input = report
                return true
            },
            updateSlider(_id, index) { updates.push(index) },
            detachSlider() {}
        })
        input('start', 2)
        input('input', 3)
        props.index = 3
        if (!sameFrame) await nextTick()
        input('cancel', 3)
        props.index = 2
        await nextTick()
        // 包含初次挂载时写入的 2。
        assert.deepEqual(updates, [2, 2], sameFrame ? '同帧取消' : '跨帧取消')
    }
})

test('宿主延后可用时重试最新值，缺少基座插件或更新失败时回退', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let tries = 0
    const updates = []
    const { props, events } = await mount(t, path, { ...host }, {
        attachSlider: () => ++tries === 2,
        updateSlider(_id, index) {
            if (index === 4) throw new Error('update')
            updates.push(index)
        },
        detachSlider() {}
    })
    props.index = 1
    await nextTick()
    t.mock.timers.tick(32)
    assert.deepEqual(updates, [1])
    props.index = 4
    await nextTick()
    assert.deepEqual(events, [['unavailable']])
    for (const attachSlider of [() => false, () => { throw new Error('missing') }]) {
        const failed = await mount(t, path, { ...host }, { attachSlider, updateSlider() {}, detachSlider() {} })
        for (let i = 0; i < 8; i++) t.mock.timers.tick(32)
        assert.deepEqual(failed.events, [['unavailable']])
    }
})
