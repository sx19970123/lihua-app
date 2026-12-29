import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { h, nextTick, reactive, ref, watch } from 'vue'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'

const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const { lightPalette } = await import(mioSource('utils/mio/components/color.ts'))
const file = mioSource('components/mio-tag/mio-tag.uvue')
const lifecycle = { onPageShow() {}, onPageHide() {} }
const click = () => ({ stopped: false, stopPropagation() { this.stopped = true } })

/** 保留真实 Motion 数值轨道，仅替换共享帧时钟。 */
function timeline(t) {
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return time
}

test('Tag 普通内容保留父级点击，可选主体请求回写，关闭只通知调用方', async t => {
    const { state: s, props, events } = await mount(t, 'tag', { text: '科幻', closable: true }, lifecycle)
    const event = click()
    s.onBodyClick(event)
    assert.equal(event.stopped, false)
    assert.deepEqual(events, [])
    props.checkable = true
    await nextTick()
    s.onBodyClick(event)
    assert.equal(event.stopped, true)
    assert.deepEqual(events, [['update:checked', true], ['change', true]])
    assert.equal(s.selection.value, 0)
    s.onClose()
    assert.deepEqual(events.slice(2), [['close']])
    assert.equal(s.rendered.value, true)
    props.checked = true
    await nextTick()
    assert.equal(events.length, 3)
    s.onBodyClick(click())
    assert.deepEqual(events.slice(3), [['update:checked', false], ['change', false]])
})

test('Tag 禁用和只读同时拦截两个入口，外部改值仍然有效', async t => {
    const { state: s, props, events } = await mount(t, 'tag',
        { checkable: true, closable: true, disabled: true, glass: { enabled: true, interactive: true } }, lifecycle)
    for (const mode of ['disabled', 'readonly']) {
        Object.assign(props, { disabled: false, [mode]: true, checked: !props.checked })
        await nextTick()
        s.onBodyClick(click())
        s.onClose()
        assert.equal(s.selection.value, Number(props.checked))
        assert.equal(s.glassInteractive.value, false)
        assert.deepEqual(events, [])
    }
})

test('Tag 显隐受控，退场中重开保留当前位置，退场期间禁止点击', async t => {
    const time = timeline(t)
    const { state: s, props, events } = await mount(t, 'tag', { checkable: true, closable: true }, lifecycle)
    assert.equal(time.frames.size, 0)
    assert.equal(s.rendered.value, true)
    props.show = false
    await nextTick()
    time.advance(70)
    assert.equal(s.rendered.value, true)
    const pose = s.hostStyle.value
    assert.ok(pose.opacity > 0 && pose.opacity < 1)
    s.onBodyClick(click())
    s.onClose()
    assert.deepEqual(events, [])
    props.show = true
    await nextTick()
    assert.deepEqual(s.hostStyle.value, pose)
    time.advance(250)
    assert.equal(s.rendered.value, true)
    assert.equal(time.frames.size, 0)
    props.show = false
    await nextTick()
    time.advance(160)
    assert.equal(s.rendered.value, false)
})

/** 触摸只提供共享按压工具实际消费的坐标和身份。 */
function touch(x = 0, count = 1) {
    const point = { identifier: 1, screenX: x, screenY: 10 }
    return { touches: [point, { ...point, identifier: 2 }].slice(0, count), changedTouches: [point] }
}

test('Tag 锁定期间开始的触摸在解锁后仍无效，下次有效按压恢复选择和关闭', async t => {
    const { state: s, props, events } = await mount(t, 'tag',
        { checkable: true, closable: true, disabled: true }, lifecycle)
    s.startPress(touch())
    props.disabled = false
    await nextTick()
    s.endPress(touch(0, 0))
    s.onBodyClick(click())
    s.startPress(touch())
    s.endPress(touch(0, 0))
    s.onBodyClick(click())
    props.readonly = true
    await nextTick()
    s.startClose(touch())
    props.readonly = false
    await nextTick()
    s.endPress(touch(0, 0))
    s.onClose()
    s.startClose(touch())
    s.endPress(touch(0, 0))
    s.onClose()
    assert.deepEqual(events, [['update:checked', true], ['change', true], ['close']])
})

test('Tag 缺少移动事件时按松手坐标判定，超过 5px 才取消，忽略旁指松开', async t => {
    const { state: s, events } = await mount(t, 'tag', { checkable: true, closable: true }, lifecycle)
    s.startPress(touch())
    s.endPress({ touches: touch().touches, changedTouches: [{ identifier: 2, screenX: 20, screenY: 10 }] })
    assert.equal(s.bodyDown.value, true)
    s.endPress(touch(6, 0))
    s.onBodyClick(click())
    s.startClose(touch())
    s.endPress(touch(-9, 0))
    s.onClose()
    assert.deepEqual(events, [])
    s.startPress(touch())
    s.endPress(touch(5, 0))
    s.onBodyClick(click())
    s.startClose(touch())
    s.endPress({ touches: [], changedTouches: [] })
    s.onClose()
    assert.deepEqual(events, [['update:checked', true], ['change', true], ['close']])
})

test('Tag Web 鼠标遇到拖动、锁定、失焦或系统取消后丢弃点击，松手和卸载都移除窗口监听', async t => {
    const previous = globalThis.window
    const host = globalThis.window = new EventTarget()
    t.after(() => {
        if (previous === undefined) delete globalThis.window
        else globalThis.window = previous
    })
    const { state: s, props, events, unmount } = await mount(t, 'tag', { checkable: true, closable: true },
        { ...lifecycle, useMioTheme: () => ({ isDark: false }) }, {}, new Set(['WEB']))
    const point = { pointerType: 'mouse', button: 0, clientX: 10, clientY: 12 }
    const press = close => s.mousePress(point, close)
    const pointer = (type, dy = 0) => host.dispatchEvent(Object.assign(new Event(type), point, { clientY: point.clientY + dy }))
    const listeners = () => ['pointermove', 'pointerup', 'pointercancel', 'blur'].flatMap(name => getEventListeners(host, name)).length
    press(false)
    await nextTick()
    assert.equal(listeners(), 4)
    props.readonly = true
    await nextTick()
    assert.equal(listeners(), 0)
    props.readonly = false
    await nextTick()
    s.onBodyClick(click())
    props.disabled = true
    await nextTick()
    press(true)
    props.disabled = false
    await nextTick()
    s.onClose()
    for (const [name, distance] of [['blur'], ['pointercancel'], ['pointermove', -6], ['pointerup', 8], ['pointerup', 5]]) {
        press(true)
        await nextTick()
        pointer(name, distance)
        if (name === 'pointermove') pointer('pointerup')
        s.onClose()
        await nextTick()
        assert.equal(listeners(), 0)
    }
    assert.deepEqual(events, [['close']])
    press(false)
    await nextTick()
    unmount()
    assert.equal(listeners(), 0)
})

test('Tag 主体按压、关闭按压、拖动和多点取消各自回位，不误改选或误关', async t => {
    const time = timeline(t)
    const { state: s, events, props } = await mount(t, 'tag', { text: '科幻', checkable: true, closable: true }, lifecycle)
    s.startPress(touch())
    await nextTick()
    time.advance(80)
    assert.equal(s.bodyPress.value, 1)
    assert.equal(s.closePress.value, 0)
    assert.equal(s.hostStyle.value.transform, 'scale(0.96)')
    s.movePress(touch(6))
    s.endPress(touch(6, 0))
    s.onBodyClick(click())
    await nextTick()
    time.advance(100)
    assert.equal(s.bodyPress.value, 0)
    s.startClose(touch())
    await nextTick()
    time.advance(80)
    assert.equal(s.closePress.value, 1)
    assert.ok(Math.abs(parseFloat(s.closeStyle.value.transform.slice(6)) - .82) < 1e-6)
    assert.deepEqual(s.hostStyle.value, {})
    s.cancelTouch(touch(0, 0))
    s.onClose()
    await nextTick()
    time.advance(100)
    assert.equal(s.closePress.value, 0)
    s.startPress(touch())
    s.startClose(touch(0, 2))
    s.onClose()
    s.onBodyClick(click())
    assert.deepEqual(events, [])
    s.startPress(touch())
    await nextTick()
    time.advance(50)
    props.readonly = true
    await nextTick()
    assert.equal(s.bodyPress.value, 0)
    props.readonly = false
    await nextTick()
    s.onBodyClick(click())
    assert.deepEqual(events, [])
    s.startClose(touch())
    s.endPress(touch(0, 0))
    s.onClose()
    assert.deepEqual(events, [['close']])
    assert.equal(time.frames.size, 0)
})

test('Tag 颜色和对勾共用选中进度，父级快速撤销从中间帧反向，布局不变', async t => {
    const time = timeline(t)
    const { state: s, props, events } = await mount(t, 'tag',
        { text: '科幻', checkable: true, showCheck: true, variant: 'outlined', closable: true }, lifecycle)
    const layout = s.layout.value
    assert.equal(s.checkStyle.value.opacity, 0)
    props.checked = true
    await nextTick()
    time.advance(45)
    const mid = s.selection.value
    assert.ok(mid > 0 && mid < 1)
    assert.equal(s.checkStyle.value.opacity, mid)
    const tint = s.surfaceStyle.value
    assert.match(tint, /background-color:#\w+;border-color:#\w+/)
    assert.match(s.textStyle.value, /color:#\w+/)
    props.checked = false
    await nextTick()
    assert.equal(s.selection.value, mid)
    assert.equal(s.surfaceStyle.value, tint)
    time.advance(180)
    assert.equal(s.selection.value, 0)
    assert.equal(s.surfaceStyle.value, 'border-color:var(--mio-border-color);')
    assert.equal(s.textStyle.value, '')
    assert.equal(s.layout.value, layout)
    assert.deepEqual(events, [])
    assert.equal(time.frames.size, 0)
})

test('Tag 首次隐藏、隐藏中改值、重新出现和页面切换不补播，无残留帧', async t => {
    const time = timeline(t)
    let hide, show
    const { state: s, props, unmount } = await mount(t, 'tag', { show: false, checkable: true }, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }
    })
    assert.equal(s.rendered.value, false)
    props.checked = true
    await nextTick()
    assert.equal(time.frames.size, 0)
    props.show = true
    await nextTick()
    assert.equal(s.hostStyle.value.opacity, 0)
    assert.equal(s.selection.value, 1)
    time.advance(105)
    assert.ok(parseFloat(s.hostStyle.value.transform.slice(6)) > 1)
    hide()
    await nextTick()
    assert.deepEqual(s.hostStyle.value, {})
    props.checked = false
    await nextTick()
    show()
    await nextTick()
    assert.equal(s.selection.value, 0)
    assert.equal(time.frames.size, 0)
    props.checked = true
    await nextTick()
    time.advance(50)
    props.show = false
    await nextTick()
    assert.ok(time.frames.size > 0)
    unmount()
    assert.equal(time.frames.size, 0)
})

test('Tag 显式空色、false 与旧中档优先，逐层撤销回到应用平台值和内置值', async t => {
    const Tag = await loadComponent(file, lifecycle)
    const input = { text: '默认', color: '', round: false, size: 'default', opticalAlignment: false, variant: 'filled' }
    const a = configNode(Tag, input), b = configNode(Tag)
    const app = ref({ tag: { color: 'success', platform: { 'app-ios': { size: 'large' } } } })
    const outer = ref({ tag: { color: 'warning', round: true, variant: 'outlined', size: 'small' } })
    const inner = ref({ size: 'large', tag: { color: 'purple', opticalAlignment: true } })
    mountConfigTree(t, () => h(Provider, { config: outer.value },
        () => [b.render(), h(Provider, { config: inner.value }, () => a.render())]), app)
    const read = ({ state: s }) => [s.iconSize.value, s.round.value, s.color.value, s.variant.value, s.opticalAlignment.value]
    assert.deepEqual(read(a), [15, false, '', 'filled', false])
    assert.deepEqual(read(b), [13, true, 'warning', 'outlined', true])
    for (const key in input) delete a.props[key]
    await nextTick()
    assert.deepEqual(read(a), [17, true, 'purple', 'outlined', true])
    assert.match(a.state.surfaceStyle.value, /border-color/)
    assert.match(a.state.surfaceStyle.value, /border-radius:var\(--mio-radius-full\)/)
    inner.value = undefined
    await nextTick()
    assert.deepEqual(read(a), read(b))
    outer.value = undefined
    await nextTick()
    assert.deepEqual(read(a), [17, false, 'success', 'filled', true])
    app.value = undefined
    await nextTick()
    assert.deepEqual(read(a), [15, false, '', 'filled', true])
    assert.equal(a.state.surfaceStyle.value, '')
})

test('Tag 局部 essential 接管按压、勾选和退场，兄弟标签继续播放', async t => {
    const time = timeline(t)
    const Tag = await loadComponent(file, lifecycle)
    const a = configNode(Tag, { checkable: true }), b = configNode(Tag, { checkable: true })
    const config = ref({})
    mountConfigTree(t, () => [h(Provider, { config: config.value }, () => a.render()), b.render()])
    a.state.startPress(touch())
    a.props.checked = b.props.checked = true
    await nextTick()
    time.advance(35)
    assert.ok(a.state.bodyPress.value > 0)
    config.value = { tag: { motion: 'essential' } }
    await nextTick()
    assert.equal(a.state.bodyPress.value, 0)
    assert.equal(a.state.selection.value, 1)
    assert.ok(b.state.selection.value < 1)
    a.props.show = false
    await nextTick()
    assert.equal(a.state.rendered.value, false)
    time.advance(180)
    assert.equal(time.frames.size, 0)
    config.value = {}
    a.props.show = true
    await nextTick()
    time.advance(250)
    a.props.show = false
    await nextTick()
    time.advance(50)
    assert.equal(a.state.rendered.value, true)
    config.value = { motion: 'essential' }
    await nextTick()
    assert.equal(a.state.rendered.value, false)
    assert.equal(time.frames.size, 0)
})

test('Tag 空文案和短插槽保留一行，换色后切换长文不恢复旧字色', async t => {
    const { props, state: s } = await mount(t, 'tag', { checkable: true, checked: true, color: 'primary' }, lifecycle)
    const initial = s.textStyle.value
    const sizes = [['small', 'sm', 17], ['medium', 'base', 20], ['large', 'lg', 22]]
    props.color = 'success'
    await nextTick()
    const ink = s.textStyle.value
    assert.notEqual(ink, initial)
    for (const [size, key, line] of sizes) {
        for (const closable of [false, true]) {
            Object.assign(props, { size, closable, wrap: closable, opticalAlignment: !closable })
            await nextTick()
            const { content, body } = s.layout.value
            assert.equal(content, 'min-height:' + line + 'px;')
            assert.match(body, /min-width:28px/)
            const label = s.labelLayout.value
            assert.equal(label.classes, '')
            assert.ok(label.style.startsWith(content))
            assert.ok(label.style.includes('font-size:var(--mio-text-' + key + ')'))
            assert.ok(label.style.includes('line-height:var(--mio-leading-' + key + ')'))
            assert.equal(label.style.includes('text-overflow:ellipsis'), !closable)
            assert.equal(s.textStyle.value, ink)
        }
    }
})

test('iOS Tag 外壳只在类名变化时清理首次样式，恢复当前覆盖，切换玻璃重新记录', async t => {
    const { props, state: s } = await mount(t, 'shared/mio/tag-surface.uvue', {
        active: false, surfaceClass: 'mio-tag-plain', surfaceStyle: 'background-color:blue;border-color:purple',
        rootStyle: { borderRadius: '2px' }
    })
    const cleared = []
    const stop = watch(s.clearedStyle, style => { if (style) cleared.push(style) }, { flush: 'sync' })
    t.after(stop)
    Object.assign(props, { surfaceStyle: 'background-color:green', rootStyle: { opacity: 0.8 } })
    await nextTick()
    assert.deepEqual(cleared, [])
    props.rootClass = 'dim'
    await nextTick()
    await nextTick()
    assert.deepEqual(cleared, [{ 'background-color': '', 'border-color': '', borderRadius: '' }])
    assert.equal(s.clearedStyle.value, null)
    assert.deepEqual(s.resolvedRootStyle.value, { opacity: 0.8 })
    Object.assign(props, { active: true, surfaceClass: '', surfaceStyle: '', rootStyle: { padding: '4px' } })
    await nextTick()
    assert.equal(cleared.length, 1)
    props.rootClass = undefined
    await nextTick()
    await nextTick()
    assert.deepEqual(cleared[1], { padding: '' })
    Object.assign(props, { active: false, surfaceClass: 'mio-tag-plain', rootStyle: undefined })
    await nextTick()
    props.surfaceClass = 'mio-tag-plain mio-tag-layered'
    await nextTick()
    await nextTick()
    assert.deepEqual(cleared[2], {})
    assert.equal(s.clearedStyle.value, null)
})

test('Tag 插槽切回长文时保留关闭区，退场后释放布局占位', async t => {
    const time = timeline(t)
    const custom = ref(true), props = reactive({
        text: '第十二届城市电影节 · 华东地区纪录片展映单元 · 周六下午场',
        icon: 'star', checked: true, checkable: true, closable: true, wrap: true, show: true
    })
    const events = []
    const { find } = await mountMotionView(t, async () => {
        const surface = { render() { return h('view', this.$slots.default()) } }
        const Tag = await view('mio-tag/mio-tag', lifecycle, { 'tag-surface': surface })
        return { render: () => h(Tag, {
            ...props, onClose: () => events.push('close'), onChange: () => events.push('change')
        }, custom.value ? {
            default: ({ checked, disabled, readonly }) => h('content', { checked, disabled, readonly }),
            icon: ({ iconSize }) => h('star', { iconSize })
        } : {}) }
    })
    assert.equal(find('star').iconSize, 15)
    assert.equal(find('content').checked, true)
    assert.equal(find('mio-tag-text'), null)
    const button = find('mio-tag-close')
    button.onClick(click())
    assert.deepEqual(events, ['close'])
    Object.assign(props, { checked: false, readonly: true })
    await nextTick()
    assert.equal(find('content').checked, false)
    assert.equal(find('content').readonly, true)
    button.onClick(click())
    custom.value = false
    await nextTick()
    assert.equal(find('content'), null)
    const label = find('mio-tag-text')
    assert.ok(label)
    props.wrap = false
    await nextTick()
    assert.equal(find('mio-tag-text'), label)
    assert.equal(find('mio-tag-close'), button)
    assert.deepEqual(events, ['close'])

    const bounds = find('mio-tag-bounds')
    assert.ok(bounds)
    assert.equal(find('mio-tag-host').parent, bounds)
    props.show = false
    await nextTick()
    time.advance(160)
    await nextTick()
    assert.equal(find('mio-tag-bounds'), null)
    props.show = true
    await nextTick()
    assert.ok(find('mio-tag-text'))
    assert.ok(find('mio-tag-close'))
})

test('Tag 交互玻璃稳定着色，原生反馈不叠加自绘缩放，普通回退支持实底渐变', async t => {
    const time = timeline(t)
    const { state: s, props } = await mount(t, 'tag', {
        text: '原生反馈', color: 'purple', checkable: true, glass: { enabled: true, interactive: true }
    }, lifecycle)
    assert.equal(s.glassInteractive.value, true)
    const tint = s.glassTint.value
    s.startPress(touch())
    await nextTick()
    assert.equal(time.frames.size, 0)
    s.endPress(touch(0, 0))
    props.checked = true
    await nextTick()
    time.advance(200)
    assert.equal(s.glassTint.value, tint)
    assert.equal(s.surfaceStyle.value, '')
    assert.match(s.textStyle.value, /color:#/)
    Object.assign(props, { glass: undefined, variant: 'solid', color: 'linear-gradient(to right,blue,purple)' })
    await nextTick()
    assert.doesNotMatch(s.surfaceStyle.value, /background/)
    assert.match(s.gradientStyle.value, /^background-image:linear-gradient/)
    props.checked = false
    await nextTick()
    time.advance(200)
    assert.equal(s.gradientStyle.value, '')
    assert.equal(s.surfaceStyle.value, 'background-color:' + lightPalette.secondaryColor)
    assert.equal(s.textStyle.value, 'color:' + lightPalette.emphasisBg)
    assert.ok(s.iconStyle.value.endsWith(s.textStyle.value))
})

test('iOS Tag 切换渐变与单色时保持外壳类名和胶囊圆角，切回描边恢复边框', async t => {
    const { props, state: s } = await mount(t, 'tag', {
        variant: 'filled', color: 'success', round: true, checkable: true, checked: true
    }, lifecycle)
    const initial = s.surfaceClass.value
    const radius = 'border-radius:var(--mio-radius-full);'
    for (const variant of ['solid', 'outlined', 'filled']) {
        Object.assign(props, { variant: 'solid', color: 'linear-gradient(to right,blue,purple)' })
        await nextTick()
        assert.equal(s.surfaceClass.value, initial)
        assert.ok(s.surfaceStyle.value.includes(radius))
        assert.match(s.surfaceStyle.value, /overflow:hidden/)
        assert.match(s.surfaceStyle.value, /border-width:0px;/)
        assert.match(s.surfaceStyle.value, /padding:1px;/)
        Object.assign(props, { variant, color: 'success' })
        await nextTick()
        assert.equal(s.surfaceClass.value, initial)
        assert.ok(s.surfaceStyle.value.includes(radius))
        assert.doesNotMatch(s.surfaceStyle.value, /overflow:hidden|border-width:0|padding:1px/)
        assert.equal(s.surfaceStyle.value.includes('border-color:'), variant === 'outlined')
    }
})

test('Tag 反复切换渐变与单色时销毁渐变层，保留外壳、内容和关闭区', async t => {
    const gradient = 'linear-gradient(to right, #3b82f6, #8b5cf6)'
    const props = reactive({ variant: 'solid', color: 'primary', checkable: true, checked: true, closable: true })
    const { find } = await mountMotionView(t, async () => {
        const surface = await view('../shared/mio/tag-surface')
        const Tag = await view('mio-tag/mio-tag', lifecycle, { 'tag-surface': surface })
        return { render: () => h(Tag, { ...props }, () => h('content')) }
    })
    const shell = find('mio-tag'), content = find('content'), close = find('mio-tag-close')
    assert.ok(shell && content && close)
    let previous = null
    for (const color of ['success', 'purple', '', 'warning']) {
        props.color = gradient
        await nextTick()
        const layer = find('mio-tag-gradient')
        assert.ok(layer)
        assert.notEqual(layer, previous)
        assert.equal(find('mio-tag-plain'), shell)
        previous = layer
        props.color = color
        await nextTick()
        assert.equal(find('mio-tag-gradient'), null)
        assert.equal(find('mio-tag-plain'), shell)
        assert.equal(find('mio-tag'), shell)
        assert.equal(find('content'), content)
        assert.equal(find('mio-tag-close'), close)
    }
})

test('Tag 示例选渐变时显示普通实底，切回描边、淡底或玻璃时恢复上次单色', async t => {
    const { state: demo } = await mount(t, 'pages/component/tag.uvue', {}, { supportsGlass: () => true })
    const gradient = demo.playColorOptions.find(option => option.label === '渐变').value
    demo.playColor.value = gradient
    await nextTick()
    const { state: tag, props } = await mount(t, 'tag', {
        variant: demo.playVariantTyped.value, color: demo.playColorStr.value,
        checkable: demo.playCheckable.value, checked: demo.playChecked.value, glass: { enabled: demo.previewGlass.value }
    }, lifecycle)
    assert.match(tag.gradientStyle.value, /^background-image:linear-gradient/)
    assert.doesNotMatch(tag.surfaceStyle.value, /background/)
    demo.playColor.value = 'success'
    await nextTick()
    props.color = demo.playColorStr.value
    await nextTick()
    assert.equal(tag.gradientStyle.value, '')
    assert.equal(tag.surfaceStyle.value, 'background-color:' + lightPalette.success)
    demo.playColor.value = gradient
    await nextTick()
    demo.playVariant.value = 'outlined'
    await nextTick()
    assert.equal(demo.playColor.value, 'success')

    demo.playColor.value = 'purple'
    demo.playChecked.value = false
    demo.previewGlass.value = true
    await nextTick()
    demo.playColor.value = gradient
    await nextTick()
    assert.equal(demo.playVariant.value, 'solid')
    assert.equal(demo.previewGlass.value, false)
    assert.equal(demo.playChecked.value, true)
    assert.equal(demo.changeCount.value, 0)
    demo.playVariant.value = 'filled'
    await nextTick()
    assert.equal(demo.playColor.value, 'purple')
    demo.playColor.value = gradient
    await nextTick()
    demo.previewGlass.value = true
    await nextTick()
    assert.equal(demo.playColor.value, 'purple')
})

test('Tag 关闭按钮按下途中隐藏，接续当前位置，静止后释放所有轨道', async t => {
    const time = timeline(t)
    const { state: s, props } = await mount(t, 'tag', { closable: true }, lifecycle)
    s.startClose(touch())
    await nextTick()
    time.advance(45)
    const position = s.closePress.value
    assert.ok(position > 0)
    props.show = false
    await nextTick()
    assert.equal(s.closePress.value, position)
    time.advance(151)
    assert.equal(s.rendered.value, false)
    assert.equal(s.closePress.value, 0)
    assert.equal(time.frames.size, 0)
})

test('Tag 按页面共享显隐回调，换页卸载首项和隐藏中挂载都不影响其他页面', async t => {
    const time = timeline(t)
    const hides = [], shows = []
    const Tag = await loadComponent(file, { onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) } })
    const first = configNode(Tag, { checkable: true })
    const later = configNode(Tag, { checkable: true })
    const other = configNode(Tag, { checkable: true })
    const visible = ref(true)
    mountConfigTree(t, () => visible.value ? first.render() : later.render())
    mountConfigTree(t, () => other.render())
    first.state.startPress(touch())
    await nextTick()
    hides[0]()
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(first.state.bodyDown.value, false)
    visible.value = false
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [2, 2])
    later.props.checked = other.props.checked = true
    await nextTick()
    assert.equal(later.state.selection.value, 1)
    assert.equal(other.state.selection.value, 0)
    assert.equal(time.frames.size, 1)
    time.advance(200)
    shows[0]()
    await nextTick()
    later.props.checked = false
    await nextTick()
    assert.equal(time.frames.size, 1)
    hides[0]()
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(later.state.selection.value, 0)
})

test('Tag 密集静态显示不播放，单次改选只启动一个实例，卸载后停止', async t => {
    const time = timeline(t)
    const Tag = await loadComponent(file, lifecycle)
    const nodes = Array.from({ length: 60 }, (_, i) => configNode(Tag, { text: String(i), checkable: i % 2 === 0 }))
    const active = ref(true)
    mountConfigTree(t, () => active.value ? nodes.map(item => item.render()) : [])
    assert.equal(time.frames.size, 0)
    nodes[4].props.checked = true
    await nextTick()
    assert.equal(time.frames.size, 1)
    time.advance(60)
    assert.deepEqual(nodes.filter(n => n.state.selection.value > 0).map(n => n.props.text), ['4'])
    active.value = false
    await nextTick()
    assert.equal(time.frames.size, 0)
})
