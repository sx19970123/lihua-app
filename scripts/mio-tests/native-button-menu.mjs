import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, unref } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { registerIconFamily, resolveNativeIcon } = await import(mioSource('components/mio-icon/index.ts'))
// 使用完整键路径区分不同层级以及同名的数字和字符串。
const path = (...keys) => JSON.stringify(keys)

// 只替换平台环境，实际运行按钮菜单的分支判定、序列化与事件处理。
function menu(t, props = {}, targets) {
    return mount(t, 'button-menu', {
        text: '更多', useNative: true, menuOptions: [{ key: 1, label: '收藏' }], ...props
    }, { useMioTheme: () => ({ isDark: false }) }, {}, targets)
}

// 只检查实际提交给 UTS 的字段，避免读取业务对象掩盖映射问题。
function snapshot(state) {
    assert.equal(state.nativeActive.value, true)
    return JSON.parse(state.nativeModel.value.payload)
}

test('按钮菜单只在显式开启的 iOS 26+ 上优先使用系统控件，玻璃参数不改变原生配置', async t => {
    for (const name of ['APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']) {
        const targets = new Set(name.startsWith('APP-') ? ['APP', name] : [name])
        const { state } = await menu(t, {}, targets)
        assert.equal(unref(state.nativeActive), false, name)
    }
    const os = t.mock.method(uni, 'getDeviceInfo', () => ({ osVersion: '18.6' }))
    assert.equal((await menu(t)).state.nativeActive.value, false)
    os.mock.mockImplementation(() => ({ osVersion: '26.0' }))
    const { state, props, events } = await menu(t, { useNative: false })
    assert.equal(state.nativeActive.value, false)
    props.useNative = true
    await nextTick()
    const initial = snapshot(state)
    assert.equal(initial.button.appearance, 'prominent')
    props.size = 'medium'
    await nextTick()
    assert.equal(snapshot(state).button.iconSize, 18)
    assert.deepEqual(snapshot(state), initial)
    props.glass = { enabled: true, tintColor: '#123456', interactive: false }
    await nextTick()
    assert.deepEqual(snapshot(state), initial)
    props.type = 'secondary'
    await nextTick()
    assert.equal(snapshot(state).button.appearance, 'glass')
    props.variant = 'text'
    await nextTick()
    assert.equal(snapshot(state).button.appearance, 'plain')
    state.onUnavailable()
    await nextTick()
    assert.equal(state.nativeActive.value, false)
    state.onNativeAction('select', path(1))
    assert.deepEqual(events, [])
    assert.equal(props.glass.tintColor, '#123456')
    props.useNative = false
    await nextTick()
    props.useNative = true
    await nextTick()
    assert.equal(state.nativeActive.value, true)
})

test('原生按钮菜单的三档图文间距与普通按钮一致', async t => {
    const { state, props } = await menu(t, { text: '收藏', icon: 'star' })
    for (const size of ['small', 'medium', 'large']) {
        props.size = size
        await nextTick()
        assert.equal(snapshot(state).button.gap, 4)
    }
})

test('原生和回退菜单共用 Button 配置，显式 false、打开中禁用与加载恢复各自生效', async t => {
    const source = await loadComponent(mioSource('components/mio-button-menu/mio-button-menu.uvue'), {
        useMioTheme: () => ({ isDark: false })
    })
    const options = [{ key: 1, label: '选择' }]
    const defaults = reactive({ button: { color: 'success', round: true, disabled: true, size: 'large' } })
    const native = configNode(source, { text: '确认', menuOptions: options, useNative: true, icon: 'star' })
    const fallback = configNode(source, { text: '确认', menuOptions: options })
    mountConfigTree(t, () => h(Provider, { config: defaults }, () => [native.render(), fallback.render()]))
    const original = snapshot(native.state).button
    assert.deepEqual([original.height, original.round, original.disabled], [52, true, true])
    assert.deepEqual([fallback.state.size.value, fallback.state.color.value, fallback.state.round.value,
        fallback.state.blocked.value], ['large', 'success', true, true])
    const open = t.mock.fn(), close = t.mock.fn()
    const show = () => fallback.state.show(open, close)
    show()
    native.state.onNativeAction('select', path(1))
    assert.equal(open.mock.callCount(), 0)
    assert.deepEqual(native.events, [])
    for (const item of [native, fallback]) {
        Object.assign(item.props, { size: 'small', disabled: false, round: false, color: 'danger' })
    }
    await nextTick()
    const changed = snapshot(native.state).button
    assert.deepEqual([changed.height, changed.round, changed.disabled], [32, false, false])
    assert.notEqual(changed.tint, original.tint)
    assert.deepEqual([fallback.state.size.value, fallback.state.color.value, fallback.state.round.value,
        fallback.state.disabled.value], ['small', 'danger', false, false])
    show()
    assert.equal(open.mock.callCount(), 1)
    for (const item of [native, fallback]) item.props.loading = true
    await nextTick()
    assert.equal(close.mock.callCount(), 1)
    assert.equal(fallback.state.disabled.value, false)
    assert.equal(fallback.state.blocked.value, true)
    assert.deepEqual(snapshot(native.state).button, { ...changed, loading: true, disabled: true })
    fallback.state.onSelect(options[0])
    assert.deepEqual(fallback.events, [])
    for (const item of [native, fallback]) {
        for (const key of ['size', 'round', 'loading', 'color', 'disabled']) delete item.props[key]
    }
    defaults.button.disabled = false
    await nextTick()
    assert.deepEqual(snapshot(native.state).button, { ...original, disabled: false })
    show()
    defaults.button.disabled = true
    await nextTick()
    assert.equal(close.mock.callCount(), 2)
    assert.deepEqual(snapshot(native.state).button, original)
})

test('原生按钮和菜单使用同一套字形，无法表达的样式或缺失的图标自动回退', async t => {
    registerIconFamily('test-menu', { fontFamily: 'Demo', iosFontName: 'Demo-Regular', glyphs: { play: '▶' } })
    const { state, props } = await menu(t, {
        text: '', icon: 'test-menu:play', ariaLabel: '播放设置',
        menuOptions: [{ key: 'icon', label: '播放', icon: 'test-menu:play' }]
    })
    const { button, levels } = snapshot(state)
    assert.equal(button.voice, '播放设置')
    assert.deepEqual(JSON.parse(button.icon), ['Demo-Regular', '▶'])
    assert.equal(levels[path()][0].items[0].icon, button.icon)
    props.variant = 'dashed'
    await nextTick()
    assert.equal(state.nativeActive.value, false)
    props.variant = 'solid'
    props.icon = 'settings'
    await nextTick()
    assert.equal(snapshot(state).button.icon, resolveNativeIcon('settings'))
    props.menuOptions[0].icon = 'test-menu:missing'
    await nextTick()
    assert.equal(state.nativeActive.value, false)
})

test('禁用、加载、删除和空组选项不能提交迟到的原生操作', async t => {
    const { state, props, events } = await menu(t)
    for (const key of ['disabled', 'loading']) {
        props[key] = true
        await nextTick()
        assert.equal(snapshot(state).button.disabled, true)
        assert.equal(snapshot(state).button.loading, key === 'loading')
        state.onNativeAction('select', path(1))
        props[key] = false
    }
    props.menuOptions[0].disabled = true
    await nextTick()
    assert.equal(snapshot(state).levels[path()][0].items[0].disabled, true)
    state.onNativeAction('select', path(1))
    props.menuOptions = [{ key: 2, label: '删除', danger: true }]
    await nextTick()
    assert.equal(snapshot(state).levels[path()][0].items[0].danger, true)
    state.onNativeAction('select', path(1))
    props.menuOptions = [{ options: [] }]
    await nextTick()
    assert.equal(state.blocked.value, true)
    state.onNativeAction('select', path(2))
    assert.deepEqual(events, [])
})

test('横向快捷项、显式分组和 divider 共用选项路径，连续勾选只跟随外部状态', async t => {
    const { state, props, events } = await menu(t, { menuOptions: [
        { direction: 'horizontal', options: [
            { key: 1, icon: 'list', closeOnSelect: false }, { key: 'grid', icon: 'grid', checked: true }
        ] },
        { key: '1', label: '新番', divider: true },
        { key: 'recent', label: '最近观看' },
        { options: [] },
        { direction: 'horizontal', options: [
            { key: 'star', icon: 'star', label: '收藏' }, { key: 'bell', icon: 'bell', label: '提醒' }
        ] }
    ] })
    const groups = () => snapshot(state).levels[path()]
    assert.deepEqual(groups().map(group => group.size), ['small', 'large', 'large', 'medium'])
    const [list, grid] = groups()[0].items
    assert.equal(list.keep, true)
    assert.equal(grid.checked, true)
    assert.notEqual(list.id, groups()[1].items[0].id)
    state.onNativeAction('select', list.id)
    assert.deepEqual(events, [['select', { ...props.menuOptions[0].options[0], label: '' }]])
    assert.equal(groups()[0].items[0].checked, false)
    props.menuOptions[0].options[0].checked = true
    props.menuOptions[0].options.reverse()
    await nextTick()
    assert.equal(groups()[0].items[1].id, list.id)
    assert.equal(groups()[0].items[1].checked, true)
    state.onNativeAction('select', path('1'))
    assert.deepEqual(events[1], ['select', props.menuOptions[1]])
    props.menuOptions = [
        { direction: 'horizontal', options: Array.from({ length: 5 }, (_, key) => ({ key, icon: 'star' })) },
        { direction: 'horizontal', options: Array.from({ length: 4 }, (_, key) => ({ key: key + 5, label: String(key), icon: 'list' })) }
    ]
    await nextTick()
    assert.deepEqual(groups().map(group => group.items.length), [3, 2, 2, 2])
    assert.deepEqual(groups().flatMap(group => group.items.map(item => item.id)), Array.from({ length: 9 }, (_, i) => path(i)))
})

test('异步三级菜单按完整路径找回最新选项，重名、移除、父级禁用均不误选', async t => {
    const key = '共享/["片单"]'
    const { state, props, events } = await menu(t, { menuOptions: [
        { key: 'local', label: '本地', children: [{ key: 0, label: '本地片单' }] },
        { key: 'cloud', label: '云端', children: [
            { key, label: '共享', children: [{ key: 'pending', loading: true }] }
        ] }
    ] })
    const branch = props.menuOptions[1].children[0]
    const parent = path('cloud', key)
    const leaf = path('cloud', key, 0)
    assert.deepEqual(snapshot(state).levels[parent], [])
    state.onNativeAction('select', parent)
    state.onNativeAction('select', path('cloud', key, 'pending'))
    assert.deepEqual(events, [])
    state.onNativeAction('expand', parent)
    assert.deepEqual(events, [['expand', branch]])
    branch.children = [{ key: 0, label: '好友推荐' }]
    await nextTick()
    assert.equal(snapshot(state).levels[parent][0].items[0].id, leaf)
    branch.children = [{ key: 0, label: '周末补番', metadata: { note: '仅业务层可见' } }]
    await nextTick()
    assert.ok(!state.nativeModel.value.payload.includes('仅业务层可见'))
    state.onNativeAction('expand', leaf)
    state.onNativeAction('select', leaf)
    state.onNativeAction('select', path('local', 0))
    assert.deepEqual(events.slice(1), [['select', branch.children[0]], ['select', props.menuOptions[0].children[0]]])
    props.menuOptions[1].disabled = true
    await nextTick()
    state.onNativeAction('expand', parent)
    state.onNativeAction('select', leaf)
    props.menuOptions.splice(1)
    await nextTick()
    state.onNativeAction('select', leaf)
    assert.equal(events.length, 3)
})

test('需要保留加载文案或同时显示其他行时整组回退，数据就绪后恢复系统菜单', async t => {
    const { state, props } = await menu(t, { menuOptions: [
        { key: 'cloud', label: '云端', children: [{ key: 'loading', loading: true, label: '正在读取' }] }
    ] })
    assert.equal(state.nativeActive.value, false)
    const branch = props.menuOptions[0]
    branch.children = [{ key: 'loading', loading: true }, { key: 'other', label: '其他' }]
    await nextTick()
    assert.equal(state.nativeActive.value, false)
    branch.children.shift()
    await nextTick()
    assert.equal(snapshot(state).levels[path('cloud')][0].items[0].label, '其他')
})

test('同层键重复、非有限键和循环子菜单回退，兄弟共用一份选项仍可独立操作', async t => {
    const { state, props, events } = await menu(t)
    const children = [{ key: 'a', label: '影片' }]
    const cycle = [{ key: 'loop', label: '循环' }]
    cycle[0].children = cycle
    for (const options of [[...children, ...children], [{ key: NaN, label: '无效' }], cycle]) {
        props.menuOptions = options
        await nextTick()
        assert.equal(state.nativeActive.value, false)
    }
    props.menuOptions = [{ key: 1, label: '列表', children }, { key: 2, label: '推荐', children }]
    await nextTick()
    assert.equal(state.nativeActive.value, true)
    for (const key of [1, 2]) state.onNativeAction('select', path(key, 'a'))
    assert.deepEqual(events, [['select', children[0]], ['select', children[0]]])
})

test('勾选的父级入口保留自绘勾选，空菜单更新为加载占位后可点击', async t => {
    const { state, props } = await menu(t, { menuOptions: [] })
    assert.equal(snapshot(state).button.disabled, true)
    props.menuOptions = [{ key: 'waiting', loading: true }]
    await nextTick()
    assert.equal(snapshot(state).button.disabled, false)
    props.menuOptions = [{ key: 'branch', label: '片单', checked: true, children: [{ key: 1, label: '本季' }] }]
    await nextTick()
    assert.equal(state.nativeActive.value, false)
})

const hostPath = 'components/mio-button-menu/parts/native-button-menu.uvue'

// 在 UTS 边界记录原生宿主的挂载、刷新和释放顺序。
test('原生宿主在重试后应用最新配置，原生测宽不重复刷新，卸载后丢弃旧回调', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const calls = []
    let action, measure, hide, show
    const { state, events, props, unmount } = await mount(t, hostPath, { payload: 'first', height: 44 }, {
        attachButtonMenu(id, send, report) {
            action = send
            measure = report
            calls.push('attach')
            return calls.length > 1
        },
        updateButtonMenu(id, data) { calls.push(data) },
        dismissButtonMenu() { calls.push('dismiss') },
        detachButtonMenu() { calls.push('detach') },
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    props.payload = 'latest'
    await nextTick()
    t.mock.timers.tick(100)
    assert.deepEqual(calls, ['attach', 'attach', 'latest'])
    action('select', path(0))
    measure(102)
    measure(NaN)
    assert.equal(state.hostStyle.value.width, '100%')
    assert.equal(state.hostStyle.value.maxWidth, '102px')
    props.block = true
    await nextTick()
    assert.equal(state.hostStyle.value.width, '100%')
    assert.equal(state.hostStyle.value.maxWidth, undefined)
    measure(840)
    assert.equal(state.hostStyle.value.maxWidth, undefined)
    props.block = false
    await nextTick()
    assert.equal(state.hostStyle.value.maxWidth, '840px')
    assert.equal(calls.length, 3)
    props.payload = 'updated'
    await nextTick()
    hide()
    action('select', path(1))
    action('expand', path('cloud'))
    assert.deepEqual(events, [['action', 'select', path(0)]])
    show()
    action('expand', path('cloud'))
    hide()
    // 页面隐藏后仍要处理失效通知，恢复时才能展示跨端实现。
    action('unavailable', '')
    unmount()
    action('select', path(2))
    action('unavailable', '')
    assert.deepEqual(events, [['action', 'select', path(0)], ['action', 'expand', path('cloud')], ['unavailable']])
    assert.deepEqual(calls, ['attach', 'attach', 'latest', 'updated', 'dismiss', 'dismiss', 'detach'])
})

test('宿主持续不可用时只回退一次，提前卸载会停止重试', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    for (const early of [true, false]) {
        let attempts = 0
        const { events, unmount } = await mount(t, hostPath, { payload: 'data', height: 40 }, {
            attachButtonMenu() { attempts++; return false }, onPageHide() {}, onPageShow() {},
            updateButtonMenu: assert.fail, dismissButtonMenu: assert.fail, detachButtonMenu: assert.fail
        })
        if (early) unmount()
        for (let i = 0; i < 15; i++) t.mock.timers.tick(100)
        if (early) assert.equal(attempts, 1)
        else assert.ok(attempts > 1 && attempts < 15)
        assert.deepEqual(events, early ? [] : [['unavailable']])
    }
})

test('长按与按钮使用同一份原生分组和选项映射，长按不需要按钮外观数据', async t => {
    const { buildNativeMenu, nativeSelection } = await import(mioSource('components/mio-menu/native.ts'))
    const options = [
        { direction: 'horizontal', options: [{ key: 'a', icon: 'star' }, { key: 'b', icon: 'bell' }] },
        { key: 'a1', label: '更多', children: [{ key: 1, label: '第一项' }] }
    ]
    const { state } = await menu(t, { menuOptions: options })
    const model = buildNativeMenu(options)
    assert.deepEqual(JSON.parse(model.payload), { levels: snapshot(state).levels })
    assert.equal(nativeSelection(model, 'select', path('a1')), null)
    assert.equal(nativeSelection(model, 'expand', path('a1')), options[1])
    assert.equal(nativeSelection(model, 'select', path('a1', 1)), options[1].children[0])
})
