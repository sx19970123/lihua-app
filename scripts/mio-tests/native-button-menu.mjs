import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref, unref, watch } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { registerIconFamily, resolveNativeIcon } = await import(mioSource('components/mio-icon/index.ts'))
// 使用完整键路径区分不同层级以及同名的数字和字符串。
const path = (...keys) => JSON.stringify(keys)
const environment = { useMioTheme: () => ({ isDark: false }), onPageHide() {}, onPageShow() {} }
const menuFile = mioSource('components/mio-button-menu/mio-button-menu.uvue')

// 只替换平台环境，实际运行按钮菜单的分支判定、序列化与事件处理。
function menu(t, props = {}, targets) {
    return mount(t, 'button-menu', {
        text: '更多', useNative: true, menuOptions: [{ key: 1, label: '收藏' }], ...props
    }, environment, {}, targets)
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
    const source = await loadComponent(menuFile, environment)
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

test('按钮菜单在应用、嵌套 Provider 和实例间逐层撤销，原生与自绘共用最终值', async t => {
    const menu = await loadComponent(menuFile, environment)
    const app = ref({ button: { size: 'medium', platform: { 'app-ios': { size: 'large', round: true } } } })
    const outer = ref({ disabled: true, size: 'small' })
    const inner = ref({ button: { size: 'medium', round: false, disabled: false } })
    const options = [{ key: 1, label: '选项' }]
    const native = configNode(menu, { useNative: true, menuOptions: options })
    const fallback = configNode(menu, { menuOptions: options })
    mountConfigTree(t, () => h(Provider, { config: outer.value }, () =>
        h(Provider, { config: inner.value }, () => [native.render(), fallback.render()])), app)
    async function check(size, height, round, disabled) {
        await nextTick()
        const button = snapshot(native.state).button
        assert.deepEqual([button.height, button.round, button.disabled], [height, round, disabled])
        const { state } = fallback
        assert.deepEqual([state.size.value, state.round.value, state.blocked.value], [size, round, disabled])
    }
    for (const node of [native, fallback]) Object.assign(node.props, { size: 'large', round: true, disabled: true })
    await check('large', 52, true, true)
    for (const node of [native, fallback]) {
        for (const key of ['size', 'round', 'disabled']) delete node.props[key]
    }
    await check('medium', 44, false, false)
    inner.value = undefined
    await check('small', 32, true, true)
    outer.value = undefined
    await check('large', 52, true, false)
    app.value = undefined
    await check('medium', 44, false, false)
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

test('单改按钮内容与加载状态不重读菜单树，换项和原地改值仍同步到原生', async t => {
    let reads = 0
    const children = Array.from({ length: 50 }, (_, key) => ({
        key, get label() { reads++; return '第 ' + key + ' 集' }
    }))
    const { props, state, events } = await menu(t, { menuOptions: [{ key: 'list', label: '片单', children }] })
    const initial = snapshot(state)
    assert.ok(reads >= children.length)
    reads = 0
    for (const loading of [true, false]) {
        props.text = loading ? '读取中' : '我的"片单"\n已更新'
        props.loading = loading
        props.size = loading ? 'small' : 'large'
        await nextTick()
        const { button, levels } = snapshot(state)
        assert.equal(button.title, props.text)
        assert.equal(button.disabled, loading)
        assert.deepEqual(levels, initial.levels)
    }
    assert.equal(reads, 0)
    const list = props.menuOptions[0].children
    list[1].checked = true
    await nextTick()
    assert.equal(snapshot(state).levels[path('list')][0].items[1].checked, true)
    list[1] = { key: 1, label: '现在播放', data: 10 }
    await nextTick()
    assert.equal(snapshot(state).levels[path('list')][0].items[1].label, '现在播放')
    list[1] = { ...list[1], data: 20 }
    await nextTick()
    state.onNativeAction('select', path('list', 1))
    assert.deepEqual(events, [['select', list[1]]])
})

test('退回自绘时释放原生操作表，自绘菜单收起前不为更新的选项重建映射', async t => {
    let reads = 0
    const option = { key: 1, get label() { reads++; return '选项' } }
    const { state, props } = await menu(t, { menuOptions: [option] })
    const actions = state.nativeModel.value.actions
    props.useNative = false
    await nextTick()
    assert.equal(state.nativeModel.value, null)
    props.useNative = true
    await nextTick()
    assert.notEqual(state.nativeModel.value.actions, actions)
    state.activeMenu.value = {}
    await nextTick()
    reads = 0
    props.menuOptions = [option, { key: 2, label: '下一项' }]
    await nextTick()
    assert.equal(state.nativeModel.value, null)
    assert.equal(reads, 0)
    state.activeMenu.value = null
    await nextTick()
    assert.equal(state.nativeModel.value.actions.size, 2)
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

test('隐藏页替换原生宿主不挂载、不重复登记钩子，返回时读取新实例最新的配置', async t => {
    const hides = [], shows = [], calls = []
    const host = await loadComponent(mioSource(hostPath), {
        onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) },
        attachButtonMenu() { calls.push('attach'); return true },
        updateButtonMenu(id, value) { calls.push(value) },
        dismissButtonMenu() { calls.push('dismiss') }, detachButtonMenu() { calls.push('detach') }
    })
    const first = configNode(host, { payload: 'first', height: 44 })
    const later = configNode(host, { payload: 'later', height: 44 })
    const replace = ref(false)
    mountConfigTree(t, () => replace.value ? later.render() : first.render())
    hides[0]()
    replace.value = true
    await nextTick()
    later.props.payload = 'latest'
    // 同一轮更新内又被其他页面覆盖，不应短暂挂载。
    shows[0]()
    hides[0]()
    await nextTick()
    assert.deepEqual(calls, ['attach', 'first', 'dismiss', 'detach'])
    assert.deepEqual([hides.length, shows.length], [1, 1])
    shows[0]()
    await nextTick()
    assert.deepEqual(calls.slice(4), ['attach', 'latest'])
})

test('原生菜单无变化时跨页复用完整快照，离页后主动关闭原生仍释放操作表', async t => {
    let hide, show
    const { state, props } = await mount(t, 'button-menu', {
        useNative: true, menuOptions: [{ key: 1, label: '收藏' }]
    }, { ...environment, onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn } })
    const initial = state.nativeModel.value
    assert.ok(initial)
    // Vapor 在最后一个订阅者离开时会清掉依赖，未换源时显隐不能让快照失效。
    const invalidated = t.mock.fn()
    const stop = watch(state.nativeModel, () => {}, { onTrigger: invalidated })
    hide()
    await nextTick()
    show()
    await nextTick()
    stop()
    assert.equal(invalidated.mock.callCount(), 0)
    assert.equal(state.nativeModel.value, initial)
    hide()
    props.useNative = false
    await nextTick()
    assert.equal(state.nativeModel.value, null)
})

test('原生按钮离页期间不遍历选项，首次挂载重试恢复时只提交最后一份快照', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const hides = [], shows = [], calls = []
    const hooks = { onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) } }
    const host = await loadComponent(mioSource(hostPath), {
        ...hooks, attachButtonMenu() { calls.push('attach'); return calls.length > 1 },
        updateButtonMenu(id, data) { calls.push(JSON.parse(data).levels[path()][0].items[0].label) },
        dismissButtonMenu() { calls.push('dismiss') }, detachButtonMenu() { calls.push('detach') }
    })
    host.render = () => h('view')
    const source = await loadComponent(menuFile, { ...environment, ...hooks })
    const button = { ...source, setup(props, ctx) {
        const { nativeModel } = source.setup(props, ctx)
        return () => nativeModel.value && h(host, { payload: nativeModel.value.payload, height: nativeModel.value.height })
    } }
    let reads = 0
    const list = index => [{ key: 1, get label() { reads++; return '结果' + index } }]
    const options = ref(list(0))
    mountConfigTree(t, () => h(button, { useNative: true, menuOptions: options.value }))
    assert.deepEqual(calls, ['attach'])
    hides.forEach(fn => fn())
    reads = 0
    for (let i = 1; i <= 3; i++) {
        options.value = list(i)
        await nextTick()
    }
    t.mock.timers.tick(500)
    assert.equal(reads, 0)
    assert.deepEqual(calls, ['attach'])
    shows.forEach(fn => fn())
    await nextTick()
    assert.deepEqual(calls, ['attach', 'attach', '结果3'])
    hides.forEach(fn => fn())
    reads = 0
    options.value[0].checked = true
    options.value[0] = list(4)[0]
    await nextTick()
    assert.equal(reads, 0)
    shows.forEach(fn => fn())
    await nextTick()
    assert.deepEqual(calls.slice(3), ['dismiss', '结果4'])
    // 隐藏时换成系统无法显示的混排列表，恢复只卸载旧宿主，不提交过期配置。
    hides.forEach(fn => fn())
    options.value.push({ key: 'pending', loading: true })
    await nextTick()
    assert.deepEqual(calls.slice(5), ['dismiss'])
    shows.forEach(fn => fn())
    await nextTick()
    assert.deepEqual(calls.slice(5), ['dismiss', 'detach'])
})

test('隐藏时暂停挂载重试和配置提交，返回后只提交最后一次变化', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const calls = []
    let hide, show
    const { props, events, unmount } = await mount(t, hostPath, { payload: 'first', height: 44 }, {
        attachButtonMenu() { calls.push('attach'); return calls.length > 1 },
        updateButtonMenu(id, payload) { calls.push(payload) },
        dismissButtonMenu() { calls.push('dismiss') }, detachButtonMenu() { calls.push('detach') },
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    hide()
    props.payload = 'second'
    await nextTick()
    t.mock.timers.tick(500)
    assert.deepEqual(calls, ['attach'])
    show()
    await nextTick()
    assert.deepEqual(calls, ['attach', 'attach', 'second'])
    hide()
    for (const value of ['third', 'fourth']) {
        props.payload = value
        await nextTick()
    }
    assert.deepEqual(calls, ['attach', 'attach', 'second', 'dismiss'])
    show()
    await nextTick()
    hide()
    show()
    unmount()
    assert.deepEqual(calls, ['attach', 'attach', 'second', 'dismiss', 'fourth', 'dismiss', 'detach'])
    assert.deepEqual(events, [])
})

test('原生更新失败后只回退一次，排队的操作和后续配置不再穿过失效宿主', async t => {
    const updates = []
    let send
    const { props, events, unmount } = await mount(t, hostPath, { payload: 'first', height: 44 }, {
        attachButtonMenu(id, action) { send = action; return true },
        updateButtonMenu(id, payload) { updates.push(payload); throw new Error('不可用') },
        onPageHide() {}, onPageShow() {}, dismissButtonMenu() {}, detachButtonMenu() {}
    })
    send('select', path(1))
    send('unavailable', '')
    props.payload = 'new'
    await nextTick()
    unmount()
    assert.deepEqual(updates, ['first'])
    assert.deepEqual(events, [['unavailable']])
})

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

test('按钮菜单示例清空再恢复保留勾选，共享片单可原地重试，离页时停止加载', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let hide
    const { state, unmount } = await mount(t, 'pages/component/button-menu.uvue', {}, {
        supportsGlass: () => false, isIOSAtLeast: () => false, onPageHide(fn) { hide = fn }
    })
    const group = () => state.browseOptions.value[1].children.at(-1)
    const rows = () => group().children
    state.selectPlaylist(state.playlistOptions.value[1])
    state.empty.value = true
    assert.deepEqual(state.playlistOptions.value, [])
    state.empty.value = false
    assert.equal(state.playlistOptions.value[1].checked, true)
    state.failFirst.value = true
    await nextTick()
    state.expandSource(group())
    t.mock.timers.tick(400)
    state.expandSource(group())
    t.mock.timers.tick(600)
    const retry = rows()[0]
    assert.equal(retry.closeOnSelect, false)
    assert.match(retry.label, /重试/)
    state.selectBrowse(retry)
    assert.equal(rows()[0].loading, true)
    assert.equal(state.source.value, '全部番剧')
    t.mock.timers.tick(1000)
    assert.ok(rows().length > 1)
    state.selectBrowse(rows()[1])
    assert.equal(rows()[1].checked, true)
    state.selectBrowse(state.browseOptions.value[1].children[0])
    state.failFirst.value = false
    await nextTick()
    for (const stop of [hide, unmount]) {
        state.expandSource(group())
        stop()
        t.mock.timers.tick(1200)
        assert.equal(state.shared.value, null)
    }
})
