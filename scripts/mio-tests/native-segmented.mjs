import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, ref } from 'vue'
import { mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const { resolveNativeIcon, registerIconFamily } = await import(mioSource('components/mio-icon/index.ts'))
const nativePath = 'components/mio-segmented/parts/native-segmented.uvue'
const options = [
    { label: '', value: 'left', icon: 'mio:list' },
    { label: '第二项', value: 'center', disabled: true },
    { label: '', value: 'right', icon: 'grid' }
]

// 使用实际分段器的受控选中、分支切换和禁用判断。
async function segmented(t, slots = {}) {
    return mount(t, 'segmented', { options: options.map(row => ({ ...row })), useNative: true }, {
        onPageHide() {}, onPageShow() {}, useFormFactor: () => ({ events: ref(0) })
    }, slots)
}

test('原生分段器逐段显示图片或文字，禁用项和同值不提交，图文同段或插槽回退', async t => {
    const { state, props, events } = await segmented(t)
    assert.equal(state.nativeActive.value, true)
    assert.deepEqual(state.nativeIcons.value, [resolveNativeIcon('list'), '', resolveNativeIcon('grid')])
    for (const value of ['left', 'center', 'right', 'right']) state.onNativeSelect(value)
    assert.deepEqual(events, [['update:modelValue', 'right'], ['change', 'right']])
    props.options[0].label = '列表'
    await flush()
    assert.equal(state.nativeActive.value, false)
    state.onNativeSelect('left')
    assert.equal(events.length, 2)
    props.options[0].label = ''
    await flush()
    assert.equal(state.nativeActive.value, true)
    assert.equal(state.index.value, 2)
    props.vertical = true
    await flush()
    assert.equal(state.nativeActive.value, false)
    const slot = await segmented(t, { icon: () => [] })
    assert.equal(slot.state.nativeActive.value, false)
})

test('原生分段器识别新增字体，失效字形不重复挂载，更换图标或纯文字恢复原生', async t => {
    const { state, props } = await segmented(t)
    props.options[0].icon = 'segment-test:badge'
    await flush()
    assert.equal(state.nativeActive.value, false)
    registerIconFamily('segment-test', { fontFamily: 'Custom', iosFontName: 'Custom-Regular', glyphs: { badge: '\ue001' } })
    await flush()
    assert.equal(state.nativeActive.value, true)
    assert.equal(state.nativeIcons.value[0], JSON.stringify(['Custom-Regular', '\ue001']))
    state.nativeFailed.value = true
    props.options[1].label = '更新文字'
    await flush()
    assert.equal(state.nativeActive.value, false)
    props.options[0].icon = 'search'
    await flush()
    assert.equal(state.nativeActive.value, true)
    state.nativeFailed.value = true
    props.options = ['日', '周']
    await flush()
    assert.equal(state.nativeActive.value, true)
    assert.deepEqual(state.nativeIcons.value, ['', ''])
})

test('分段器原生优先，纵向或原生失败时按需回退玻璃，切换材质保留选中值', async t => {
    const { state, props, events } = await segmented(t)
    props.glass = { enabled: true }
    await flush()
    assert.equal(state.nativeActive.value, true)
    assert.equal(state.glassActive.value, false)
    state.onNativeSelect('right')
    for (const vertical of [true, false]) {
        props.vertical = vertical
        await flush()
        assert.equal(state.nativeActive.value, !vertical)
        assert.equal(state.glassActive.value, vertical)
    }
    state.nativeFailed.value = true
    await flush()
    assert.equal(state.nativeActive.value, false)
    assert.equal(state.glassActive.value, true)
    props.glass.enabled = false
    await flush()
    assert.equal(state.glassActive.value, false)
    assert.equal(state.index.value, 2)
    assert.deepEqual(events, [['update:modelValue', 'right'], ['change', 'right']])
})

test('自绘分段器只替换滑块材质，玻璃开关保留拖动位移，禁用时回到普通滑块', async t => {
    const { state, props, events } = await segmented(t)
    props.useNative = false
    state.groupEl.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0, width: 300, height: 32 }) }
    await flush()
    assert.equal(state.glassActive.value, false)
    function touch(x) {
        const p = { identifier: 1, clientX: x, clientY: 16 }
        return { touches: [p], changedTouches: [p], preventDefault() {} }
    }
    state.onTouchStart(touch(50))
    await flush()
    state.onFeedbackTouchMove(touch(95))
    assert.equal(state.ctx.dragOffset.value, 40)
    const position = state.pointerStyle.value
    props.glass = { enabled: true }
    await flush()
    assert.equal(state.glassActive.value, true)
    assert.deepEqual(state.pointerStyle.value, position)
    state.onFeedbackTouchMove(touch(125))
    assert.equal(state.ctx.dragOffset.value, 70)
    props.disabled = true
    await flush()
    assert.equal(state.glassActive.value, false)
    assert.equal(state.ctx.dragOffset.value, null)
    assert.deepEqual(events, [])
})

test('分段器玻璃仅限 iOS 26+，原生表面不接管按压交互', async t => {
    const file = mioSource('components/mio-segmented/mio-segmented.uvue')
    const surfaces = preprocess(file).match(/<glass-effect-view\b[^>]*>/g) ?? []
    assert.equal(surfaces.length, 1)
    assert.match(surfaces[0], /glass-style="regular"/)
    assert.match(surfaces[0], /:interactive="false"/)
    assert.match(surfaces[0], /:style="pointerStyle"/)
    for (const name of ['APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']) {
        const targets = new Set(name.startsWith('APP-') ? ['APP', name] : [name])
        assert.doesNotMatch(preprocess(file, targets), /<glass-effect-view\b/, name)
        // 隔离 Android 原生波纹和 Web 的主题监听，保留真实平台判断。
        const { state } = await mount(t, 'segmented', { options, useNative: true, glass: { enabled: true } }, {
            usePressFeedback: () => ({ cancel() {} }), useMioTheme: () => ({ isDark: false }),
            onPageHide() {}, onPageShow() {}, useFormFactor: () => ({ events: ref(0) })
        }, {}, targets)
        assert.equal(state.nativeActive.value, false, name)
        assert.equal(state.glassActive.value, false, name)
    }
    t.mock.method(uni, 'getDeviceInfo', () => ({ osVersion: '18.6' }))
    const { state, props } = await segmented(t)
    props.glass = { enabled: true }
    await flush()
    assert.equal(state.nativeActive.value, false)
    assert.equal(state.glassActive.value, false)
})

test('原生分段器首次挂载、接收、拒绝和改写时各同步一次最终快照', async t => {
    const model = ref('A')
    const selected = [], changes = []
    let select, respond
    const part = await loadComponent(mioSource(nativePath), {
        attachSegmented(_id, callback) { select = callback; return true },
        updateSegmented(_id, _labels, _icons, _values, _disabled, index) { selected.push(index) },
        detachSegmented() {}
    })
    part.render = () => h('view')
    // 让 Vue 调度真实的父子更新，捕捉父级拒绝时可能短暂发给系统的中间值。
    const source = await loadComponent(mioSource('components/mio-segmented/mio-segmented.uvue'), {
        useFormFactor: () => ({ events: ref(0) }), onPageHide() {}, onPageShow() {}
    })
    const control = { ...source, setup(props, context) {
        const state = source.setup(props, context)
        return () => h(part, {
            items: state.items.value, icons: state.nativeIcons.value, selected: state.index.value,
            disabled: state.effectiveDisabled.value, block: true, onSelect: state.onNativeSelect
        })
    } }
    mountConfigTree(t, () => h(control, {
        options: ['A', 'B', 'C'], useNative: true, modelValue: model.value,
        'onUpdate:modelValue': value => { model.value = respond(value) }, onChange: value => changes.push(value)
    }))
    await flush()
    assert.deepEqual(selected, [0])
    respond = value => value
    select('B')
    await flush()
    assert.deepEqual(selected, [0, 1])
    respond = () => model.value
    select('A')
    await flush()
    assert.deepEqual(selected, [0, 1, 1])
    respond = () => 'C'
    select('A')
    await flush()
    assert.deepEqual(selected, [0, 1, 1, 2])
    assert.deepEqual(changes, ['B', 'A', 'A'])
})

test('原生分段器桥接快照、字形失败与卸载后的迟到回调', async t => {
    const updates = [], detached = []
    let select, fail
    const icons = [resolveNativeIcon('list'), '', resolveNativeIcon('grid')]
    const { props, state, events, unmount } = await mount(t, nativePath, {
        items: options.map(row => ({ icon: '', disabled: false, ...row })), icons: [...icons],
        selected: 2, disabled: false, block: false
    }, {
        attachSegmented(_id, onSelect, measure, unavailable) {
            select = onSelect
            fail = unavailable
            measure(100, 32)
            return true
        },
        updateSegmented(_id, ...args) { updates.push(args) },
        detachSegmented(id) { detached.push(id) }
    })
    assert.deepEqual(updates, [[['list', '第二项', 'grid'], icons, ['left', 'center', 'right'], [1], 2, false]])
    assert.equal(state.hostStyle.value.width, '100px')
    props.items = [{ label: '', value: 'new', icon: 'search', disabled: false }]
    props.icons = [resolveNativeIcon('search')]
    props.selected = 0
    await flush()
    assert.equal(updates.length, 2)
    assert.deepEqual(updates[1], [['search'], props.icons, ['new'], [], 0, false])
    fail(icons[0])
    assert.deepEqual(events, [])
    fail(props.icons[0])
    assert.deepEqual(events, [['unavailable']])
    unmount()
    fail(props.icons[0])
    select('new')
    assert.deepEqual(events, [['unavailable']])
    assert.deepEqual(detached, [state.hostId])
})
