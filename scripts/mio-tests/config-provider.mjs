import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, computed, h, KeepAlive, markRaw, nextTick, onActivated, onDeactivated,
    onUnmounted, onUpdated, reactive, ref, shallowReactive, shallowRef, watchEffect } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { Provider, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, preprocess } from './runtime.mjs'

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

test('Provider 与应用配置遇到空节点后仍可重新设置、删除和继承', async t => {
    const warnings = []
    t.mock.method(console, 'warn', message => warnings.push(message))
    const app = ref(null), local = ref(null)
    const values = []
    const Probe = { setup() {
        const button = useMioComponentConfig('button')
        watchEffect(() => values.push(button.get('size')))
        return () => null
    } }
    mountConfigTree(t, () => h(Provider, { config: local.value }, () => h(Probe)), app)
    app.value = { size: 'large' }
    await nextTick()
    local.value = { button: null, size: 'small' }
    await nextTick()
    local.value.button = { size: 'medium' }
    await nextTick()
    local.value.button = null
    await nextTick()
    local.value = undefined
    await nextTick()
    assert.deepEqual(values, [undefined, 'large', 'small', 'medium', 'small', 'large'])
    assert.equal(warnings.length, process.env.NODE_ENV === 'production' ? 0 : 3)
})

test('Provider 同层 100 个 Icon 共享字段，替换无关配置不重建样式，首个实例卸载后仍能更新', async t => {
    let reads = 0, updates = 0, styles = 0
    const enabled = ref(true), first = ref(0)
    const icon = { get opticalAlignment() { reads++; return enabled.value } }
    const local = ref({ icon })
    const file = mioSource('components/mio-icon/mio-icon.uvue')
    const { iconStyle } = await import(mioSource('components/mio-icon/core/style.ts'))
    const component = await loadComponent(file, {
        iconStyle(...args) { styles++; return iconStyle(...args) }
    })
    const Icon = {
        ...component,
        render: compile(parse(preprocess(file)).descriptor.template.content, { isCustomElement: () => true }),
        setup(props, context) {
            onUpdated(() => updates++)
            return { ...component.setup(props, context) }
        }
    }
    mountConfigTree(t, () => h(Provider, { config: local.value }, () =>
        Array.from({ length: 100 - first.value }, (_, i) => h(Icon, { name: 'search', size: 20, key: first.value + i }))))
    assert.deepEqual([reads, styles, updates], [1, 100, 0])
    for (let i = 1; i <= 20; i++) {
        local.value = { icon, switch: { maxStretch: i } }
        await nextTick()
    }
    assert.deepEqual([reads, styles, updates], [21, 100, 0])
    first.value = 1
    await nextTick()
    enabled.value = false
    await nextTick()
    assert.deepEqual([reads, styles, updates], [22, 199, 99])
    first.value = 100
    await nextTick()
    enabled.value = true
    await nextTick()
    assert.equal(reads, 22)
    first.value = 99
    await nextTick()
    assert.deepEqual([reads, styles], [23, 200])
})

test('Provider 直接读普通对象、浅层响应式来源和继承值时不复用过期结果', async t => {
    const app = { button: { size: 'small' } }
    const local = shallowRef({})
    let read
    const Probe = { setup() {
        const button = useMioComponentConfig('button')
        read = () => button.get('size')
        return () => null
    } }
    mountConfigTree(t, () => h(Provider, { config: local.value }, () => h(Probe)), app)
    for (const value of [{}, shallowReactive({}), reactive({})]) {
        local.value = value
        await nextTick()
        app.button.size = 'small'
        assert.equal(read(), 'small')
        app.button.size = 'large'
        assert.equal(read(), 'large')
        value.button = { size: 'medium' }
        assert.equal(read(), 'medium')
        value.button.size = 'small'
        assert.equal(read(), 'small')
        delete value.button
        assert.equal(read(), 'large')
    }
    local.value = reactive({ button: markRaw({ size: 'small' }) })
    await nextTick()
    assert.equal(read(), 'small')
    local.value.button.size = 'medium'
    assert.equal(read(), 'medium')
    const ios = markRaw({ size: 'small' })
    local.value.button = { platform: { 'app-ios': ios } }
    assert.equal(read(), 'small')
    ios.size = 'large'
    assert.equal(read(), 'large')
    local.value.button = { size: 'medium' }
    assert.equal(read(), 'medium')
})

test('Provider 首个读取者在 setup 中取值，卸载后其他实例继续接收局部与应用更新', async t => {
    const first = ref(true), local = ref({ size: 'medium' }), app = ref({ round: true })
    const history = []
    const Initial = { setup() {
        const reader = useMioComponentConfig('button')
        assert.equal(reader.get('size'), 'medium')
        assert.equal(reader.get('round'), true)
        return () => null
    } }
    const Remaining = { setup() {
        const reader = useMioComponentConfig('button')
        watchEffect(() => history.push([reader.get('size'), reader.get('round')]))
        return () => null
    } }
    mountConfigTree(t, () => h(Provider, { config: local.value }, () => [
        first.value ? h(Initial) : null, h(Remaining)
    ]), app)
    local.value.size = 'large'
    await nextTick()
    first.value = false
    await nextTick()
    local.value.size = 'small'
    app.value = { round: false }
    await nextTick()
    assert.deepEqual(history, [['medium', true], ['large', true], ['small', false]])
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
