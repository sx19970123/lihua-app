import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { ref } from 'vue'
import { mioSource, mount } from './runtime.mjs'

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
        useFormFactor: () => ({ events: ref(0) })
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
