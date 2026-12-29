import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs, reactive } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

/** 模拟真实 touchend，已离开的手指只保留在 changedTouches。 */
function touch(dx = 0, ended = false, { id = 1, dy = 0 } = {}) {
    const point = { identifier: id, clientX: 20 + dx, clientY: 32 + dy }
    return { touches: ended ? [] : [point], changedTouches: [point],
        prevented: false, preventDefault() { this.prevented = true } }
}

async function button(t, input = {}, platform = 'APP-IOS', slots = {}) {
    const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
    const theme = reactive({ isDark: false })
    let hide, show
    const vm = await mount(t, 'button', { text: '保存', ...input }, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn }, useMioTheme: () => theme
    }, slots, targets)
    const { state } = vm
    return { ...vm, targets, theme, hide, show,
        change: async patch => { Object.assign(vm.props, patch); await nextTick() },
        tap: value => { state.onTouchStart(touch()); state.onTouchEnd(touch(0, true)); state.onClick(value) } }
}

/** 编译当前平台的实际模板，分别检查可见内容和覆盖触区的原生按钮。 */
async function buttonTree({ targets, state }) {
    const { descriptor } = parse(preprocess(mioSource('components/mio-button/mio-button.uvue'), targets))
    const render = compile(descriptor.template.content, { isCustomElement: () => true })
    let tree
    await renderToString(h({ render() {
        tree = render(proxyRefs({ ...state.props, ...state, $slots: state.slots }), [])
        return tree
    } }))
    return tree.children[0]
}

async function nativeButton(vm) {
    const native = (await buttonTree(vm)).children.find(child => child.type === 'button')
    assert.ok(native, '原生按钮必须存在')
    return native
}

test('Button 轻点、移动后返回、松手才越界、双指和系统取消均按当前手势裁决', async t => {
    const { state, events, tap } = await button(t, { formType: 'submit' })
    const start = () => state.onTouchStart(touch())
    start()
    state.onTouchEnd(touch(5, true))
    state.onClick('edge')
    for (const kind of ['return', 'end', 'multi', 'cancel']) {
        start()
        assert.equal(state.surfacePressed.value, true)
        if (kind === 'return') {
            state.onTouchMove(touch(-6))
            state.onTouchMove(touch())
        }
        if (kind === 'multi') state.onTouchStart({ touches: [...touch().touches, ...touch(8, false, { id: 2 }).touches] })
        const end = touch(kind === 'end' ? 6 : 0, true)
        if (kind === 'cancel') state.cancelTouchPress(end)
        else state.onTouchEnd(end)
        assert.equal(state.surfacePressed.value, false)
        assert.equal(state.pressSuppressed.value, true)
        assert.equal(end.prevented, false)
        state.onClick('late')
        tap(kind)
    }
    assert.deepEqual(events.map(e => e[1]), ['edge', 'return', 'end', 'multi', 'cancel'])
})

test('Button 拖动只取消组件点击，各端均放行滚动并保留原生表单属性', async t => {
    mockAndroidRipple(t)
    const glass = { enabled: true, interactive: true }
    for (const platform of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']) {
        for (const props of [{}, { glass: { enabled: true } }, { glass }, { formType: 'submit' },
            { formType: 'reset' }, { glass, formType: 'submit' }]) {
            const vm = await button(t, props, platform)
            const { state, events, tap } = vm
            const action = props.formType ?? ''
            for (const withMove of [true, false]) {
                state.onTouchStart(touch())
                if (withMove) {
                    const move = touch(0, false, { dy: -42 })
                    state.onTouchMove(move)
                    assert.equal(move.prevented, false)
                    assert.equal((await nativeButton(vm)).props['form-type'], action)
                }
                const end = touch(0, true, { dy: -340 })
                state.onTouchEnd(end)
                assert.equal(end.prevented, false)
                assert.equal(state.pressed.value, false)
                assert.equal((await nativeButton(vm)).props['form-type'], action)
                state.onClick({ pointerType: 'touch' })
            }
            tap('next')
            assert.deepEqual(events, [['click', 'next']])
        }
    }
})

test('Button 中途锁定、按住时解锁、隐藏和切换外观都取消当前操作，加载失败能立即重试', async t => {
    const { state, events, tap, change, hide, show } = await button(t)
    for (const key of ['loading', 'disabled']) {
        state.onTouchStart(touch())
        await change({ [key]: true })
        assert.equal(state.pressed.value, false)
        await change({ [key]: false })
        state.onTouchEnd(touch(0, true))
        state.onClick('late')
        await change({ [key]: true })
        state.onTouchStart(touch())
        await change({ [key]: false })
        state.onTouchEnd(touch(0, true))
        state.onClick('too early')
        tap(key)
    }
    state.onTouchStart(touch())
    hide()
    await nextTick()
    assert.equal(state.pressed.value, false)
    show()
    await nextTick()
    state.onClick('hidden')
    state.onTouchStart(touch())
    await change({ variant: 'text' })
    state.onClick('old')
    tap('save')
    await change({ loading: true })
    tap('repeat')
    await change({ loading: false })
    tap('retry')
    assert.deepEqual(events.map(e => e[1]), ['loading', 'disabled', 'save', 'retry'])
})

test('Button 交互玻璃只由系统绘制按压，仍会撤销拖动；静态玻璃保留自绘反馈', async t => {
    const { state, events, change, tap } = await button(t, { glass: { enabled: true, interactive: true } })
    state.onTouchStart(touch())
    assert.equal(state.glassInteractive.value, true)
    assert.equal(state.surfacePressed.value, false)
    assert.equal(state.feedbackStyle.value, '')
    state.onTouchEnd(touch(10, true))
    state.onClick('cancelled')
    tap('glass')
    await change({ glass: { enabled: true } })
    state.onTouchStart(touch())
    assert.equal(state.surfacePressed.value, true)
    state.onTouchEnd(touch(0, true))
    state.onClick('static')
    assert.deepEqual(events, [['click', 'glass'], ['click', 'static']])
})

test('Button 轻点与拖动均不调度恢复任务，长时间拖动只拦截本次补发的点击', async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 })
    const { state, events, tap } = await button(t, { formType: 'submit' })
    const other = await button(t)
    const timer = t.mock.method(globalThis, 'setTimeout')
    tap('first')
    state.onTouchStart(touch())
    state.onTouchMove(touch(8))
    t.mock.timers.tick(1200)
    state.onTouchEnd(touch(8, true))
    state.onClick('late')
    other.state.onClick('other')
    assert.equal(timer.mock.callCount(), 0)
    t.mock.timers.tick(600)
    state.onClick('accessible')
    tap('next')
    assert.deepEqual(events, [['click', 'first'], ['click', 'accessible'], ['click', 'next']])
    assert.deepEqual(other.events, [['click', 'other']])
})

test('Button 离页未收到松手事件，返回后可再次轻点或读屏激活', async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 })
    const { state, hide, show, events, tap } = await button(t, { formType: 'submit' })
    state.onTouchStart(touch())
    hide()
    await nextTick()
    t.mock.timers.tick(2000)
    show()
    await nextTick()
    state.onClick('late')
    t.mock.timers.tick(600)
    state.onClick('accessible')
    tap('new')
    assert.deepEqual(events, [['click', 'accessible'], ['click', 'new']])
})

test('微信 Button 表单与开放能力只随禁用、加载和冷却切换，原生回调保持透传', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
    const vm = await button(t, { openType: 'getPhoneNumber', formType: 'submit', buttonId: 'login',
        phoneNumberNoQuotaToast: false, lang: 'zh_CN', sessionFrom: 'home' }, 'MP-WEIXIN')
    const file = mioSource('components/mio-button/mio-button.uvue', vm.targets)
    const source = await loadComponent(file, {}, vm.targets)
    assert.ok(source.behaviors.includes('wx://form-field-button'))
    const node = await nativeButton(vm)
    assert.equal(node.props.id, 'login')
    assert.equal(node.props.lang, 'zh_CN')
    assert.equal(node.props['session-from'], 'home')
    assert.equal(node.props['phone-number-no-quota-toast'], false)
    assert.equal(node.props['aria-label'], '保存')
    const check = async (disabled, action = '', open = '') => {
        const { props } = await nativeButton(vm)
        assert.deepEqual([props.disabled, props['form-type'], props['open-type']], [disabled, action, open])
    }
    await check(false, 'submit', 'getPhoneNumber')
    const { change, state, events } = vm
    for (const patch of [{ disabled: true }, { loading: true }, { countdown: { deadline: 18000 } }]) {
        await change(patch)
        await check(true)
        await change({ disabled: false, loading: false, countdown: undefined })
        await check(false, 'submit', 'getPhoneNumber')
    }
    state.onTouchStart(touch())
    state.onTouchMove(touch(7))
    await check(false, 'submit', 'getPhoneNumber')
    state.onTouchEnd(touch(7, true))
    state.onClick('late')
    await check(false, 'submit', 'getPhoneNumber')
    state.onTouchStart(touch())
    await change({ formType: 'reset' })
    await check(false, 'reset', 'getPhoneNumber')
    state.onTouchEnd(touch(0, true))
    // 授权回来时页面可能已经加载。透传当前平台对象，保留成功、失败和取消信息。
    await change({ loading: true })
    for (const name of ['getuserinfo', 'contact', 'getphonenumber', 'getrealtimephonenumber', 'chooseavatar',
        'opensetting', 'launchapp', 'error', 'agreeprivacyauthorization', 'chooseaddress', 'chooseinvoicetitle',
        'addgroupapp', 'subscribe', 'login', 'createliveactivity']) {
        const event = { detail: { errMsg: name + ':fail cancel' } }
        node.props['on' + name[0].toUpperCase() + name.slice(1)](event)
        assert.equal(events.length, 1)
        const [type, value] = events.pop()
        assert.equal(type, name)
        assert.equal(value, event)
    }
})

test('Button 原生名称保留完整文案和冷却数字，显式操作描述覆盖图标和插槽', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
    const text = '确认并保存这次调整到当前账号的所有设备'
    const vm = await button(t, { text, icon: 'star', formType: 'reset' })
    assert.equal((await nativeButton(vm)).children, text)
    await vm.change({ text: '', ariaLabel: '收藏', loading: true })
    const loading = await nativeButton(vm)
    assert.equal(loading.children, '收藏')
    assert.equal(loading.props.disabled, true)
    assert.equal(loading.props['form-type'], '')
    await vm.change({ ariaLabel: undefined, loading: false })
    assert.equal((await nativeButton(vm)).children, 'star')
    await vm.change({ countdown: { deadline: 19000, format: 'ss.SS 秒后重新发送' } })
    assert.equal((await nativeButton(vm)).children, '09.00 秒后重新发送')
    const slot = await button(t, { text: '', ariaLabel: '分享' }, 'APP-HARMONY', { default: () => '分享内容' })
    assert.equal((await nativeButton(slot)).children, '分享')
})

test('Web Button 只取消拖动后的组件点击，Enter 和空格仅激活一次，失焦、禁用及卸载清除按压', async t => {
    const previous = globalThis.window
    const listeners = new Set()
    globalThis.window = {
        addEventListener(name, fn) { if (name === 'blur') listeners.add(fn) },
        removeEventListener(name, fn) { if (name === 'blur') listeners.delete(fn) }
    }
    t.after(() => {
        if (previous == null) delete globalThis.window
        else globalThis.window = previous
    })
    const vm = await button(t, { formType: 'submit' }, 'WEB')
    const { web } = vm.state
    const { props } = await nativeButton(vm)
    assert.equal(props.role, 'button')
    assert.equal(props.tabindex, 0)
    assert.equal(props.style.outlineColor, vm.state.foreground.value)
    assert.equal(props.style.color, 'transparent')
    const pointer = { pointerType: 'mouse', pointerId: 1, button: 0, clientX: 8, clientY: 30 }
    assert.equal((await buttonTree(vm)).props.onClickCapture, undefined)
    const click = (pointerType = '') => vm.state.onClick({ pointerType, detail: {} })
    const key = (key, type = 'keydown', repeat = false) =>
        web.key({ key, type, repeat, currentTarget: { click }, preventDefault() {} })
    web.pointerDown(pointer)
    web.trackPointer({ ...pointer, clientX: 15, type: 'pointermove' })
    web.trackPointer({ ...pointer, type: 'pointerup' })
    click('mouse')
    assert.equal(vm.events.length, 0)
    key('Enter')
    key('Enter', 'keydown', true)
    key('Enter', 'keyup')
    key(' ')
    assert.equal(vm.state.surfacePressed.value, true)
    key(' ', 'keyup')
    assert.equal(vm.events.length, 2)
    // Web Vapor 的 button 先消费 Enter 和空格并自行触发 click，Tooltip 锚点不能再切换一次。
    for (const [key, type] of [['Enter', 'keydown'], [' ', 'keydown'], [' ', 'keyup']]) {
        web.key({ key, type, defaultPrevented: true, currentTarget: { click }, preventDefault() {} })
    }
    key(' ')
    web.key({ key: ' ', type: 'keyup', defaultPrevented: true, currentTarget: { click } })
    assert.equal(vm.state.surfacePressed.value, false)
    assert.equal(vm.events.length, 2)
    assert.equal(listeners.size, 0)
    web.pointerDown(pointer)
    for (const listener of listeners) listener()
    click('mouse')
    click()
    key(' ')
    await vm.change({ loading: true })
    const busy = await nativeButton(vm)
    assert.equal(busy.props.tabindex, -1)
    assert.equal(busy.props['aria-busy'], true)
    assert.equal(listeners.size, 0)
    click()
    await vm.change({ loading: false })
    key(' ', 'keyup')
    assert.equal(vm.events.length, 3)
    web.pointerDown(pointer)
    vm.unmount()
    assert.equal(listeners.size, 0)
})

test('窄列中两字操作和短链接先让出留白，长标题给首字和省略号留位，图标与冷却独立排版', async t => {
    mockAndroidRipple(t)
    const vm = await button(t, { text: '保存' }, 'APP-ANDROID')
    async function content() {
        const node = (await buttonTree(vm)).children.find(n => n.props?.class?.includes('mio-button-content'))
        return node.props.style ?? {}
    }
    for (const [size, width] of [['small', 26], ['medium', 30], ['large', 34]]) {
        await vm.change({ size, variant: 'link', text: '确认' })
        assert.equal((await content())['flex-shrink'], '0')
        await vm.change({ variant: 'outlined', text: 'OK' })
        assert.equal((await content())['flex-shrink'], '0')
        await vm.change({ text: '确认并保存到其他设备' })
        assert.equal((await content())['min-width'], width + 'px')
    }
    await vm.change({ icon: 'star', text: '收藏' })
    assert.equal(vm.state.shortTitle.value, false)
    assert.equal((await content())['flex-shrink'], undefined)
    await vm.change({ icon: '', countdown: { deadline: Date.now() + 60_000 } })
    assert.equal((await content())['flex-shrink'], undefined)
    await vm.change({ countdown: undefined })
    assert.equal((await content())['flex-shrink'], '0')
})

test('Button 的原生触区仅在有边框时向外延伸，切换圆角和外观时同步恢复', async t => {
    const vm = await button(t, { round: true })
    for (const variant of ['solid', 'outlined', 'filled', 'dashed', 'text', 'link']) {
        await vm.change({ variant, round: variant !== 'dashed' })
        const classes = (await nativeButton(vm)).props.class.split(' ')
        const bordered = variant === 'outlined' || variant === 'dashed'
        assert.equal(classes.includes('mio-button-native-bordered'), bordered)
        assert.equal(vm.state.buttonClass.value.includes('mio-button-borderless'), !bordered)
        assert.equal(classes.includes('mio-button-round'), variant !== 'dashed')
    }
})

test('Button 六种外观在亮暗切换后撤掉旧渐变，禁用与加载都没有多余反馈', async t => {
    const color = 'linear-gradient(to right, #1677ff, #722ed1)'
    const { state, change, theme } = await button(t, { color })
    for (const isDark of [false, true]) {
        theme.isDark = isDark
        for (const variant of ['solid', 'filled', 'outlined', 'dashed', 'text', 'link']) {
            await change({ variant, color, disabled: false })
            assert.equal(!!state.gradientStyle.value, variant === 'solid')
            assert.equal(state.rule.value.underline, variant === 'link')
            await change({ color: 'primary' })
            const foreground = state.foreground.value
            assert.equal(state.gradientStyle.value, '')
            await change({ loading: true })
            assert.equal(state.foreground.value, foreground)
            assert.equal(state.feedbackStyle.value, '')
            assert.equal(state.contentPressable.value, false)
            await change({ disabled: true, loading: false, color })
            assert.equal(state.gradientStyle.value, '')
            assert.equal(state.feedbackStyle.value, '')
            assert.equal(state.contentPressable.value, false)
            assert.notEqual(state.foreground.value, foreground)
        }
    }
})

function mockAndroidRipple(t) {
    const hooks = registerHooks({
        resolve(id, context, next) {
            if (id !== '@/uni_modules/mio-native-ripple') return next(id, context)
            const source = `
                export function pressDrawableRipple(layer, ...args) { return layer.press(...args) }
                export function releaseDrawableRipple(layer, cancelled) { layer.release(cancelled) }
                export function expandRipple() {}
                export function fadeRipple() {}
            `
            return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true }
        }
    })
    t.after(() => hooks.deregister())
}

test('Button Android 胶囊波纹只启动一次，移动、切换禁用和卸载时释放，无原生图层时回退', async t => {
    mockAndroidRipple(t)
    const { state, change, unmount } = await button(t, { round: true }, 'APP-ANDROID')
    const press = t.mock.fn(() => true), release = t.mock.fn()
    state.rippleEl.value = { press, release }
    state.onTouchStart(touch())
    assert.equal(press.mock.callCount(), 1)
    assert.deepEqual(press.mock.calls[0].arguments.slice(0, 2), [20, 32])
    assert.match(press.mock.calls[0].arguments[2], /^#[0-9a-f]{8}$/i)
    assert.equal(state.surfacePressed.value, false)
    state.onTouchMove(touch(9))
    state.onTouchEnd(touch(9, true))
    assert.deepEqual(release.mock.calls.map(call => call.arguments), [[true]])
    state.onTouchStart(touch())
    await change({ disabled: true })
    assert.equal(release.mock.callCount(), 2)
    await change({ disabled: false })
    state.rippleEl.value = null
    state.onTouchStart(touch())
    assert.equal(state.surfacePressed.value, true)
    state.onTouchEnd(touch(0, true))
    state.rippleEl.value = { press, release }
    state.onTouchStart(touch())
    state.onTouchEnd(touch(0, true))
    state.onTouchStart(touch())
    unmount()
    assert.deepEqual(release.mock.calls.map(call => call.arguments[0]), [true, true, false, true])
})
