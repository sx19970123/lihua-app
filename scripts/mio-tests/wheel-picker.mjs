import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { mountMotionView, view } from './motion-view.mjs'
import { mount } from './runtime.mjs'

const web = new Set(['WEB'])

test('单列滚轮确认当前落点时不再遍历选项，父级回写时重排仍重新定位', async t => {
    let reads = 0
    const options = ref(Array.from({ length: 60 }, (_, i) => ({
        label: String(i), get value() { reads++; return i }
    })))
    const model = ref(0)
    const wheel = await view('mio-wheel-picker/mio-wheel-picker', {}, {}, web)
    const { find } = await mountMotionView(t, () => ({
        render: () => h(wheel, {
            options: options.value, modelValue: model.value,
            'onUpdate:modelValue': value => { model.value = value }
        })
    }))
    const engine = find('builtin-wheel')
    engine.onSelect(engine.generation, 59)
    reads = 0
    await nextTick()
    assert.equal(reads, 0)
    assert.equal(model.value, 59)
    assert.equal(find('builtin-wheel'), engine)
    assert.equal(engine.index, 59)
    assert.equal(engine.placement, 0)

    engine.onSelect(engine.generation, 0)
    options.value.reverse()
    await nextTick()
    const current = find('builtin-wheel')
    assert.notEqual(current, engine)
    assert.equal(current.index, 59)
    engine.onSelect(engine.generation, 2)
    assert.equal(model.value, 0)

    // 同轮内滚回原行，父级只收到第一笔提交，仍需按确认值重新定位。
    current.onSelect(current.generation, 1)
    current.onSelect(current.generation, 59)
    await nextTick()
    assert.equal(model.value, 58)
    assert.equal(find('builtin-wheel').index, 1)
})

test('单列滚轮拒绝回写时回位，禁用行改道和外部赋值仍生效', async t => {
    const options = [0, 1, '0'].map(value => ({ label: String(value), value, disabled: value === 1 }))
    const { state, props, events } = await mount(t, 'wheel-picker', { modelValue: 0, options }, {}, {}, web)
    state.onSelect(0, 1)
    assert.equal(state.selected.value, 2)
    assert.deepEqual(events, [['update:modelValue', '0']])
    await nextTick()
    assert.equal(state.selected.value, 0)
    assert.equal(state.placement.value, 2)
    props.modelValue = '0'
    await nextTick()
    assert.equal(state.selected.value, 2)
    props.options[2].disabled = true
    await nextTick()
    assert.equal(state.selected.value, 0)
    assert.deepEqual(events.at(-1), ['update:modelValue', 0])
})

test('普通滚轮可用行与禁用行分别共用配色，改色和原地禁用后更新图标与文字', async t => {
    const options = [0, 1, 2, 3].map(value => ({ value, label: String(value), disabled: value < 2 }))
    const { state, props } = await mount(t, 'components/mio-wheel-picker/parts/builtin-wheel.uvue', {
        options, index: 2, placement: 0, generation: 0, rows: 5, metrics: { rowHeight: 44 },
        haptics: false, indicatorCapsule: true, selectedColor: '#123456'
    }, { useWheelMask: () => ref({}) }, {}, web)
    const [disabled, otherDisabled, normal, otherNormal] = state.tones.value
    assert.equal(disabled, otherDisabled)
    assert.equal(normal, otherNormal)
    assert.deepEqual(disabled, { className: 'mio-c-fourth', style: '', iconColor: undefined })
    assert.deepEqual(normal, { className: 'mio-c-emphasis', style: 'color:#123456;', iconColor: '#123456' })
    props.selectedColor = undefined
    props.options[2].disabled = true
    await nextTick()
    assert.equal(state.tones.value[2], disabled)
    assert.deepEqual(state.tones.value[3], { className: 'mio-c-emphasis', style: '', iconColor: undefined })
})
