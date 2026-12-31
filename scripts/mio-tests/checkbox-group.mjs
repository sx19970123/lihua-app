import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mount } from './runtime.mjs'

test('复选组批量判断只读一遍选中数组，原地增删和替换后及时更新', async t => {
    let reads = 0
    const modelValue = new Proxy(Array.from({ length: 50 }, (_, i) => String(i)), {
        get(target, key, receiver) {
            if (typeof key === 'string' && /^\d+$/.test(key)) reads++
            return Reflect.get(target, key, receiver)
        }
    })
    const { state, props } = await mount(t, 'checkbox-group', { modelValue })
    reads = 0
    for (let i = 0; i < 100; i++) assert.equal(state.isSelected(String(i)), i < 50)
    assert.equal(reads, 50)
    props.modelValue.splice(0, 1, 'new')
    assert.equal(state.isSelected('0'), false)
    assert.equal(state.isSelected('new'), true)
    props.modelValue = ['']
    await nextTick()
    assert.equal(state.isSelected('new'), false)
    assert.equal(state.isSelected(''), true)
})

test('复选组同轮连续切换沿用待提交值，渲染与只读仍以父级为准', async t => {
    const { state, props, events } = await mount(t, 'checkbox-group', { modelValue: ['a', 'b'] })
    state.toggle('c')
    state.toggle('a')
    assert.deepEqual(events, [
        ['update:modelValue', ['a', 'b', 'c']], ['change', ['a', 'b', 'c']],
        ['update:modelValue', ['b', 'c']], ['change', ['b', 'c']]
    ])
    state.toggle('a')
    state.toggle('c')
    assert.deepEqual(events.at(-1), ['change', ['b', 'a']])
    assert.equal(state.isSelected('a'), true)
    assert.equal(state.isSelected('c'), false)
    await nextTick()
    state.toggle('b')
    assert.deepEqual(events.at(-1), ['change', ['a']])
    props.readonly = true
    await nextTick()
    state.toggle('a')
    assert.equal(events.length, 10)
})
