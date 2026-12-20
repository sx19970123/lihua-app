import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, createApp, reactive, ref, shallowRef } from 'vue'
import { mioSource } from './runtime.mjs'

const api = await import(mioSource('shared/mio/config/index.ts'))
const { createMio } = await import(mioSource('shared/mio/config/create-mio.ts'))
const { useMioConfigScope, useMioConfig } = await import(mioSource('shared/mio/config/use-config.ts'))

test('createMio 公开入口与按需入口共享注入，普通配置保留引用', () => {
    assert.deepEqual(Object.keys(api).sort(), ['createMio', 'useMioComponentConfig', 'useMioConfig'])
    assert.equal(api.createMio, createMio)
    const config = Object.freeze({ size: 'large', button: Object.freeze({ round: false }) })
    const app = createApp({}).use(api.createMio(config))
    const scope = app.runWithContext(useMioConfigScope)
    assert.equal(scope.getConfig(), config)
    assert.equal(scope.parent, undefined)
    assert.equal(app.runWithContext(useMioConfig).get('size'), 'large')
    assert.equal(app.runWithContext(() => api.useMioComponentConfig('button')).get('round'), false)
    assert.equal(createApp({}).use(createMio()).runWithContext(useMioConfig).get('size'), undefined)
})

test('createMio 每次安装独立建根，应用之间只共享调用方主动复用的输入', () => {
    const input = reactive({ size: 'small' })
    const plugin = createMio(input)
    const a = createApp({}).use(plugin)
    const b = createApp({}).use(plugin)
    const c = createApp({}).use(createMio({ size: 'medium' }))
    assert.notEqual(a.runWithContext(useMioConfigScope), b.runWithContext(useMioConfigScope))
    assert.equal(a.runWithContext(useMioConfigScope).getConfig(), input)
    const sizes = [a, b, c].map(app => app.runWithContext(useMioConfig))
    const values = computed(() => sizes.map(reader => reader.get('size')))
    assert.deepEqual(values.value, ['small', 'small', 'medium'])
    input.size = 'large'
    assert.deepEqual(values.value, ['large', 'large', 'medium'])
})

test('createMio 按字段跟踪响应式引用，支持替换、撤销和恢复', () => {
    const input = ref({ size: 'small', theme: { primary: 'red' } })
    const reader = createApp({}).use(createMio(input)).runWithContext(useMioConfig)
    let count = 0
    const size = computed(() => {
        count++
        return reader.get('size')
    })
    assert.equal(size.value, 'small')
    input.value.theme.primary = ''
    assert.equal(size.value, 'small')
    assert.equal(count, 1)
    input.value.size = 'large'
    assert.equal(size.value, 'large')
    input.value = { size: 'medium' }
    assert.equal(size.value, 'medium')
    input.value = undefined
    assert.equal(size.value, undefined)
    input.value = { size: 'small' }
    assert.equal(size.value, 'small')
})

test('createMio 安装和注入时不提前求值 computed，替换后按需重读', () => {
    const source = shallowRef({ switch: { maxStretch: 0 } })
    let count = 0
    const options = computed(() => {
        count++
        return source.value
    })
    const app = createApp({}).use(createMio(options))
    const toggle = app.runWithContext(() => api.useMioComponentConfig('switch'))
    assert.equal(count, 0)
    assert.equal(toggle.get('maxStretch'), 0)
    source.value = undefined
    assert.equal(count, 1)
    assert.equal(toggle.get('maxStretch'), undefined)
})
