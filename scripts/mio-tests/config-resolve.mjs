import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { createMioConfigScope } = await import(mioSource('shared/mio/config/context.ts'))
const { resolveMioConfigField, normalizeMioSize } = await import(mioSource('shared/mio/config/resolve.ts'))

/** 用固定对象建立一层，测试通过改动原对象验证重新读取。 */
function layer(config, parent) {
    return createMioConfigScope(() => config, parent)
}

/** 对照专项计划中的微信示例。 */
function buttonRoot() {
    return layer({
        size: 'medium', motion: 'full',
        platform: { mp: { size: 'small', motion: 'essential' } },
        button: { round: true, platform: { mp: { size: 'large' }, 'mp-weixin': { round: false } } }
    })
}

for (const [flags, target, category] of [
    [['APP', 'APP-IOS'], 'app-ios', 'app'],
    [['APP', 'APP-ANDROID'], 'app-android', 'app'],
    [['APP', 'APP-HARMONY'], 'app-harmony', 'app'],
    [['MP', 'MP-WEIXIN'], 'mp-weixin', 'mp'],
    [['WEB'], 'web', undefined],
    [[], undefined, undefined]
]) {
    test('Config 条件编译与平台回退 ' + (target ?? '未知目标'), async () => {
        const targets = new Set(flags)
        const { getMioConfigPlatform } = await import(mioSource('shared/mio/config/platform.ts', targets))
        const { resolveMioConfigField: resolve } = await import(mioSource('shared/mio/config/resolve.ts', targets))
        assert.equal(getMioConfigPlatform(), target)
        const platform = {}
        for (const key of ['app', 'mp', 'app-ios', 'app-android', 'app-harmony', 'web', 'mp-weixin']) {
            platform[key] = { size: 'large', color: key }
        }
        const scope = layer({ size: 'small', platform, button: { color: 'default', platform } })
        assert.equal(resolve(scope, 'button', 'color').value, target ?? 'default')
        assert.equal(resolve(scope, undefined, 'size').value, target ? 'large' : 'small')
        delete platform[target]
        assert.equal(resolve(scope, 'button', 'color').value, category ?? 'default')
        assert.equal(resolve(scope, 'button', 'size').value, category ? 'large' : 'small')
        delete platform[category]
        assert.equal(resolve(scope, 'button', 'color').value, 'default')
        assert.equal(resolve(scope, 'button', 'size').value, 'small')
    })
}

test('Config 微信与 Web 同一份配置，局部公共值先于父级组件值，撤销后逐级继承', () => {
    const app = buttonRoot()
    const local = { size: 'small' }
    const child = layer(local, app)
    const sibling = layer({}, app)
    const button = (scope, key, target = 'mp-weixin') => resolveMioConfigField(scope, 'button', key, target).value
    assert.equal(button(app, 'size', 'web'), 'medium')
    assert.equal(button(app, 'round', 'web'), true)
    assert.equal(button(app, 'size'), 'large')
    assert.equal(button(app, 'round'), false)
    assert.equal(resolveMioConfigField(app, undefined, 'motion', 'mp-weixin').value, 'essential')
    assert.equal(button(child, 'size'), 'small')
    assert.equal(button(child, 'round'), false)
    local.button = { size: 'medium' }
    assert.equal(button(child, 'size'), 'medium')
    local.button.platform = { mp: { size: 'large' }, 'mp-weixin': { size: 'small' } }
    assert.equal(button(child, 'size'), 'small')
    local.button.platform['mp-weixin'].size = undefined
    assert.equal(button(child, 'size'), 'large')
    delete local.button.platform.mp
    assert.equal(button(child, 'size'), 'medium')
    assert.equal(button(sibling, 'size'), 'large')
    local.button = undefined
    assert.equal(button(child, 'size'), 'small')
    local.size = undefined
    assert.deepEqual(resolveMioConfigField(layer(undefined, child), 'button', 'size', 'mp-weixin'), {
        value: 'large', source: { depth: 2, component: 'button', platform: 'mp' }
    })
})

test('Config 同层先查完组件的三档再查公共三档，组件专属字段不读根对象', () => {
    const local = {
        size: 'small', maxStretch: 99,
        platform: { app: { size: 'medium' }, 'app-ios': { size: 'large' } },
        switch: { size: 'small', platform: { app: { size: 'medium' }, 'app-ios': { size: 'large' } } }
    }
    const scope = layer(local, layer({ switch: { size: 'medium', maxStretch: 0 } }))
    for (const owner of [local.switch, local]) {
        for (const [platform, value] of [['app-ios', 'large'], ['app', 'medium'], [undefined, 'small']]) {
            const component = owner === local ? undefined : 'switch'
            assert.deepEqual(resolveMioConfigField(scope, 'switch', 'size', 'app-ios'), {
                value, source: { component, depth: 0, platform }
            })
            const target = platform ? owner.platform[platform] : owner
            target.size = undefined
        }
    }
    assert.equal(resolveMioConfigField(scope, 'switch', 'size', 'app-ios').value, 'medium')
    assert.equal(resolveMioConfigField(scope, 'switch', 'maxStretch').value, 0)
})

test('Config 无配置时不填默认值，读取命中后不再访问上层，保留所有合法假值', () => {
    assert.equal(resolveMioConfigField(undefined, 'button', 'size'), undefined)
    assert.equal(resolveMioConfigField(layer({}), undefined, 'theme'), undefined)
    const parent = createMioConfigScope(() => assert.fail('不应读取被覆盖的配置'))
    const scope = layer(Object.freeze({
        disabled: false, readonly: true, round: false, motion: 'essential', frameRate: 'system',
        switch: Object.freeze({ haptic: false, elastic: false, maxStretch: 0, uncheckedColor: '' })
    }), parent)
    for (const [field, value] of Object.entries({
        disabled: false, readonly: true, round: false, motion: 'essential', frameRate: 'system',
        haptic: false, elastic: false, maxStretch: 0, uncheckedColor: ''
    })) assert.equal(resolveMioConfigField(scope, 'switch', field).value, value)
})

test('Config 缺省尺寸继承，旧名与非法尺寸终止查找并回到 medium', () => {
    const local = { button: {} }
    const scope = layer(local, layer({ size: 'large' }))
    assert.equal(normalizeMioSize(undefined), undefined)
    for (const size of ['small', 'medium', 'large', undefined]) {
        local.button.size = size
        assert.equal(resolveMioConfigField(scope, 'button', 'size').value, size ?? 'large')
    }
    for (const size of ['default', 'unknown', '', 'xl', 48, 0, null, false]) {
        local.button.size = size
        const hit = resolveMioConfigField(scope, 'button', 'size')
        assert.equal(hit.value, 'medium')
        assert.equal(hit.source.depth, 0)
        assert.equal(local.button.size, size)
    }
    assert.equal(resolveMioConfigField(layer({ size: 'default' }, scope), 'avatar', 'size').value, 'medium')
})

test('Config 头像专属尺寸支持 xl 和正像素，公共层和其他组件仍限三档', () => {
    for (const component of ['avatar', 'avatarGroup']) {
        const size = config => resolveMioConfigField(layer(config, layer({ size: 'large' })), component, 'size', 'app-ios').value
        for (const value of ['xl', 52, 32.5]) {
            assert.equal(size({ [component]: { size: value } }), value)
            assert.equal(size({ [component]: { platform: { app: { size: value } } } }), value)
            assert.equal(size({ size: value }), 'medium')
            assert.equal(resolveMioConfigField(layer({ switch: { size: value } }), 'switch', 'size').value, 'medium')
        }
        for (const value of [0, -2, NaN, Infinity, '', 'default', '52']) assert.equal(size({ [component]: { size: value } }), 'medium')
        assert.equal(size({ [component]: { size: undefined } }), 'large')
    }
})

test('Config 主题按颜色跨平台和层级继承，缺省颜色不占位，结果不引用输入对象', () => {
    const app = layer({ theme: Object.freeze({ primary: 'blue', danger: 'red' }), platform: { mp: { theme: { danger: 'pink' } } } })
    const theme = { primary: 'green', success: '', warning: undefined }
    const child = layer({ theme, platform: {
        mp: { theme: { warning: 'orange', primary: 'gray' } },
        'mp-weixin': { theme: { primary: 'purple', danger: undefined } }
    } }, app)
    const hit = resolveMioConfigField(child, undefined, 'theme', 'mp-weixin')
    assert.deepEqual(hit.value, { primary: 'purple', success: '', warning: 'orange', danger: 'pink' })
    assert.deepEqual(hit.source.danger, { depth: 1, component: undefined, platform: 'mp' })
    assert.equal(hit.source.primary.platform, 'mp-weixin')
    assert.equal(hit.source.warning.platform, 'mp')
    hit.value.success = 'other'
    assert.equal(theme.success, '')
    assert.deepEqual(resolveMioConfigField(child, undefined, 'theme', 'web').value, { primary: 'green', success: '', danger: 'red' })
    assert.equal(resolveMioConfigField(layer({ theme: { primary: undefined } }), undefined, 'theme'), undefined)
})

test('Config 头像组只继承组内外观，局部覆盖不丢失上层其他外观', () => {
    const parent = layer({ avatarGroup: { gap: -8, avatarProps: { shape: 'rounded', radius: 5, borderWidth: 2 } } })
    let local = { avatarGroup: {
        gap: 0, avatarProps: { radius: 0, borderColor: '', size: 48 },
        platform: { web: { avatarProps: { borderWidth: 0, radius: undefined } } }
    } }
    const scope = createMioConfigScope(() => local, parent)
    const read = key => resolveMioConfigField(scope, 'avatarGroup', key, 'web')?.value
    assert.deepEqual(read('avatarProps'), { shape: 'rounded', radius: 0, borderWidth: 0, borderColor: '' })
    assert.equal(read('gap'), 0)
    local = undefined
    assert.deepEqual(read('avatarProps'), { shape: 'rounded', radius: 5, borderWidth: 2 })
    assert.equal(read('gap'), -8)
    assert.equal(resolveMioConfigField(scope, 'avatar', 'shape'), undefined)
})
