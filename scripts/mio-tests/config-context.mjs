import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, createRenderer, h, nextTick, provide, reactive, ref, watchEffect } from 'vue'
import { mioSource } from './runtime.mjs'

const { MIO_CONFIG_KEY, createMioConfigScope } = await import(mioSource('shared/mio/config/context.ts'))
const { useMioConfig, useMioConfigScope, useMioComponentConfig } = await import(mioSource('shared/mio/config/use-config.ts'))

// 仅替代节点操作，注入、Props 默认值、依赖收集和卸载均由 Vue 执行。
const renderer = createRenderer({
    createElement: () => ({}), createComment: () => ({}), createText: () => ({}),
    insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null
})

/** 每个测试应用独立注入，未安装时也不应产生找不到注入键的警告。 */
function mountTree(t, render, root) {
    const app = renderer.createApp({ render })
    const warnings = []
    app.config.warnHandler = message => warnings.push(message)
    if (root) app.provide(MIO_CONFIG_KEY, createMioConfigScope(() => root.value))
    app.mount({})
    t.after(() => {
        app.unmount()
        assert.deepEqual(warnings, [])
    })
}

/** 在测试节点的 setup 里直接挂一层作用域。 */
function branch(local, render) {
    return {
        setup() {
            provide(MIO_CONFIG_KEY, createMioConfigScope(() => local.value, useMioConfigScope()))
            return render
        }
    }
}

/** 读取函数在 setup 绑定作用域，响应式跟踪由消费方发起。 */
function probe(read) {
    return {
        setup() {
            read(useMioComponentConfig('button'), useMioConfig())
            return () => null
        }
    }
}

test('Config 无注入、仅应用、仅局部、两者叠加及独立应用互不串值', t => {
    const app = ref({ size: 'large', button: { round: false } })
    const local = ref({ size: 'small' })
    const results = []
    const child = probe((button, global) => {
        results.push(computed(() => [button.get('size'), button.get('round'), global.get('theme')]))
    })
    const nested = branch(local, () => h(child))
    mountTree(t, () => h(child))
    mountTree(t, () => h(child), app)
    mountTree(t, () => h(nested))
    mountTree(t, () => h(nested), app)
    mountTree(t, () => h(child), ref({ size: 'medium', round: true }))
    assert.deepEqual(results[1].value, ['large', false, undefined])
    assert.deepEqual(results[3].value, ['small', false, undefined])
    app.value = { size: 'large', button: { round: true }, theme: { primary: 'red' } }
    assert.deepEqual(results.map(item => item.value), [
        [undefined, undefined, undefined], ['large', true, { primary: 'red' }],
        ['small', undefined, undefined], ['small', true, { primary: 'red' }], ['medium', true, undefined]
    ])
})

test('Config 嵌套更改、删除、替换、整层撤销和卸载只更新依赖当前字段的子树', async t => {
    const app = ref({ size: 'large', button: { size: 'medium' } })
    const outer = ref({ size: 'small' })
    const inner = ref({})
    const visible = ref(true)
    const left = [], right = []
    const record = list => probe(button => watchEffect(() => list.push(button.get('size'))))
    const a = record(left), b = record(right)
    const nested = branch(inner, () => h(a))
    const parent = branch(outer, () => visible.value ? h(nested) : null)
    mountTree(t, () => h('view', [h(parent), h(b)]), app)
    assert.deepEqual(left, ['small'])
    assert.deepEqual(right, ['medium'])
    inner.value.button = { size: 'large', platform: { 'app-ios': { size: 'medium' } } }
    await nextTick()
    inner.value.button.platform['app-ios'].size = 'small'
    await nextTick()
    inner.value.button.platform['app-ios'].size = undefined
    await nextTick()
    app.value.button.size = 'small'
    inner.value.button.round = true
    outer.value.size = 'medium'
    await nextTick()
    assert.deepEqual(left, ['small', 'medium', 'small', 'large'])
    delete inner.value.button.size
    await nextTick()
    inner.value = { size: 'large' }
    await nextTick()
    inner.value = undefined
    await nextTick()
    outer.value = undefined
    await nextTick()
    assert.deepEqual(left, ['small', 'medium', 'small', 'large', 'medium', 'large', 'medium', 'small'])
    assert.deepEqual(right, ['medium', 'small'])
    visible.value = false
    await nextTick()
    app.value = { size: 'large' }
    inner.value = { size: 'medium' }
    await nextTick()
    assert.equal(left.length, 8)
    assert.deepEqual(right, ['medium', 'small', 'large'])
    visible.value = true
    await nextTick()
    assert.equal(left.at(-1), 'medium')
})

test('Config 主题、头像组外观原地增删与 Switch 零值可以独立撤销', t => {
    const app = ref({ theme: { primary: 'blue', success: 'green' }, switch: { maxStretch: 12, haptic: true },
        avatarGroup: { avatarProps: { borderWidth: 2 } } })
    const local = ref({ platform: { app: { theme: { primary: 'red' } } }, switch: { maxStretch: 0, haptic: false },
        avatarGroup: { avatarProps: { radius: 0 } } })
    let values
    const child = probe((_, global) => {
        const group = useMioComponentConfig('avatarGroup')
        const toggle = useMioComponentConfig('switch')
        values = computed(() => [global.get('theme'), group.get('avatarProps'), toggle.get('maxStretch'), toggle.get('haptic')])
    })
    const node = branch(local, () => h(child))
    mountTree(t, () => h(node), app)
    assert.deepEqual(values.value, [{ primary: 'red', success: 'green' }, { radius: 0, borderWidth: 2 }, 0, false])
    local.value.platform.app.theme.primary = undefined
    local.value.platform.app.theme.warning = ''
    app.value.theme.success = 'lime'
    delete local.value.avatarGroup.avatarProps.radius
    local.value.avatarGroup.avatarProps.shape = 'circle'
    local.value.switch = undefined
    assert.deepEqual(values.value, [{ primary: 'blue', success: 'lime', warning: '' }, { shape: 'circle', borderWidth: 2 }, 12, true])
})

test('Config 消费方可区分 Boolean 省略与 false，显式子项、组、配置、内置值依次生效', async t => {
    const props = reactive({})
    const group = ref('small')
    const local = ref({ round: true, size: 'large' })
    let round, size
    const child = {
        props: { round: { type: Boolean, default: undefined }, size: [String, Number] },
        setup(input) {
            const button = useMioComponentConfig('button')
            const avatar = useMioComponentConfig('avatar')
            round = computed(() => input.round ?? button.get('round') ?? false)
            size = computed(() => input.size ?? group.value ?? avatar.get('size') ?? 64)
            return () => null
        }
    }
    const node = branch(local, () => h(child, { ...props }))
    mountTree(t, () => h(node))
    assert.deepEqual([round.value, size.value], [true, 'small'])
    props.round = false
    props.size = 'xl'
    await nextTick()
    assert.deepEqual([round.value, size.value], [false, 'xl'])
    props.size = 48
    await nextTick()
    assert.equal(size.value, 48)
    delete props.size
    delete props.round
    await nextTick()
    assert.deepEqual([round.value, size.value], [true, 'small'])
    group.value = undefined
    assert.equal(size.value, 'large')
    local.value = undefined
    assert.deepEqual([round.value, size.value], [false, 64])
})
