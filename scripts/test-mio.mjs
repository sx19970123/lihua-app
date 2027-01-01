// 运行 npm run mio:test。用例覆盖脚本和状态机，原生手势、真机布局另行回归。
import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, ref } from 'vue'
import { mioSource, mount } from './mio-tests/runtime.mjs'
import './mio-tests/design.mjs'
import './mio-tests/demo-overflow.mjs'
import './mio-tests/component-overflow.mjs'
import './mio-tests/package.mjs'
import './mio-tests/config-resolve.mjs'
import './mio-tests/config-context.mjs'
import './mio-tests/config-install.mjs'
import './mio-tests/config-provider.mjs'
import './mio-tests/divider.mjs'
import './mio-tests/space.mjs'
import './mio-tests/cell-grid.mjs'
import './mio-tests/list.mjs'
import './mio-tests/tree.mjs'
import './mio-tests/card.mjs'
import './mio-tests/swipe-action.mjs'
import './mio-tests/press-feedback.mjs'
import './mio-tests/motion-lab.mjs'
import './mio-tests/motion.mjs'
import './mio-tests/motion-performance.mjs'
import './mio-tests/control-motion.mjs'
import './mio-tests/motion-gradient.mjs'
import './mio-tests/motion-morph.mjs'
import './mio-tests/motion-scene.mjs'
import './mio-tests/motion-scene-bridge.mjs'
import './mio-tests/motion-native-tracks.mjs'
import './mio-tests/motion-harmony.mjs'
import './mio-tests/motion-web-scene.mjs'
import './mio-tests/motion-pan.mjs'
import './mio-tests/motion-continuity.mjs'
import './mio-tests/motion-platform.mjs'
import './mio-tests/weixin-drag-view.mjs'
import './mio-tests/motion-transition.mjs'
import './mio-tests/collapse.mjs'
import './mio-tests/sheet.mjs'
import './mio-tests/refresh-request.mjs'
import './mio-tests/refresh-scroll.mjs'
import './mio-tests/drag-guard.mjs'
import './mio-tests/calendar.mjs'
import './mio-tests/swiper.mjs'
import './mio-tests/tabs-edge.mjs'
import './mio-tests/tabs.mjs'
import './mio-tests/steps.mjs'
import './mio-tests/pager-link.mjs'
import './mio-tests/image-cropper.mjs'
import './mio-tests/wheel-picker.mjs'
import './mio-tests/time-picker.mjs'
import './mio-tests/datetime-picker.mjs'
import './mio-tests/popover.mjs'
import './mio-tests/config-popover.mjs'
import './mio-tests/tooltip-layout.mjs'
import './mio-tests/tooltip-trigger.mjs'
import './mio-tests/tooltip.mjs'
import './mio-tests/config-tooltip.mjs'
import './mio-tests/count-to-format.mjs'
import './mio-tests/count-to.mjs'
import './mio-tests/count-to-motion.mjs'
import './mio-tests/badge.mjs'
import './mio-tests/tag.mjs'
import './mio-tests/tag-group.mjs'
import './mio-tests/checkbox-group.mjs'
import './mio-tests/choice-list.mjs'
import './mio-tests/loading.mjs'
import './mio-tests/load-more.mjs'
import './mio-tests/count-down-format.mjs'
import './mio-tests/count-down.mjs'
import './mio-tests/button.mjs'
import './mio-tests/button-countdown.mjs'
import './mio-tests/config-button.mjs'
import './mio-tests/config-switch.mjs'
import './mio-tests/config-avatar.mjs'
import './mio-tests/stepper-scale.mjs'
import './mio-tests/stepper.mjs'
import './mio-tests/icon-motion.mjs'
import './mio-tests/rate.mjs'
import './mio-tests/reaction.mjs'
import './mio-tests/avatar.mjs'
import './mio-tests/avatar-group.mjs'
import './mio-tests/empty.mjs'
import './mio-tests/illustration-svg.mjs'
import './mio-tests/illustration-player.mjs'
import './mio-tests/illustration-platform.mjs'
import './mio-tests/illustration-harmony.mjs'
import './mio-tests/text.mjs'
import './mio-tests/text-motion.mjs'
import './mio-tests/progress.mjs'
import './mio-tests/progress-config.mjs'
import './mio-tests/progress-wave.mjs'
import './mio-tests/progress-frequency.mjs'
import './mio-tests/progress-interaction.mjs'
import './mio-tests/progress-readout.mjs'
import './mio-tests/progress-visibility.mjs'
import './mio-tests/progress-circle.mjs'
import './mio-tests/progress-circle-config.mjs'
import './mio-tests/progress-circle-draw.mjs'
import './mio-tests/progress-circle-lifecycle.mjs'
import './mio-tests/slider.mjs'
import './mio-tests/slider-edge.mjs'
import './mio-tests/slider-motion.mjs'
import './mio-tests/slider-follow.mjs'
import './mio-tests/slider-eligibility.mjs'
import './mio-tests/native-slider.mjs'
import './mio-tests/preview-layout.mjs'
import './mio-tests/popover-trigger.mjs'
import './mio-tests/config-popover-trigger.mjs'
import './mio-tests/menu.mjs'
import './mio-tests/native-icons.mjs'
import './mio-tests/icon-spin.mjs'
import './mio-tests/native-segmented.mjs'
import './mio-tests/segmented-elastic.mjs'
import './mio-tests/segmented.mjs'
import './mio-tests/switch-elastic.mjs'
import './mio-tests/native-button-menu.mjs'
import './mio-tests/native-context-menu.mjs'
import './mio-tests/menu-layout.mjs'
import './mio-tests/submenu-layout.mjs'
import './mio-tests/submenus.mjs'
import './mio-tests/mask.mjs'
import './mio-tests/mask-harmony.mjs'
import './mio-tests/modal.mjs'
import './mio-tests/modal-layout.mjs'
import './mio-tests/overlay-page.mjs'

const { resolveColors, resolveSeed, lightPalette, darkPalette } = await import(mioSource('utils/mio/components/color.ts'))
const { resolveGlassOptions } = await import(mioSource('utils/mio/components/glass.ts'))
const { wheelMetrics, wheelRows } = await import(mioSource('shared/mio/wheel/size.ts'))
const { validWheelOptions, selectableIndex } = await import(mioSource('shared/mio/wheel/selection.ts'))

test('阴影随主题调整浓度，方向与模糊范围保持一致', () => {
    const parse = value => {
        const [, offset, blur, alpha] = value.match(/^0 (0|-\d+px) (\d+)px rgba\(0, 0, 0, ([\d.]+)\)$/)
        return { offset: parseInt(offset), blur: Number(blur), alpha: Number(alpha) }
    }
    let previousBlur = 0
    for (const key of ['shadowSm', 'shadowMd', 'shadowLg', 'shadowUpSm']) {
        const light = parse(lightPalette[key])
        const dark = parse(darkPalette[key])
        assert.equal(light.offset, dark.offset)
        assert.equal(light.blur, dark.blur)
        assert.ok(light.alpha > 0 && light.alpha < dark.alpha && dark.alpha <= 1)
        if (key === 'shadowUpSm') {
            assert.ok(light.offset < 0)
        } else {
            assert.equal(light.offset, 0)
            assert.ok(light.blur > previousBlur)
            previousBlur = light.blur
        }
    }
})

test('颜色表只匹配自有色名，非法渐变端点也安全回退', () => {
    for (const key of ['constructor', '__proto__', ' CONSTRUCTOR ', 'not-a-color']) {
        assert.equal(resolveSeed(key), null)
        for (const dark of [true, false]) {
            assert.equal(resolveColors(key, dark), null)
            assert.equal(resolveColors('linear-gradient(to right,' + key + ',#fff)', dark), null)
            assert.equal(resolveColors('linear-gradient(to right,#fff,' + key + ')', dark), null)
        }
    }
    assert.equal(resolveSeed(' #AbC '), '#aabbcc')
    assert.equal(resolveColors('linear-gradient(to right,#123,#abc)').backgroundImage, 'linear-gradient(to right,#112233,#aabbcc)')
    assert.ok(resolveColors('primary').solidText)
})

test('玻璃允许单色和透明色，渐变和空白不传给原生 tint', () => {
    const glass = tintColor => resolveGlassOptions({ enabled: true, interactive: true, tintColor })
    assert.equal(glass('#123456').interactive, true)
    assert.equal(glass('  #123456 ').tintColor, '#123456')
    assert.equal(glass('transparent').tintColor, 'transparent')
    for (const tint of [' ', 'linear-gradient(to right,#123,#fff)', 'RADIAL-GRADIENT(white,black)']) {
        assert.equal(glass(tint).tintColor, undefined)
    }
    assert.equal(resolveGlassOptions({ interactive: true }).interactive, false)
})

const option = value => ({ label: String(value), value })

test('滚轮忽略非有限数值，保留 0 与字符串，禁用行等距时向后吸附', () => {
    const invalid = [NaN, Infinity, -Infinity]
    for (const value of invalid) {
        assert.equal(wheelRows(value), 5)
        assert.equal(wheelMetrics(undefined, value).rowHeight, 44)
    }
    assert.equal(wheelRows(-5), 1)
    assert.equal(wheelRows(2.9), 2)
    assert.equal(wheelMetrics('small', 0).rowHeight, 24)
    const rows = validWheelOptions([...invalid, 0, '0', ''].map(option))
    assert.deepEqual(rows.map(item => item.value), [0, '0', ''])
    rows[1].disabled = true
    assert.equal(selectableIndex(rows, 1), 2)
})

test('多列滚轮加载时等值回写复用原请求，原地改动目标仍能重新选中', async t => {
    const pending = Promise.withResolvers()
    let calls = 0
    const { state, props, events } = await mount(t, 'wheel-picker-view', {
        columnCount: 2, modelValue: ['A', 0], options: [option('A')],
        loadChildren() { calls++; return pending.promise }
    })
    for (let i = 0; i < 10; i++) {
        props.modelValue = ['A', 0]
        await nextTick()
    }
    assert.equal(calls, 1)
    pending.resolve([option('0'), option(0)])
    await flush()
    assert.equal(state.columns.value[1].value, 0)
    props.modelValue[1] = '0'
    await flush()
    assert.equal(state.columns.value[1].value, '0')
    assert.deepEqual(events, [])
})

test('多列滚轮加载期间父级撤销选择，失败回写前缀后仍能重试', async t => {
    const slow = Promise.withResolvers()
    const requests = []
    const { state, props, events } = await mount(t, 'wheel-picker-view', {
        columnCount: 2, modelValue: ['A', 'A1'], options: [option('A'), option('B')],
        async loadChildren(item) {
            requests.push(item.value)
            if (item.value === 'B') return slow.promise
            if (requests.length === 3) throw new Error('加载失败')
            return [option('A1')]
        }
    })
    await flush()
    state.select(0, 'B')
    props.modelValue = ['A', 'A1']
    await flush()
    assert.deepEqual(events, [['update:modelValue', ['A']]])
    props.modelValue = ['A']
    await nextTick()
    assert.equal(state.columns.value[1].status, 'error')
    state.retry(1)
    await flush()
    slow.resolve([option('B1')])
    await flush()
    assert.deepEqual(requests, ['A', 'B', 'A', 'A'])
    assert.deepEqual(state.columns.value.map(column => column.value), ['A', 'A1'])
    assert.deepEqual(events, [['update:modelValue', ['A']], ['update:modelValue', ['A', 'A1']]])
})

test('多列滚轮同时替换数据和选中值时只请求一次，旧子列晚回不覆盖新路径', async t => {
    const old = Promise.withResolvers()
    const requests = []
    const { state, props, events } = await mount(t, 'wheel-picker-view', {
        columnCount: 2, modelValue: ['A'], options: [option('A')],
        async loadChildren(item) {
            requests.push(item.value)
            return item.value === 'A' ? old.promise : [option(NaN), option('B1')]
        }
    })
    props.options = [option('B')]
    props.modelValue = ['B']
    await flush()
    old.resolve([option('A1')])
    await flush()
    assert.deepEqual(requests, ['A', 'B'])
    assert.deepEqual(events, [['update:modelValue', ['B', 'B1']]])
    assert.deepEqual(state.columns.value.map(column => column.value), ['B', 'B1'])
})

test('无效数值不会让联动滚轮在父级回写时循环发事件', async t => {
    const { state, props, events } = await mount(t, 'wheel-picker-view', {
        columnCount: 1, options: [option(NaN), option(0)], modelValue: []
    })
    assert.deepEqual(events, [['update:modelValue', [0]]])
    props.modelValue = events[0][1]
    await nextTick()
    assert.equal(events.length, 1)
    assert.equal(state.columns.value[0].value, 0)
})

test('同一轮换树和回填部分路径时只补全一次', async t => {
    const branch = value => ({ ...option(value), children: [option(value + '1')] })
    const { props, events } = await mount(t, 'wheel-picker-view', {
        columnCount: 2, options: [branch('A')], modelValue: ['A', 'A1']
    })
    props.options = [branch('B')]
    props.modelValue = ['B']
    await nextTick()
    assert.deepEqual(events, [['update:modelValue', ['B', 'B1']]])
})

test('设置向导私有轨道切换时等值外壳样式不重复量宽，修改和清空样式后仍按新宽度定位', async t => {
    const { state, props } = await mount(t, 'components/user-setup/UserSetupTrack.uvue', { current: 0, count: 3, rootStyle: 'width: 240px' }, {
        useFormFactor: () => ({ width: ref(375), events: ref(0) })
    })
    let reads = 0, width = 240
    state.viewportEl.value = { async getBoundingClientRectAsync() { reads++; return { width } } }
    await flush()
    for (let i = 1; i <= 10; i++) {
        props.current = i % 3
        props.rootStyle = { width: '240px' }
        await flush()
        assert.equal(state.transform.value, `translateX(${-240 * props.current}px)`)
    }
    assert.equal(reads, 1)
    width = 180
    props.rootStyle.width = '180px'
    await flush()
    assert.equal(state.transform.value, 'translateX(-180px)')
    width = 320
    props.rootStyle = undefined
    await flush()
    assert.equal(state.transform.value, 'translateX(-320px)')
    assert.equal(reads, 3)
})

test('设置向导私有轨道按新的容器宽度定位，忽略过期测量并限制非法下标', async t => {
    const old = Promise.withResolvers()
    const { state, props } = await mount(t, 'components/user-setup/UserSetupTrack.uvue', { current: 4, count: 3 }, {
        useFormFactor: () => ({ width: ref(375), events: ref(0) })
    })
    let measurement = old.promise
    state.viewportEl.value = { getBoundingClientRectAsync: () => measurement }
    await nextTick()
    measurement = Promise.resolve({ width: 240 })
    state.measure()
    await flush()
    old.resolve({ width: 200 })
    await flush()
    assert.equal(state.trackStyle.value.width, '720px')
    assert.equal(state.transform.value, 'translateX(-480px)')
    props.count = NaN
    props.current = Infinity
    await nextTick()
    assert.equal(state.trackStyle.value.width, '0px')
    assert.equal(state.transform.value, 'translateX(0px)')
})

test('列表合并根样式，分隔线支持零缩进且无效值回退，关闭按压反馈仍可点击', async t => {
    const list = await mount(t, 'list', { rootStyle: ['width: 80px', { width: '60px' }] })
    assert.equal(list.state.resolvedRootStyle.value.width, '60px')
    const { state, props, events } = await mount(t, 'list-item', { hover: false, dividerInset: 0 })
    assert.equal(state.hoverClass.value, 'none')
    state.onClick()
    assert.deepEqual(events, [['click']])
    assert.equal(state.lineStyle.value.left, '0px')
    assert.equal(state.iconLineStyle.value.left, '0px')
    props.dividerInset = Infinity
    await nextTick()
    const inset = parseFloat(state.lineStyle.value.left)
    assert.ok(inset > 0 && Number.isFinite(inset))
    assert.ok(parseFloat(state.iconLineStyle.value.left) > inset)
})

test('自定义分页插槽的旧回调只能在对应状态触发', async t => {
    const { state, props, events } = await mount(t, 'load-more')
    state.retry()
    state.loadMore()
    for (const status of ['loading', 'complete', 'error']) {
        props.status = status
        await nextTick()
        state.loadMore()
        state.retry()
    }
    assert.deepEqual(events, [['load-more'], ['retry']])
})

test('切换列表时放行新请求，上一页迟到的失败不能污染新页脚', async t => {
    const old = Promise.withResolvers()
    const next = Promise.withResolvers()
    let calls = 0
    const { state, props } = await mount(t, 'refresh-scroll', {
        sourceKey: 'A', refresh: async () => {}, loadMore: () => old.promise
    })
    const pending = state.loadNext()
    props.sourceKey = 'B'
    props.loadMore = () => { calls++; return next.promise }
    await nextTick()
    state.onReachBottom()
    state.onReachBottom()
    old.reject(new Error('旧列表请求失败'))
    await pending
    assert.equal(calls, 1)
    assert.equal(state.footerStatus.value, 'loading')
    next.resolve()
    await flush()
    assert.equal(state.footerStatus.value, 'idle')
})

test('移除分页器、重新启用和卸载后隔离在途请求', async t => {
    const old = Promise.withResolvers()
    const { state, props, events, unmount } = await mount(t, 'refresh-scroll', {
        refresh: async () => {}, loadMore: () => old.promise
    })
    const pending = state.loadNext()
    props.loadMore = undefined
    await nextTick()
    props.loadMore = async () => {}
    await nextTick()
    old.reject(new Error('上一轮失败'))
    await pending
    assert.equal(state.footerStatus.value, 'idle')
    const afterRemoval = state.loadNext()
    unmount()
    await afterRemoval
    assert.deepEqual(events, [])
})

// 用可控矩形模拟没有尺寸观察器的环境。
async function scroll(t, actions) {
    const component = await mount(t, 'refresh-scroll', { refresh: async () => {}, ...actions })
    const { state } = component
    let content = 200
    state.scrollElement.value = { getBoundingClientRectAsync: async () => ({ height: 300 }) }
    state.contentElement.value = { getBoundingClientRectAsync: async () => ({ height: content }) }
    return { ...component, resize: height => { content = height } }
}

test('短列表仍在底部时不发布假变化，旧量测不得覆盖新的滚动高度', async t => {
    const { state, events, resize } = await scroll(t, { loadMore: async () => resize(250) })
    await state.measureBottom()
    await state.loadNext()
    await flush()
    assert.deepEqual(events, [['bottom-change', true]])
    resize(550)
    await state.measureBottom()
    const pending = state.measureBottom()
    state.onScroll({ detail: { scrollTop: 250, scrollHeight: 900 } })
    await pending
    assert.deepEqual(events, [['bottom-change', true], ['bottom-change', false]])
})

test('刷新重测短列表，未收到 restore 也能继续加载，非有限阈值回落默认值', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let calls = 0
    const { state, resize, events } = await scroll(t, {
        refresh: async () => resize(120), loadMore: async () => { calls++ },
        refreshThreshold: NaN, lowerThreshold: Infinity, refreshHeaderHeight: -Infinity
    })
    resize(600)
    await state.measureBottom()
    assert.equal(state.threshold.value, 80)
    assert.equal(state.bottomThreshold.value, 50)
    assert.equal(state.headerHeight.value, 56)
    state.onPulling({ detail: { dy: 98 } })
    await state.onRefresh()
    await flush()
    assert.deepEqual(events, [['bottom-change', true]])
    await state.loadNext()
    assert.equal(calls, 0)
    t.mock.timers.tick(1000)
    await state.loadNext()
    assert.equal(calls, 1)
})

test('弹窗首次渲染前取消也能结算并打开下一条，卸载释放剩余请求', async t => {
    const { Modal } = await import(mioSource('components/mio-modal/modal.ts'))
    const page = {}
    globalThis.getCurrentPages = () => [page]
    t.after(() => { delete globalThis.getCurrentPages })
    const { state, unmount } = await mount(t, 'components/mio-modal/modal-host.uvue', {}, {
        getCurrentInstance: () => ({ proxy: { $page: page } })
    })
    const first = Modal.show({ title: 'A' })
    globalThis.getCurrentPages = () => [{ $page: page }]
    Modal.hide()
    const second = Modal.show({ title: 'B' })
    const third = Modal.show({ title: 'C' })
    await nextTick()
    assert.equal(state.current.value.options.title, 'B')
    assert.equal(state.visible.value, true)
    assert.deepEqual(await first, { action: 'cancel' })
    unmount()
    assert.deepEqual(await Promise.all([second, third]), [{ action: 'cancel' }, { action: 'cancel' }])
})

test('取消裁剪后立刻换源，旧退场事件不得关闭新图', async () => {
    const { createCropSession } = await import(mioSource('components/mio-image-cropper/core/crop-session.ts'))
    const results = [], props = { src: 'A' }
    const ctx = { image: ref(null), edit: ref(null), cancelGesture() {}, clear() {} }
    const crop = createCropSession(props, null, ctx, { finish() {} }, value => results.push(value), assert.fail)
    crop.cancel()
    props.src = 'B'
    crop.restart()
    crop.onTransitionLeave()
    assert.equal(crop.visible.value, true)
    assert.deepEqual(results, [])
    crop.cancel()
    crop.onTransitionLeave()
    crop.onTransitionLeave()
    assert.deepEqual(results, [null])
    crop.dispose()
})

test('改密保存中拒绝重复提交和后退，成功只记住本次提交的快照', async t => {
    const reply = Promise.withResolvers()
    const requests = [], remembered = []
    const { state, events } = await mount(t, 'components/user-setup/UserSetupResetPassword.uvue', {}, {
        updatePassword: payload => { requests.push(payload); return reply.promise },
        updateRememberedPassword: value => remembered.push(value),
        toast: assert.fail, toastRequestError: assert.fail
    })
    Object.assign(state.password, { oldPassword: 'first-value', newPassword: 'next-value', confirmPassword: 'next-value' })
    const pending = state.handleNext()
    state.handlePrev()
    await state.handleNext()
    assert.deepEqual(events, [])
    assert.equal(requests.length, 1)
    state.password.newPassword = 'changed'
    reply.resolve({ code: 200 })
    await pending
    assert.equal(requests[0].newPassword, 'next-value')
    assert.deepEqual(remembered, ['next-value'])
    assert.deepEqual(events, [['next']])
})

test('设置向导拒绝非当前步骤的前进、后退和重复提交', async t => {
    const removed = []
    const { state } = await mount(t, 'pages/user-setup/UserSetup.uvue', {}, {
        onLoad() {}, onBackPress() {}, useUserStore: () => ({}), webSocket: {},
        toastRequestError: assert.fail, getToken: assert.fail, clearData: assert.fail,
        getData: () => ['UserSetupResetPassword', 'UserSetupUserBasics'],
        removeDataItem: step => removed.push(step)
    })
    state.handleNext('start')
    state.handleNext('start')
    state.handlePrev('UserSetupUserBasics')
    assert.equal(state.current.value, 1)
    state.handleNext('UserSetupResetPassword')
    state.handleNext('UserSetupResetPassword')
    state.handlePrev('UserSetupResetPassword')
    assert.equal(state.current.value, 2)
    assert.deepEqual(removed, ['UserSetupResetPassword'])
})

test('编辑资料时异步校验与保存使用同一快照，卸载后停止后续请求', async t => {
    const checked = [], saved = []
    let pending = Promise.withResolvers()
    const { state, events, unmount } = await mount(t, 'components/user-setup/UserSetupUserBasics.uvue', {}, {
        toast: assert.fail, toastRequestError: assert.fail, getDictLabel: () => '',
        initDict: () => ({ user_gender: ref([]) }), useUserStore: () => ({ async initUserInfo() {} }),
        checkPhoneNumber: () => pending.promise,
        checkEmail: async email => { checked.push(email); return { data: true } },
        saveBasics: async payload => { saved.push(payload); return { code: 200 } }
    })
    state.nickname.value = 'test'
    state.phoneNumber.value = '13800000000'
    state.email.value = 'start@example.test'
    const request = state.handleNext()
    state.handlePrev()
    state.email.value = 'changed@example.test'
    pending.resolve({ data: true })
    await request
    assert.deepEqual(events, [['next']])
    assert.deepEqual(checked, ['start@example.test'])
    assert.equal(saved[0].email, 'start@example.test')
    pending = Promise.withResolvers()
    const late = state.handleNext()
    unmount()
    pending.resolve({ data: true })
    await late
    assert.equal(checked.length, 1)
    assert.equal(saved.length, 1)
})
