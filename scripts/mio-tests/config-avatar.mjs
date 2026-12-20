import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, createRenderer, h, nextTick, reactive, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, preprocess } from './runtime.mjs'

const { createMio } = await import(mioSource('shared/mio/config/index.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const createMotion = () => createMotionEngine({ driver: 'script' })
const Avatar = await loadComponent(mioSource('components/mio-avatar/mio-avatar.uvue'), {
    createMotion, useMioTheme: () => ({ isDark: false })
})
const Group = await loadComponent(mioSource('components/mio-avatar-group/mio-avatar-group.uvue'), {
    createMotion, onPageHide() {}, onPageShow() {}, onPageScroll() {}, onResize() {},
    readOverlayArea: () => ({ left: 8, top: 8, width: 375, height: 748 })
})

function appearance({ state }) {
    return [state.resolvedSize.value, state.visibleRadius.value, state.resolvedBorderWidth.value,
        state.config.borderColor.value]
}

test('Avatar 专属尺寸、颜色和平台半径可独立撤销，显式形状不受继承半径影响', async t => {
    const defaults = reactive({ motion: 'essential', size: 'large', avatar: { size: 'xl', radius: 8,
        platform: { app: { shape: 'square' }, 'app-ios': { radius: 5 } },
        borderWidth: 2, borderColor: 'primary', background: 'purple', color: 'success' } })
    const a = configNode(Avatar)
    mountConfigTree(t, a.render, defaults)
    assert.deepEqual(appearance(a), [96, 5, 2, 'primary'])
    defaults.avatar.platform['app-ios'].radius = undefined
    await nextTick()
    assert.deepEqual(appearance(a), [96, 0, 2, 'primary'])
    defaults.avatar.platform = undefined
    defaults.avatar.size = 42
    await nextTick()
    assert.deepEqual(appearance(a), [42, 8, 2, 'primary'])
    Object.assign(a.props, { shape: 'circle', borderWidth: 0, borderColor: '', background: '', color: '' })
    await nextTick()
    assert.deepEqual(appearance(a), [42, 21, 0, ''])
    assert.deepEqual([a.state.config.background.value, a.state.config.color.value], ['', ''])
    a.props.radius = 0
    defaults.avatar.size = undefined
    await nextTick()
    assert.deepEqual(appearance(a), [80, 0, 0, ''])
    for (const key in a.props) delete a.props[key]
    await nextTick()
    assert.deepEqual(appearance(a), [80, 8, 2, 'primary'])
    assert.deepEqual([a.state.config.background.value, a.state.config.color.value], ['purple', 'success'])
})

test('AvatarGroup 插槽中组专属外观逐项继承，就近 Provider、显式组属性和单项属性依次覆盖', async t => {
    const app = reactive({ motion: 'essential', avatar: { size: 'xl', shape: 'circle', radius: 3, borderColor: 'warning' },
        avatarGroup: { size: 52, gap: 0, avatarProps: { shape: 'rounded', borderWidth: 4 } } })
    const inner = ref({ avatar: { shape: 'square', borderWidth: 0 } })
    const a = configNode(Avatar), b = configNode(Avatar), single = configNode(Avatar)
    const group = configNode(Group, {}, () => [a.render(), h(Provider, { config: inner.value }, b.render)])
    mountConfigTree(t, () => h('view', [group.render(), single.render()]), app)
    assert.deepEqual(appearance(single), [96, 3, 0, 'warning'])
    assert.deepEqual(appearance(a), [52, 15, 4, 'warning'])
    assert.deepEqual(appearance(b), [52, 0, 0, 'warning'])
    assert.deepEqual(a.state.groupMargin.value, {})
    app.avatarGroup.avatarProps.radius = 7
    app.avatarGroup.gap = -12
    await nextTick()
    assert.deepEqual(appearance(a), [52, 7, 4, 'warning'])
    assert.deepEqual(appearance(b), [52, 0, 0, 'warning'])
    assert.equal(a.state.groupMargin.value.marginLeft, '-6px')
    group.props.avatarProps = { shape: 'circle', borderColor: '' }
    Object.assign(a.props, { size: 36, shape: 'square', borderWidth: 0 })
    await nextTick()
    assert.deepEqual(appearance(a), [36, 0, 0, ''])
    assert.deepEqual(appearance(b), [52, 26, 0, ''])
    inner.value = undefined
    group.props.avatarProps = undefined
    await nextTick()
    assert.deepEqual(appearance(b), [52, 7, 4, 'warning'])
    app.avatarGroup = undefined
    await nextTick()
    assert.deepEqual(appearance(b), [64, 3, 2, 'warning'])
    assert.deepEqual(appearance(single), [96, 3, 0, 'warning'])
})

test('AvatarGroup 数据布局消费尺寸、间距和叠放顺序，撤销配置后恢复自动尺寸', async t => {
    const items = Array.from({ length: 12 }, (_, key) => ({ key }))
    const options = ref({ motion: 'essential', avatarGroup: { size: 'xl', gap: 0, stackOrder: 'left' } })
    const group = configNode(Group, { items, max: 5, expandable: true })
    mountConfigTree(t, group.render, options)
    const { ctx } = group.state
    ctx.width.value = 264
    const geometry = () => [ctx.layout.value.diameter, ctx.layout.value.pitch, ctx.defaults.size.value]
    await nextTick()
    assert.deepEqual(geometry(), [96, 96, 96])
    options.value.avatarGroup = { size: 52, gap: -10, stackOrder: 'left' }
    await nextTick()
    assert.deepEqual(geometry(), [52, 42, 52])
    const leftTop = () => ctx.layout.value.cells[0].layer > ctx.layout.value.cells[1].layer
    assert.equal(leftTop(), true)
    group.props.stackOrder = 'right'
    group.props.gap = 0
    await nextTick()
    assert.equal(leftTop(), false)
    assert.deepEqual(geometry(), [52, 52, 52])
    options.value = { avatar: { size: 'xl' } }
    await nextTick()
    assert.deepEqual(geometry(), [64, 64, 64])
    group.props.gap = undefined
    await nextTick()
    assert.equal(ctx.defaults.size.value, 39)
    options.value.size = 'medium'
    await nextTick()
    assert.equal(ctx.defaults.size.value, 64)
})

test('AvatarGroup 默认计数跟随头像前景和配置撤销，保留计数字号和行高', async t => {
    // 挂载两份真实模板，覆盖组的默认计数插槽和 Avatar 实际写入的背景。
    let group
    function view(component, name) {
        const file = mioSource(`components/mio-${name}/mio-${name}.uvue`)
        const { descriptor } = parse(preprocess(file))
        const render = compile(descriptor.template.content, { isCustomElement: tag => tag !== 'mio-avatar' })
        return { ...component, render, setup(props, context) {
            const state = component.setup(props, context)
            if (component === Group) group = state.ctx
            return { ...state }
        } }
    }
    const nodes = []
    const renderer = createRenderer({
        createElement() { const node = {}; nodes.push(node); return node },
        createText: () => ({}), createComment: () => ({}), remove() {},
        insert(node, parent) { node.parent = parent },
        parentNode: node => node.parent, nextSibling: () => null,
        setText() {}, setElementText(node, value) { node.text = value },
        patchProp(node, key, _, value) { node[key] = value }
    })
    const options = reactive({})
    const app = renderer.createApp(view(Group, 'avatar-group'), {
        items: [{ key: 1, text: 'A' }, { key: 2 }, { key: 3 }], max: 2
    })
    app.component('mio-avatar', view(Avatar, 'avatar'))
    app.use(createMio(options))
    app.mount({})
    t.after(() => app.unmount())
    group.width.value = 264
    await nextTick()
    const count = nodes.find(node => node.text === '+2')
    const member = nodes.find(node => node.text === 'A')
    let frame = count.parent
    while (frame.class !== 'mio-avatar-frame') frame = frame.parent
    const check = (background, color) => {
        assert.equal(frame.style.backgroundColor, background)
        assert.deepEqual(count.style, { fontSize: '21px', lineHeight: '26px', color })
        assert.equal(member.style.color ?? 'var(--mio-secondary-color)', color)
    }
    check(undefined, 'var(--mio-secondary-color)')
    options.avatar = { background: '#505457' }
    await nextTick()
    check('#505457', '#ffffff')
    options.avatar.color = '#ffff00'
    await nextTick()
    check('#505457', '#ffff00')
    delete options.avatar
    await nextTick()
    check(undefined, 'var(--mio-secondary-color)')
})

test('Avatar 切换必要动效时结束圆角和内容动画，头像组独立响应组动效', async t => {
    const playback = { state: 'running', finish() { this.state = 'finished' } }
    const Animated = await loadComponent(mioSource('components/mio-avatar/mio-avatar.uvue'), {
        useMioTheme: () => ({ isDark: false }),
        createMotion: () => ({ fromTo: () => playback, dispose() {} })
    })
    const a = configNode(Animated, { text: '林' })
    const group = configNode(Group, {}, a.render)
    const options = reactive({ avatar: { shape: 'circle' }, avatarGroup: { motion: 'full' } })
    mountConfigTree(t, group.render, options)
    const { state } = a
    const { motion, ctx } = group.state
    const settle = t.mock.method(motion, 'settle')
    state.contentEl.value = {}
    a.props.text = ''
    options.avatar.shape = 'square'
    await nextTick()
    assert.equal(state.visibleRadius.value, 32)
    assert.equal(playback.state, 'running')
    options.motion = 'essential'
    await nextTick()
    assert.equal(state.visibleRadius.value, 0)
    assert.equal(playback.state, 'finished')
    assert.equal(ctx.essential.value, false)
    assert.equal(settle.mock.callCount(), 0)
    delete options.avatarGroup.motion
    await nextTick()
    assert.equal(ctx.essential.value, true)
    assert.equal(settle.mock.callCount(), 1)
    options.motion = undefined
    options.avatar.shape = 'circle'
    await nextTick()
    assert.equal(state.visibleRadius.value, 0)
    assert.equal(ctx.essential.value, false)
})

test('AvatarGroup 名片打开期间切换动效，锚点与头像同步恢复，不更换选中项', async t => {
    const options = reactive({ motion: 'essential' })
    const group = configNode(Group, { size: 48, items: [{ key: 'a' }] }, { detail: () => null })
    mountConfigTree(t, group.render, options)
    const { ctx, popover, click } = group.state
    let panel
    const detach = popover.attach({
        openAt(request) { panel = request; return true }, refresh() {},
        close() { panel.onClose(); panel.onClosed() }
    })
    t.after(detach)
    ctx.viewport.value = { getBoundingClientRectAsync: async () => ({ left: 8, top: 60, width: 264, height: 48 }) }
    ctx.width.value = 264
    await nextTick()
    const cell = ctx.rows.value[0]
    ctx.nodes.value = [{ getAttribute: () => ctx.nodeId(cell), isConnected: true, style: { setProperty() {} } }]
    click(cell)
    for (const motion of ['essential', 'full', 'essential']) {
        options.motion = motion
        await nextTick()
        assert.equal(ctx.detailId.value, cell.id)
        assert.equal(ctx.focusAnimated.value, motion === 'full')
        assert.equal((await panel.readRect()).width, motion === 'full' ? 48 * 1.34 : 48)
    }
})
