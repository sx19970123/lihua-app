import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick, shallowReactive } from 'vue'
import { mount } from './runtime.mjs'

function slider(t, props, slots, targets) {
    return mount(t, 'slider', props, { onPageHide() {}, onPageShow() {}, useMioTheme: () => ({ isDark: false }) }, slots, targets)
}

test('滑块默认自绘，开启原生后轨内读数、外观、只读和禁用均不触发回退', async t => {
    const { state, props, events } = await slider(t, { modelValue: 37 })
    assert.equal(state.nativeActive.value, false)
    props.useNative = true
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    Object.assign(props, {
        showValue: true, valueFormatter: value => value + '%', thumbShape: 'circle', size: 'large', trackSize: 8,
        color: 'success', trackColor: '#CCDDEE', thumbColor: 'purple', haptic: false, glass: { enabled: true }, readonly: true
    })
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    assert.equal(state.glassActive.value, false)
    Object.assign(props, { showValue: false, readonly: false, disabled: true })
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    assert.deepEqual(events, [])
})

test('滑块按功能配置在系统与玻璃间切换，挂载失败后重新开启原生可重试', async t => {
    const { state, props, events } = await slider(t, { useNative: true, modelValue: 37, glass: { enabled: true } })
    for (const [key, value] of Object.entries({
        mode: 'range', vertical: true, reverse: true, marks: [{ value: 50 }], color: 'linear-gradient(to right, blue, purple)'
    })) {
        props[key] = value
        await nextTick()
        assert.equal(state.nativeActive.value, false, key)
        assert.equal(state.glassActive.value, true, key)
        delete props[key]
        await nextTick()
        assert.equal(state.nativeActive.value, true, key)
        assert.equal(state.glassActive.value, false, key)
    }
    state.nativeFailed.value = true
    await nextTick()
    assert.equal(state.nativeActive.value, false)
    assert.equal(state.glassActive.value, true)
    for (const enabled of [false, true]) {
        props.useNative = enabled
        await nextTick()
        assert.equal(state.nativeActive.value, enabled)
    }
    assert.deepEqual(state.values.value, [37])
    assert.deepEqual(events, [])
})

test('系统滑块支持小数等分刻度，末格不足一步、无有效范围或刻度过多时自绘', async t => {
    const { state, props } = await slider(t, { useNative: true, showStops: true })
    for (const [min, max, step, native] of [
        [0.5, 2, 0.25, true], [0, 0.3, 0.1, true], [0, 1, 0.3, false],
        [37, 37.4, 0.1, true], [-99.9, -99.6, 0.1, true], [37, 37.41, 0.1, false],
        [1, 1, 1, false], [2, 1, 1, false], [0, 257, 1, false]
    ]) {
        Object.assign(props, { min, max, step })
        await nextTick()
        assert.equal(state.nativeActive.value, native, JSON.stringify({ min, max, step }))
    }
})

test('系统连续轨道保留整数单位，要求不可见的自定义分档时回退', async t => {
    const { state, props } = await slider(t, { useNative: true, min: -1, max: 2, step: 0.25, modelValue: 0.5 })
    assert.equal(state.nativeActive.value, false)
    props.showStops = true
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    assert.equal(state.nativeSteps.value, 12)
    assert.equal(state.nativeIndex.value, 6)
    Object.assign(props, { step: 1, showStops: false })
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    assert.equal(state.nativeIndex.value, 2)
})

test('滑块自定义把手或标记插槽保留自绘', async t => {
    for (const name of ['thumb', 'mark']) {
        const { state } = await slider(t, { useNative: true }, { [name]: () => [] })
        assert.equal(state.nativeActive.value, false, name)
    }
})

test('动态增删把手和标记插槽时，系统控件和跟手视图按各自支持的能力切换', async t => {
    const slots = {}
    const { state, props, events } = await slider(t, {}, slots)
    state.length.value = 200
    await nextTick()
    assert.equal(state.viewActive.value, true)
    slots.thumb = () => []
    props.rootClass = 'custom'
    await nextTick()
    assert.equal(state.viewActive.value, false)
    slots.mark = () => []
    props.useNative = true
    await nextTick()
    assert.equal(state.nativeActive.value, false)
    assert.equal(state.viewActive.value, false)
    delete slots.thumb
    props.rootClass = 'marks'
    await nextTick()
    assert.equal(state.nativeActive.value, false)
    assert.equal(state.viewActive.value, true)
    delete slots.mark
    props.rootClass = ''
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    assert.deepEqual(events, [])
})

test('Vapor 单独切换把手插槽时，无须等其他属性更新就能切换跟手视图', async t => {
    // 模拟 Vapor 按需读取的动态插槽，不触发组件更新钩子。
    const slots = shallowReactive({})
    const { state } = await mount(t, 'slider', {}, {
        onPageHide() {}, onPageShow() {}, useMioTheme: () => ({ isDark: false }), _useSlots: () => slots
    }, {}, new Set(['APP', 'APP-IOS', 'VUE3-VAPOR']))
    state.length.value = 200
    assert.equal(state.viewActive.value, true)
    slots.thumb = () => []
    assert.equal(state.viewActive.value, false)
    delete slots.thumb
    assert.equal(state.viewActive.value, true)
})

test('iOS 26 以前和其他平台同时请求原生与玻璃时使用普通滑块', async t => {
    // Web 卸载时会清理窗口鼠标监听。
    if (!globalThis.window) {
        globalThis.window = new EventTarget()
        t.after(() => { delete globalThis.window })
    }
    for (const name of ['APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB', 'APP-IOS']) {
        if (name === 'APP-IOS') t.mock.method(uni, 'getDeviceInfo', () => ({ osVersion: '18.6' }))
        const targets = new Set(name.startsWith('APP-') ? ['APP', name] : [name])
        const { state, unmount } = await slider(t, { useNative: true, glass: { enabled: true } }, {}, targets)
        assert.equal(state.nativeActive.value, false, name)
        assert.equal(state.glassActive.value, false, name)
        unmount()
    }
})
