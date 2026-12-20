import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, h, KeepAlive, nextTick, onActivated, onDeactivated,
    onUnmounted, reactive, ref, watchEffect } from 'vue'
import { Provider, mountConfigTree } from './config-fixture.mjs'
import { mioSource } from './runtime.mjs'

const { useMioComponentConfig, useMioConfig } = await import(mioSource('shared/mio/config/index.ts'))
const { useMioConfigScope } = await import(mioSource('shared/mio/config/use-config.ts'))

test('Provider 可独立使用，省略配置或渲染多个插槽子节点都不增加布局元素', t => {
    const input = reactive({ size: 'small' })
    const scopes = []
    const Child = { setup() {
        scopes.push(useMioConfigScope())
        return () => h('text')
    } }
    const elements = mountConfigTree(t, () => h(Provider, { config: input }, () => [
        h(Child), h(Provider, null, () => h(Child)), h(Child)
    ]))
    assert.deepEqual(elements, ['text', 'text', 'text'])
    assert.equal(scopes[0].getConfig(), input)
    assert.equal(scopes[0].parent, undefined)
    assert.equal(scopes[1].getConfig(), undefined)
    assert.equal(scopes[1].parent, scopes[0])
    assert.equal(scopes[2], scopes[0])
})

test('Provider 使用真实插件，局部更新、替换和撤销不影响兄弟或被遮盖的字段', async t => {
    const app = reactive({ button: { size: 'large', round: true }, theme: { primary: 'red', danger: 'orange' } })
    const outer = reactive({ size: 'small', theme: { primary: 'blue' } })
    const inner = ref({ button: { round: false }, theme: { primary: '' }, switch: { maxStretch: 0 } })
    const left = [], right = []
    let fields
    const Detail = { setup() {
        const button = useMioComponentConfig('button')
        const toggle = useMioComponentConfig('switch')
        const global = useMioConfig()
        watchEffect(() => left.push(button.get('size')))
        fields = computed(() => [button.get('round'), toggle.get('maxStretch'), global.get('theme')])
        return () => null
    } }
    const Sibling = { setup() {
        const button = useMioComponentConfig('button')
        watchEffect(() => right.push(button.get('size')))
        return () => null
    } }
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: outer }, () => h(Provider, { config: inner.value }, () => h(Detail))),
        h(Provider, null, () => h(Sibling))
    ]), app)
    assert.deepEqual(fields.value, [false, 0, { primary: '', danger: 'orange' }])
    inner.value.button.size = 'large'
    await nextTick()
    outer.size = 'medium'
    app.button.size = 'small'
    inner.value.theme.primary = undefined
    await nextTick()
    assert.deepEqual(left, ['small', 'large'])
    assert.deepEqual(fields.value, [false, 0, { primary: 'blue', danger: 'orange' }])
    delete inner.value.button.size
    await nextTick()
    assert.equal(left.at(-1), 'medium')
    const stale = inner.value
    inner.value = { size: 'small', theme: { danger: 'pink' } }
    await nextTick()
    assert.deepEqual(fields.value, [true, undefined, { primary: 'blue', danger: 'pink' }])
    stale.button.size = 'large'
    await nextTick()
    assert.equal(left.at(-1), 'small')
    inner.value = undefined
    await nextTick()
    assert.deepEqual(left, ['small', 'large', 'medium', 'small', 'medium'])
    assert.deepEqual(fields.value, [true, undefined, { primary: 'blue', danger: 'orange' }])
    assert.deepEqual(right, ['large', 'small'])
})

test('Provider 缓存恢复时读到最新应用配置，卸载后停止订阅，重挂创建新作用域', async t => {
    const app = ref({ size: 'large', round: false })
    const shown = ref(true), cached = ref(true)
    const events = [], values = [], scopes = []
    const Probe = { setup() {
        const config = useMioConfig()
        scopes.push(useMioConfigScope())
        watchEffect(() => values.push([config.get('size'), config.get('round')]))
        onActivated(() => events.push('active'))
        onDeactivated(() => events.push('inactive'))
        onUnmounted(() => events.push('unmounted'))
        return () => h('text')
    } }
    const Page = { setup() {
        const local = reactive({ size: 'small' })
        return () => h(Provider, { config: local }, () => h(Probe))
    } }
    const Other = { render: () => h('view') }
    mountConfigTree(t, () => cached.value ? h(KeepAlive, null, () => h(shown.value ? Page : Other)) : null, app)
    assert.deepEqual(values, [['small', false]])
    shown.value = false
    await nextTick()
    app.value = { round: true }
    await nextTick()
    shown.value = true
    await nextTick()
    assert.deepEqual(events, ['active', 'inactive', 'active'])
    assert.deepEqual(values.at(-1), ['small', true])
    assert.equal(scopes.length, 1)
    cached.value = false
    await nextTick()
    assert.equal(events.at(-1), 'unmounted')
    const count = values.length
    app.value = { round: false }
    await nextTick()
    assert.equal(values.length, count)
    cached.value = true
    await nextTick()
    assert.equal(scopes.length, 2)
    assert.notEqual(scopes[1], scopes[0])
    assert.deepEqual(values.at(-1), ['small', false])
})
