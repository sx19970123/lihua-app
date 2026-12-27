import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const card = 'components/mio-card/parts/card-surface.uvue'
const cardProps = { active: false, interactive: false, tintColor: '', selectable: false, selected: false, hover: true }
const { MIO_HOVER_STAY_MS } = await import(mioSource('utils/mio/tokens.ts'))
const { resolveRippleColor, rippleFill, lightPalette, darkPalette } = await import(mioSource('utils/mio/components/color.ts'))
const lifecycle = { onPageHide() {}, onPageShow() {} }

// 松手时只有 changedTouches 保留起始触点。
function touch(dy = 0, ended = false) {
    const point = { identifier: 1, clientX: 20, clientY: 30 + dy }
    return { touches: ended ? [] : [point], changedTouches: [point] }
}

// 只替代原生绘制，坐标、目标选择、回退与释放执行真实的 Android 分支。
function android(t) {
    const code = `
        export function pressDrawableRipple(layer, ...args) { return layer.press(...args) }
        export function releaseDrawableRipple(layer, cancelled) { layer.release(cancelled) }
        export function expandRipple() {}
        export function fadeRipple() {}
    `
    const hooks = registerHooks({
        resolve(id, context, next) {
            return id === '@/uni_modules/mio-native-ripple'
                ? { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true }
                : next(id, context)
        }
    })
    t.after(() => hooks.deregister())
    return new Set(['APP', 'APP-ANDROID', 'PRESS_TEST'])
}

// 在组件生命周期内使用工具，验证不依赖具体组件布局的调用。
async function feedback(t, options, targets) {
    const { usePressFeedback } = await import(mioSource('utils/mio/components/press-feedback.ts', targets))
    const node = configNode({ setup: () => usePressFeedback(options) })
    mountConfigTree(t, node.render)
    return node.state
}

test('列表按压随主题切换，滑动后覆盖原生 hover 直到下次按下，关闭反馈保留点击', async t => {
    const targets = new Set(['APP', 'APP-IOS', 'ROW_TEST'])
    const { state, props, events } = await mount(t, 'list-item', {}, {}, {}, targets)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    assert.equal(state.hoverClass.value, 'mio-pressed-row')
    assert.equal(state.hoverStayTime, MIO_HOVER_STAY_MS)
    theme.isDark = true
    assert.equal(state.hoverClass.value, 'mio-pressed-row-dark')
    assert.ok(state.start(touch()))
    state.move(touch(5))
    assert.equal(state.pressedClass.value, '')
    state.move(touch(6))
    state.end(touch(6, true))
    assert.equal(state.hoverClass.value, 'mio-pressed-row-dark')
    assert.equal(state.pressedClass.value, 'mio-pressed-none')
    assert.ok(state.start(touch()))
    assert.equal(state.pressedClass.value, '')
    state.end(touch(10, true))
    assert.equal(state.pressedClass.value, 'mio-pressed-none')
    props.hover = false
    await nextTick()
    assert.equal(state.hoverClass.value, 'none')
    assert.equal(state.pressedClass.value, '')
    assert.equal(state.start(touch()), false)
    state.onClick()
    assert.deepEqual(events, [['click']])
})

test('卡片移开后恢复自身底色，切换玻璃、主题或禁用都会结束按压', async t => {
    const targets = new Set(['APP', 'APP-IOS', 'CARD_TEST'])
    const { state, props } = await mount(t, card, { ...cardProps }, {}, {}, targets)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    assert.ok(state.start(touch()))
    assert.equal(state.pressedClass.value, 'mio-pressed-block')
    state.move(touch(6))
    assert.equal(state.pressedClass.value, '')
    state.end(touch(6, true))
    for (const change of [() => { theme.isDark = true }, () => { props.active = true }, () => { props.hover = false }]) {
        assert.ok(state.start(touch()))
        assert.equal(state.pressedClass.value, theme.isDark ? 'mio-pressed-block-dark' : 'mio-pressed-block')
        change()
        await nextTick()
        assert.equal(state.pressedClass.value, '')
    }
    assert.equal(state.start(touch()), false)
})

test('Android 行和卡片只发送热点与系统 ARGB，取消、正常松手和卸载各释放一次', async t => {
    const targets = android(t)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    const calls = []
    const layer = { press(...args) { calls.push(args); return true }, release(cancelled) { calls.push(cancelled) } }
    const row = await mount(t, 'list-item', {}, {}, {}, targets)
    row.state.rippleEl.value = layer
    assert.equal(row.state.hoverClass.value, 'none')
    assert.ok(row.state.start(touch()))
    assert.equal(row.state.pressedClass.value, '')
    assert.deepEqual(row.state.waves.value, [])
    const second = { ...touch().touches[0], identifier: 2 }
    assert.equal(row.state.start({ touches: [...touch().touches, second], changedTouches: [second] }), false)
    row.state.end(touch(0, true))
    row.unmount()
    theme.isDark = true
    const block = await mount(t, card, { ...cardProps }, {}, {}, targets)
    block.state.rippleEl.value = layer
    assert.ok(block.state.start(touch()))
    block.state.end(touch(0, true))
    assert.ok(block.state.start(touch()))
    block.unmount()
    theme.isDark = false
    assert.deepEqual(calls, [
        [20, 30, '#33000000'], true, [20, 30, '#33ffffff'], false, [20, 30, '#33ffffff'], true
    ])
})

test('Android 必要动效不申请波纹，开启后回收立即释放系统触点', async t => {
    let recycle
    const target = android(t)
    const { state, props } = await mount(t, 'list-item', { motion: 'essential' }, {
        onRecycle: fn => { recycle = fn }
    }, {}, target)
    const calls = []
    state.rippleEl.value = { press() { calls.push('press'); return true }, release(cancelled) { calls.push(cancelled) } }
    state.start(touch(0))
    assert.match(state.pressedClass.value, /^mio-pressed-row/)
    state.end(touch(0, true))
    assert.deepEqual(calls, [])
    props.motion = 'full'
    await nextTick()
    state.start(touch(0))
    recycle()
    assert.deepEqual(calls, ['press', true])
})

test('Android 原生波纹与分隔线同步，复用的相邻行不继承旧按压', async t => {
    const targets = android(t)
    const hooks = []
    const List = await loadComponent(mioSource('components/mio-list/mio-list.uvue', targets), {}, targets)
    const Item = await loadComponent(mioSource('components/mio-list-item/mio-list-item.uvue', targets), {
        onRecycle: reset => hooks.push(reset)
    }, targets)
    const first = configNode(Item)
    const second = configNode(Item)
    const group = configNode(List, {}, () => [first.render(), second.render()])
    mountConfigTree(t, () => h('view', [group.render()]))
    const calls = []
    first.state.rippleEl.value = { press: () => true, release: cancel => calls.push(cancel) }
    const hidden = () => [first, second].map(row => row.state.line.hidden)
    first.state.start(touch())
    assert.equal(first.state.pressedClass.value, '')
    assert.deepEqual(hidden(), [true, true])
    hooks[1]()
    assert.deepEqual(hidden(), [true, false])
    hooks[0]()
    assert.deepEqual(hidden(), [false, false])
    first.state.start(touch())
    assert.deepEqual(hidden(), [true, true])
    first.state.end(touch(0, true))
    assert.deepEqual(hidden(), [false, false])
    assert.deepEqual(calls, [true, false])
})

test('Android 列表原生失败时用自绘波纹，移开取消，无法量测时回退到底色', async t => {
    const { state } = await mount(t, 'list-item', {}, {}, {}, android(t))
    state.rippleEl.value = { press: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 52 }) }
    state.start(touch())
    assert.equal(state.waves.value.length, 1)
    assert.equal(state.waves.value[0].color, '#000000')
    assert.equal(state.waves.value[0].opacity, 0.2)
    assert.equal(state.waves.value[0].style, 'left:-66px;top:-56px;width:172px;height:172px')
    assert.equal(state.pressedClass.value, '')
    state.move(touch(6))
    assert.equal(state.waves.value.length, 0)
    state.end(touch(6, true))
    state.rippleEl.value = null
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-row')
    state.end(touch(0, true))
    assert.equal(state.pressedClass.value, '')
})

test('Android 自定义颜色和透明度只覆盖外观，文字子操作只追踪按压', async t => {
    const targets = android(t)
    const calls = []
    const layer = { press(...args) { calls.push(args); return true }, release() { calls.push('release') } }
    const press = await feedback(t, { type: 'surface', color: '#123', opacity: 0.56 }, targets)
    press.rippleEl.value = layer
    press.start(touch(), false)
    assert.equal(press.pressed.value, true)
    press.end(touch(0, true))
    press.start(touch())
    assert.equal(press.pressed.value, false)
    press.cancelTouch(touch(0, true))
    assert.deepEqual(calls, [[20, 30, '#8f112233'], 'release'])
})

test('Android 树节点按键寻找波纹层，失败时只高亮命中行，加载中不再按下', async t => {
    const targets = android(t)
    const data = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }]
    const { state, props } = await mount(t, 'tree', { data }, {}, {}, targets)
    const previous = uni.getElementById
    const calls = []
    uni.getElementById = id => ({ press(x, y, color) { calls.push([id, color]); return false } })
    t.after(() => {
        if (previous === undefined) delete uni.getElementById
        else uni.getElementById = previous
    })
    state.onRowTouchStart(touch(), 'b')
    assert.deepEqual(calls, [[state.layerId('b'), '#33000000']])
    assert.equal(state.activePressKey.value, 'b')
    assert.equal(state.pressedClass.value, 'mio-pressed-row')
    props.loading = true
    await nextTick()
    state.onRowTouchStart(touch(), 'a')
    assert.equal(state.activePressKey.value, 'b')
    assert.equal(state.pressedClass.value, '')
})

test('文字与内嵌控件只挂按压类，自定义手势保留原有容差和阻止条件', async t => {
    const targets = new Set(['MP-WEIXIN', 'PRESS_TEST'])
    for (const type of ['text', 'inset']) {
        const press = await feedback(t, { type }, targets)
        assert.equal(press.hoverClass.value, 'none')
        press.start(touch())
        assert.equal(press.pressedClass.value, 'mio-pressed-' + type)
        press.cancelTouch(touch(0, true))
        assert.equal(press.pressedClass.value, '')
    }
    const blocked = ref(false)
    const custom = await feedback(t, { disabled: () => blocked.value, movementTolerance: 8, hoverClass: () => 'custom' }, targets)
    assert.equal(custom.hoverClass.value, 'custom')
    custom.start(touch())
    custom.move(touch(8))
    assert.equal(custom.pressed.value, true)
    blocked.value = true
    await nextTick()
    assert.equal(custom.pressed.value, false)
    assert.equal(custom.hoverClass.value, 'none')
})

test('Material 默认涟漪保留主题方向，极端底色、半透明底和渐变按可见色切换', () => {
    const black = { color: '#000000', opacity: 0.2 }
    const white = { color: '#ffffff', opacity: 0.2 }
    for (const [dark, palette, expected] of [[false, lightPalette, black], [true, darkPalette, white]]) {
        for (const key of ['emphasisBg', 'secondaryBg', 'primarySolid', 'success', 'warning', 'dangerSolid']) {
            assert.deepEqual(resolveRippleColor(dark, palette[key]), expected, key)
        }
        for (const value of [undefined, 'transparent', 'var(--unknown)', 'invalid', 'rgba(0,0,0,0)']) {
            assert.deepEqual(resolveRippleColor(dark, value), expected)
        }
    }
    assert.deepEqual(resolveRippleColor(false, '#070809'), white)
    assert.deepEqual(resolveRippleColor(true, '#fff'), black)
    assert.deepEqual(resolveRippleColor(false, 'black'), white)
    assert.deepEqual(resolveRippleColor(true, 'white'), black)
    assert.deepEqual(resolveRippleColor(true, 'rgba(255,255,255,.94)'), black)
    assert.deepEqual(resolveRippleColor(false, 'linear-gradient(to right,#000,#112233)'), white)
    assert.deepEqual(resolveRippleColor(true, 'linear-gradient(to right,#eee,#fff)'), black)
    assert.deepEqual(resolveRippleColor(false, '#000', 'rgba(30, 60, 90, .5)', .4), { color: '#1e3c5a', opacity: .2 })
    assert.deepEqual(resolveRippleColor(false, '#000', 'broken', NaN), white)
    assert.equal(resolveRippleColor(false, '', '#fed', -1).opacity, 0)
    assert.equal(resolveRippleColor(false, '', '#fed', 2).opacity, 1)
    assert.equal(rippleFill('rgba(20, 30, 40, .5)', .4), 'rgba(20, 30, 40, 0.2)')
    assert.equal(rippleFill('#789', .28), 'rgba(119, 136, 153, 0.28)')
    assert.equal(rippleFill('transparent', 1), 'rgba(0, 0, 0, 0)')
})

test('普通按压态在近黑表面仍可见，Button、Tag 与侧滑操作沿用同一选色结果', async t => {
    const { useButtonStyle } = await import(mioSource('components/mio-button/core/button-style.ts'))
    const { tagAppearance } = await import(mioSource('components/mio-tag/core/appearance.ts'))
    const { state } = await mount(t, 'swipe-action', { actions: [] }, { getCurrentPages: () => [{}] }, {}, new Set(['MP-WEIXIN']))
    for (const color of ['#000', '#050505', '#232424', 'primary']) {
        for (const isDark of [false, true]) {
            const button = useButtonStyle({ color, variant: 'solid' }, { isDark }, ref(false))
            const tag = tagAppearance(color, 'solid', false, true, isDark)
            const down = tag.frame(1, 1)
            assert.equal(button.feedbackStyle.value, down.surface)
            assert.notEqual(button.fillStyle.value, down.surface)
            if (!isDark && color === '#000') assert.equal(state.actionPalette({ color }).press, down.background)
            if (!isDark && color === 'primary') assert.equal(down.background, '#2762cf')
        }
    }
    const color = 'linear-gradient(to right,#000,#151515)'
    const gradient = tagAppearance(color, 'solid', false, true, false)
    assert.equal(gradient.gradientPress, darkPalette.blockPress)
    assert.equal(state.actionPalette({ color }).press, gradient.gradientPress)
})

test('Android 原生层连续点按不会在脚本侧重复量测，透明反馈也无需查询节点', async t => {
    const targets = android(t)
    const press = await feedback(t, { type: 'surface' }, targets)
    const measure = t.mock.fn(), start = t.mock.fn(() => true), end = t.mock.fn()
    press.rippleEl.value = { getBoundingClientRect: measure, press: start, release: end }
    for (let n = 0; n < 100; n++) {
        assert.ok(press.start(touch()))
        press.end(touch(0, true))
    }
    assert.equal(start.mock.callCount(), 100)
    assert.equal(end.mock.callCount(), 100)
    assert.equal(measure.mock.callCount(), 0)
    assert.equal(press.waves, null)
    const original = uni.getElementById
    const lookup = t.mock.fn(() => null)
    uni.getElementById = lookup
    t.after(() => {
        if (original === undefined) delete uni.getElementById
        else uni.getElementById = original
    })
    const invisible = await feedback(t, { type: 'row', color: 'transparent' }, targets)
    invisible.start(touch(), 'row')
    assert.equal(lookup.mock.callCount(), 0)
    assert.equal(invisible.pressedClass.value, '')
})

test('Android 显式透明不会回退为底色按压，回退波纹与正常路径使用同一颜色和透明度', async t => {
    const targets = android(t)
    const calls = []
    const layer = {
        press(...args) { calls.push(args); return false },
        getBoundingClientRect() { return { left: 30, top: 10, width: 40, height: 20 } }
    }
    for (const opacity of [0, 0.25]) {
        const press = await feedback(t, { type: 'surface', color: '#124', opacity, waves: true }, targets)
        press.rippleEl.value = layer
        press.start(touch())
        assert.equal(press.pressed.value, false)
        if (opacity === 0) {
            assert.deepEqual(calls, [])
            assert.deepEqual(press.waves.value, [])
        } else {
            assert.deepEqual(calls, [[20, 30, '#40112244']])
            const [wave] = press.waves.value
            assert.equal(wave.style, 'left:-45px;top:-25px;width:90px;height:90px')
            const { state } = await mount(t, 'components/mio-ripple/parts/ripple-wave.uvue', { wave, solid: false }, {}, {}, targets)
            assert.equal(state.fill.value, 'rgba(17, 34, 68, 0.25)')
        }
    }
})

test('Android 连续点按自绘层独立淡出，禁用、换主题与卸载清空仍在播放的波纹', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100 })
    const targets = android(t)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    const { state, props, unmount } = await mount(t, 'list-item', {}, {}, {}, targets)
    state.rippleEl.value = {
        press() { throw Error('基座无插件') },
        getBoundingClientRect() { return { left: 0, top: 0, width: 160, height: 52 } }
    }
    const tap = () => {
        state.start(touch())
        t.mock.timers.tick(20)
        state.end(touch(0, true))
    }
    tap()
    tap()
    assert.deepEqual(state.waves.value.map(w => w.fadeMs), [400, 400])
    t.mock.timers.tick(410)
    assert.equal(state.waves.value.length, 1)
    props.hover = false
    await nextTick()
    assert.deepEqual(state.waves.value, [])
    props.hover = true
    await nextTick()
    tap()
    theme.isDark = true
    await nextTick()
    assert.deepEqual(state.waves.value, [])
    tap()
    assert.equal(state.waves.value[0].color, '#ffffff')
    unmount()
    assert.deepEqual(state.waves.value, [])
    theme.isDark = false
    t.mock.timers.tick(1000)
    assert.deepEqual(state.waves.value, [])
})

test('自定义行只在轮廓可能改变时裁切，混合主题下根据可见底色选普通按压层', async t => {
    const targets = new Set(['APP', 'APP-IOS', 'OVERLAY_TEST'])
    const { props, state } = await mount(t, 'list-item', {}, {}, {}, targets)
    const theme = (await import(mioSource('utils/mio/theme.ts', targets))).useMioTheme()
    assert.equal(state.clip.value, false)
    props.rootStyle = 'padding:12px;background-color:#030303'
    await nextTick()
    assert.equal(state.clip.value, false)
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-block-dark')
    state.end(touch(0, true))
    theme.isDark = true
    await nextTick()
    props.rootStyle = [{ borderTopRightRadius: '9px', backgroundColor: '#000' },
        'background-image:linear-gradient(to right, #fff, #ccc)']
    await nextTick()
    assert.equal(state.clip.value, true)
    state.start(touch())
    assert.equal(state.pressedClass.value, 'mio-pressed-block')
    props.rootStyle = 'border-radius:0 4px 13px 6px'
    await nextTick()
    assert.equal(state.clip.value, true)
    props.rootStyle = undefined
    props.rootClass = 'round'
    await nextTick()
    assert.equal(state.clip.value, true)
    props.hover = false
    await nextTick()
    assert.equal(state.clip.value, false)
})

test('自定义行和卡片保留行内底色，交互玻璃不叠加普通反馈', async t => {
    const row = await mount(t, 'list-item', { rootClass: 'tinted' })
    assert.equal(row.state.hoverClass.value, 'none')
    row.state.start(touch())
    assert.equal(row.state.pressedClass.value, 'mio-pressed-block')
    row.state.move(touch(10))
    assert.equal(row.state.pressedClass.value, '')
    row.props.rootClass = ''
    await nextTick()
    assert.equal(row.state.hoverClass.value, 'mio-pressed-row')
    const glass = await mount(t, card, { ...cardProps, active: true, interactive: true })
    assert.equal(glass.state.start(touch()), false)
    assert.equal(glass.state.pressedClass.value, '')
    glass.state.onClick()
    assert.deepEqual(glass.events, [['click']])
    const surface = await mount(t, card, { ...cardProps, rootStyle: ['border-radius:13px;', { backgroundColor: '#000' }] }, {}, {}, android(t))
    const args = []
    surface.state.rippleEl.value = { press(...params) { args.push(params); return true }, release() {} }
    surface.state.start(touch())
    assert.deepEqual(args, [[20, 30, '#33ffffff']])
    assert.equal(surface.state.resolvedRootStyle.value.backgroundColor, '#000')
})

test('Android Button 取当前实底、渐变、淡底和透明按钮外壳，动态禁用立即取消', async t => {
    const targets = android(t)
    const { state, props } = await mount(t, 'button', { color: 'primary', text: '测试' }, lifecycle, {}, targets)
    const calls = []
    state.rippleEl.value = {
        press(...args) { calls.push(args); return true },
        release(cancelled) { calls.push(cancelled) }
    }
    for (const [patch, argb] of [
        [{}, '#33000000'],
        [{ color: '#101010', round: true }, '#33ffffff'],
        [{ color: 'linear-gradient(to right,#000,#222)' }, '#33ffffff'],
        [{ variant: 'filled', color: 'primary' }, '#33000000'],
        [{ variant: 'outlined', color: 'rgb(5,10,15)', rootStyle: 'border-radius:12px;background-color:#000' }, '#33ffffff']
    ]) {
        Object.assign(props, patch)
        await nextTick()
        state.onTouchStart(touch())
        assert.equal(state.surfacePressed.value, false)
        assert.deepEqual(calls.pop(), [20, 30, argb])
        state.onTouchEnd(touch(0, true))
        assert.equal(calls.pop(), false)
    }
    state.onTouchStart(touch())
    props.loading = true
    await nextTick()
    assert.equal(calls.pop(), true)
    state.onTouchStart(touch())
    assert.equal(state.pressSuppressed.value, true)
    assert.equal(calls.length, 1)
})

test('Android Tag 主体使用当前底色，关闭只反馈图标，锁定后终止波纹且不提交', async t => {
    const targets = android(t)
    const { state, props, events } = await mount(t, 'tag', {
        checkable: true, checked: true, closable: true, color: '#000', variant: 'solid'
    }, lifecycle, {}, targets)
    const calls = []
    state.rippleEl.value = {
        press(...args) { calls.push(args); return true },
        release(cancelled) { calls.push(cancelled) }
    }
    state.startPress(touch())
    assert.equal(state.bodyDown.value, false)
    state.endPress(touch(0, true))
    state.onBodyClick({ stopPropagation() {} })
    assert.deepEqual(calls, [[20, 30, '#33ffffff'], false])
    assert.deepEqual(events, [['update:checked', false], ['change', false]])
    state.startClose(touch())
    assert.equal(state.closeDown.value, true)
    state.endPress(touch(0, true))
    state.onClose()
    assert.deepEqual(events.at(-1), ['close'])
    assert.equal(calls.length, 2)
    props.color = 'warning'
    await nextTick()
    state.startPress(touch())
    assert.deepEqual(calls.at(-1), [20, 30, '#33000000'])
    props.readonly = true
    await nextTick()
    assert.equal(calls.at(-1), true)
    state.onBodyClick({ stopPropagation() {} })
    assert.equal(events.length, 3)
})

test('Android 静态标签保留插槽溢出，可选标签按有无描边选择裁切样式', async t => {
    const { state, props } = await mount(t, 'tag', { color: 'success' }, lifecycle, {}, android(t))
    assert.doesNotMatch(state.surfaceClass.value, /mio-tag-(clip|layered)/)
    props.checkable = true
    await nextTick()
    assert.match(state.surfaceClass.value, /mio-tag-layered/)
    props.variant = 'outlined'
    await nextTick()
    assert.match(state.surfaceClass.value, /mio-tag-clip/)
    assert.doesNotMatch(state.surfaceClass.value, /mio-tag-layered/)
    props.checkable = false
    await nextTick()
    assert.doesNotMatch(state.surfaceClass.value, /mio-tag-(clip|layered)/)
})

test('Android 树行被删除后复用相同触点编号，未松开的旧行只取消一次', async t => {
    const targets = android(t)
    const data = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }]
    const { state, props } = await mount(t, 'tree', { data }, {}, {}, targets)
    const previous = uni.getElementById
    const calls = []
    uni.getElementById = id => ({ press() { calls.push(id); return true }, release(cancelled) { calls.push(cancelled) } })
    t.after(() => {
        if (previous === undefined) delete uni.getElementById
        else uni.getElementById = previous
    })
    state.onRowTouchStart(touch(), 'a')
    props.data = [data[1]]
    await nextTick()
    assert.equal(state.activePressKey.value, null)
    assert.deepEqual(calls, [state.layerId('a'), true])
    state.onRowTouchStart(touch(), 'b')
    state.end(touch(0, true))
    assert.deepEqual(calls, [state.layerId('a'), true, state.layerId('b'), false])
})

test('Web 日历滑动后只允许新的主键鼠标或笔操作解除拦截，旧标题不会重新亮起', async t => {
    const { useCalendarPress } = await import(mioSource('shared/mio/calendar/press.ts', new Set(['WEB', 'POINTER_TEST'])))
    const node = configNode({ setup: () => useCalendarPress(() => ({ solid: '#fff', accent: '#123456' })) })
    mountConfigTree(t, node.render)
    const state = node.state
    for (const pointerType of ['mouse', 'pen']) {
        state.startHeaderPress(touch(), 'action')
        state.endPress(touch(24, true))
        state.pointerDown({ pointerType: 'touch', button: 0 })
        state.pointerDown({ pointerType, button: 2 })
        assert.equal(state.pressSuppressed.value, true)
        state.pointerDown({ pointerType, button: 0 })
        assert.equal(state.pressSuppressed.value, false)
        assert.equal(state.headerPressClass('action'), '')
    }
})
