import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs, reactive, ref } from 'vue'
import { frameClock } from './motion-view.mjs'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'
import { sampleFor, scenes } from '../../pages/component/motion/scenes.ts'
import { bindMorph, morphModes, morphStyle, morphTarget, playMorph } from '../../laboratory/motion/morph.ts'

async function lab(t, theme = { isDark: false }) {
    let hide, show
    const { state, unmount } = await mount(t, 'pages/component/motion.uvue', {}, {
        scenes, sampleFor, morphModes, morphTarget, useMioTheme: () => theme, onHide(fn) { hide = fn }, onShow(fn) { show = fn }
    })
    return { page: proxyRefs(state), hide, show, unmount }
}

test('液态文字融合十组输入独立复位，手势隐藏播放操作，连续打断依次换目标', async t => {
    const { page, hide, show } = await lab(t)
    page.selectRoute('original')
    page.selectScene('morph')
    await nextTick()
    assert.deepEqual(page.routes.map(x => x.value), ['auto', 'script'])
    assert.equal(page.original, false)
    assert.equal(page.variants.length, 10)
    assert.ok(page.controls.some(c => c.id === 'middle'))
    for (const { value, hint } of morphModes) {
        page.selectVariant(value)
        await nextTick()
        assert.equal(page.hint, hint)
        assert.equal(page.sample.mode, value)
        assert.equal(page.sample.trigger, 0)
        assert.equal(page.action, value === 'pan' ? '' : '变为 456')
        page.advance()
        if (value === 'pan') assert.equal(page.sample.trigger, 0)
        else if (value === 'interrupt') {
            assert.equal(page.action, '变为 789')
            page.advance()
            assert.equal(page.action, '变为 123')
        } else assert.equal(page.action, '变为 123')
    }
    page.setSlow(true)
    page.setOption(true)
    hide()
    show()
    await nextTick()
    assert.deepEqual(page.sample, sampleFor('morph', true, 0, 'interrupt'))
    assert.equal(page.slow, true)
    page.selectScene('gradient')
    await nextTick()
    assert.equal(page.controls.length, 4)
})

// 让 Vue 等到组件自己的挂载信号，随后使用真实时间线和可控时钟，只替换最终绘制器。
async function morphStage(t, mode, platform = 'WEB', fallback = false) {
    const targets = new Set(platform === 'APP-IOS' ? ['APP', platform] : [platform])
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/engine.ts', targets))
    const { advance, clock, frames } = frameClock()
    const near = ref(true), theme = reactive({ isDark: false })
    const paints = [], requests = [], plans = [], changes = []
    const scope = { native: true }
    const tick = Promise.withResolvers()
    const owner = platform === 'APP-IOS' ? {} : { $scope: scope, $nextTick: () => tick.promise }
    const service = {
        path: platform === 'APP-IOS' ? 'ios' : platform === 'WEB' ? 'web' : 'weixin',
        attachMorph(node, plan, context) {
            plans.push({ node, plan, context })
            if (fallback) return 'undefined class: 旧插件'
            return { path: service.path, write() {}, retarget(value) { changes.push(value) }, dispose() {} }
        },
        submit() { return '测试通用时钟' }
    }
    const createMotion = options => {
        const fx = createMotionEngine(options, service, clock)
        const mount = fx.morphText
        fx.morphText = (...args) => { const item = mount(...args); paints.push(item); return item }
        return fx
    }
    const { state, props, events, unmount } = await mount(t, 'laboratory/motion/morph-stage.uvue', {
        run: 9, speed: 1, driver: 'auto', sample: sampleFor('morph', true, 0, mode)
    }, {
        createMotion, bindMorph, playMorph, morphStyle, morphTarget,
        getCurrentInstance: () => ({ uid: 28, proxy: owner }), nextTick: () => tick.promise,
        useProgressVisibility: () => near, useMioTheme: () => theme, readElementRect: async () => ({}),
        uni: { getWindowInfo: () => ({ pixelRatio: 2 }), createCanvasContextAsync: request => requests.push(request) }
    }, {}, targets)
    state.host.value = { style: { setProperty(key, value) { this[key] = value } } }
    state.area.value = {}
    tick.resolve()
    await nextTick()
    await nextTick()
    if (platform !== 'APP-IOS') {
        assert.equal(requests.length, 1)
        assert.equal(requests[0].component, platform === 'MP-WEIXIN' ? scope : owner)
    }
    const trigger = async step => {
        props.sample = sampleFor('morph', true, step, mode)
        await nextTick()
    }
    const open = () => requests[0].success({ getContext() { return { prepared: true } } })
    const change = async (mode, run, step = 0) => {
        props.run = run
        props.sample = mode ? sampleFor('morph', false, step, mode) : null
        await nextTick()
        await nextTick()
    }
    return { near, theme, paints, frames, plans, changes, requests, advance, events, unmount, trigger, open, change,
        view: proxyRefs(state), status: () => events.filter(e => e[0] === 'status').at(-1)?.[2] }
}

test('微信复位后复用同一张画布，迟到的获取请求、手势和时间线都不能覆盖新一轮', async t => {
    const stage = await morphStage(t, 'liquid', 'MP-WEIXIN')
    await stage.change(null, 10)
    await stage.change('dots', 10)
    assert.equal(stage.requests.length, 2)
    stage.open()
    assert.equal(stage.paints.length, 0)
    stage.requests[1].success({ getContext: () => ({ prepared: true }) })
    assert.equal(stage.paints.length, 1)
    await stage.trigger(1)
    stage.advance(100)
    assert.equal(stage.frames.size, 1)
    await stage.change('pan', 11)
    assert.equal(stage.frames.size, 0)
    assert.equal(stage.paints[0].active, false)
    assert.ok(stage.view.command)
    await stage.change(null, 12)
    assert.equal(stage.view.command, '')
    assert.equal(stage.paints[1].active, false)
    for (let run = 13; run <= 40; run++) await stage.change('liquid', run)
    assert.equal(stage.requests.length, 2)
    assert.ok(stage.plans.every(plan => plan.context === stage.plans[0].context))
    assert.equal(stage.paints.filter(p => p.active).length, 1)
    await stage.trigger(1)
    stage.advance(600)
    assert.deepEqual(stage.events.filter(e => e[0] === 'signal'), [['signal', 40, '完成 · 456']])
    stage.unmount()
    assert.ok(!stage.paints.some(p => p.active))
})

test('画布晚就绪只回放最后一次选择，卸载后不再接管微信节点或写事件', async t => {
    const run = await morphStage(t, 'interrupt', 'MP-WEIXIN')
    await run.trigger(1)
    await run.trigger(2)
    assert.equal(run.view.text, '789')
    assert.equal(run.view.ready, false)
    run.open()
    assert.equal(run.view.ready, true)
    assert.equal(run.plans[0].context.prepared, true)
    assert.deepEqual(run.changes, ['789'])
    run.advance(260)
    await run.trigger(3)
    assert.deepEqual(run.changes, ['789', '123'])
    run.advance(900)
    assert.deepEqual(run.events.filter(e => e[0] === 'signal'), [['signal', 9, '完成 · 123']])
    run.unmount()
    assert.equal(run.frames.size, 0)
    assert.equal(run.paints[0].active, false)
    const stale = await morphStage(t, 'liquid', 'MP-WEIXIN')
    stale.unmount()
    stale.open()
    assert.deepEqual([stale.events.length, stale.plans.length], [0, 0])
})

test('Vapor 没有实例 $nextTick 也能准备文字层，旧基座显示最新目标，不留下时间线', async t => {
    const run = await morphStage(t, 'liquid', 'APP-IOS', true)
    assert.equal(run.status()?.path, '静态文字')
    assert.match(run.status().reason, /基座/)
    await run.trigger(1)
    assert.equal(run.view.text, '456')
    assert.equal(run.view.ready, false)
    assert.equal(run.frames.size, 0)
    assert.equal(run.plans[0].context, undefined)
})

test('虚化先于换字，离屏自动暂停只自动恢复自己的任务，中点在切色和反向后保持', async t => {
    const run = await morphStage(t, 'fade')
    run.open()
    await run.trigger(1)
    run.advance(180)
    const paint = run.paints[0]
    assert.deepEqual([paint.value, paint.blur], [0, 4])
    run.near.value = false
    await nextTick()
    assert.equal(run.status().state, 'paused')
    run.advance(600)
    run.near.value = true
    await nextTick()
    assert.equal(run.status().state, 'running')
    run.view.control('middle')
    assert.deepEqual([paint.value, paint.blur], [.5, 4])
    run.near.value = false
    await nextTick()
    run.theme.isDark = true
    await nextTick()
    run.near.value = true
    await nextTick()
    const fresh = run.paints.at(-1)
    assert.equal(paint.active, false)
    assert.deepEqual([fresh.value, fresh.blur, run.status().state], [.5, 4, 'paused'])
    run.view.control('reverse')
    run.view.control('toggle')
    run.advance(300)
    assert.deepEqual([fresh.value, fresh.blur, run.status().rewound], [0, 0, true])
    assert.equal(run.view.text, '123')
    assert.deepEqual(run.events.filter(e => e[0] === 'signal'), [['signal', 9, '反向完成']])
})

test('Motion 调试页每次只挂载当前场景的参考实现，切换条件会改变输入', async t => {
    const { page } = await lab(t)
    const path = 'pages/component/motion/reference.uvue'
    const { descriptor } = parse(preprocess(new URL('../../' + path, import.meta.url)))
    const render = compile(descriptor.template.content, { isCustomElement: () => true, comments: false })
    const markers = {
        transition: 'mio-transition', sequence: 'IconMotionView', loop: 'mio-text', drag: 'mio-slider',
        elastic: 'mio-switch', value: 'mio-count-to', layout: 'mio-resize-transition', draw: 'mio-progress-circle'
    }
    assert.deepEqual(new Set(page.options.map(item => item.value)), new Set([...Object.keys(markers), 'deck', 'gradient', 'morph']))
    for (const option of page.options.filter(item => item.value in markers)) {
        page.selectScene(option.value)
        await nextTick()
        assert.equal(page.sample.id, option.value)
        page.advance()
        const initial = page.sample
        page.setOption(true)
        await nextTick()
        page.advance()
        assert.notDeepEqual(page.sample, initial)
        const { state, unmount } = await mount(t, path, { sample: page.sample, run: page.run })
        const context = proxyRefs({ ...state, sample: page.sample })
        const html = await renderToString(h(() => render(context, [])))
        const found = Object.values(markers).filter(tag => html.includes('<' + tag + ' '))
        assert.deepEqual(found, [markers[option.value]])
        unmount()
    }
})

test('Motion 调试页连续反向保持同一实例，复位保留条件并拒收上一轮事件', async t => {
    const { page } = await lab(t)
    page.selectScene('value')
    page.setOption(true)
    await nextTick()
    const run = page.run
    assert.equal(page.sample.target, 8)
    page.advance()
    assert.equal(page.sample.target, 100)
    page.advance()
    assert.equal(page.sample.target, 8)
    assert.equal(page.run, run)
    for (let i = 0; i < 7; i++) page.onSignal(run, String(i))
    assert.deepEqual(page.entries.map(item => item.text), ['6', '5', '4', '3', '2'])
    page.advance()
    page.reset()
    assert.equal(page.mounted, false)
    await nextTick()
    assert.equal(page.mounted, true)
    assert.equal(page.sample.mode, 'roll')
    assert.equal(page.sample.target, 8)
    page.onSignal(run, '迟到的 finish')
    assert.equal(page.entries.length, 1)
})

test('Motion 调试页切换、隐藏或卸载能作废待挂载的循环，手势场景只接受直接操作', async t => {
    const { page, hide, show, unmount } = await lab(t)
    page.selectScene('loop')
    await nextTick()
    page.advance()
    assert.equal(page.sample.active, false)
    page.reset()
    hide()
    await nextTick()
    assert.equal(page.mounted, false)
    show()
    page.selectScene('elastic')
    page.selectScene('drag')
    await nextTick()
    assert.equal(page.mounted, true)
    assert.equal(page.sample.id, 'drag')
    assert.equal(page.sample.initial, 60)
    assert.equal(page.action, '')
    page.advance()
    assert.equal(page.step, 0)
    page.selectScene('loop')
    unmount()
    await nextTick()
    assert.equal(page.mounted, false)
})

test('Motion 调试页重复触发接力时保留交错间隔，只有末项发射粒子，旧起跳无效', async t => {
    const { state, props, events } = await mount(t, 'pages/component/motion/reference.uvue',
        { sample: sampleFor('sequence', true, 1), run: 5 })
    assert.deepEqual(state.motions.value.map(item => item.delay), [0, 70, 140, 210])
    assert.deepEqual(state.motions.value.map(item => item.particles), [0, 0, 0, 6])
    props.sample = sampleFor('sequence', true, 2)
    await nextTick()
    state.onLaunch(1, 3)
    assert.equal(events.length, 0)
    state.onLaunch(2, 3)
    assert.deepEqual(events, [['signal', 5, 'launch · 第 4 颗起跳']])
})

test('Motion 路径切换卸载旧场景，强制兼容、慢放与复位的状态互不串用', async t => {
    const { page, hide, show } = await lab(t)
    assert.deepEqual(page.routes.map(r => r.value), ['original', 'auto', 'script'])
    assert.equal(page.route, 'auto')
    page.setOption(true)
    page.setSlow(true)
    await nextTick()
    const first = page.run
    assert.equal(page.sample.preset, 'modal')
    page.onStatus(first, { state: 'running', path: 'iOS 图层' })
    assert.equal(page.playing, true)
    page.selectRoute('script')
    assert.equal(page.mounted, false)
    page.onStatus(first, { state: 'running', path: '旧任务' })
    await nextTick()
    assert.equal(page.path, '待触发')
    assert.equal(page.playing, false)
    assert.equal(page.sample.preset, 'modal')
    assert.equal(page.slow, false)
    page.onStatus(page.run, { state: 'running', path: '通用时钟', reason: '选择兼容' })
    assert.equal(page.reason, '选择兼容')
    page.selectRoute('original')
    await nextTick()
    page.onStatus(page.run, { state: 'running', path: '不可见的任务' })
    assert.equal(page.original, true)
    assert.equal(page.playing, false)
    assert.equal(page.reason, '')
    hide()
    show()
    await nextTick()
    assert.equal(page.route, 'original')
    assert.equal(page.sample.preset, 'modal')
})

test('Motion 反向完成后按主按钮重新前往原终点，控件只向当前任务转发命令', async t => {
    const { page } = await lab(t)
    const calls = []
    page.stage = { control: name => calls.push(name) }
    page.control('toggle', '暂停')
    assert.equal(page.action, '退场')
    page.advance()
    page.onStatus(page.run, { path: 'iOS 图层', state: 'running' })
    page.control('toggle', '暂停')
    page.onStatus(page.run, { path: 'iOS 图层', state: 'paused' })
    assert.equal(page.controls[0].label, '继续')
    page.control('reverse', '反向')
    page.control('toggle', '继续')
    page.onStatus(page.run, { path: 'iOS 图层', state: 'finished', rewound: true })
    assert.equal(page.action, '退场')
    const former = page.sample
    page.advance()
    assert.notEqual(page.sample, former)
    assert.equal(page.sample.show, false)
    assert.equal(page.action, '入场')
    page.control('finish', '结束')
    assert.deepEqual(calls, ['toggle', 'reverse', 'toggle'])
})

test('Motion 轨道量测晚于卸载返回时不绑定手势，运行中的循环在卸载时释放', async t => {
    const measurement = Promise.withResolvers()
    let binds = 0, disposed = 0
    const path = 'pages/component/motion/stage.uvue'
    const api = {
        fromTo() { return { state: 'running', path: 'ios' } },
        bindDrag() { binds++ },
        dispose() { disposed++ }
    }
    const mocks = {
        createMotion: () => api, numberOutput: () => ({}), circleOutput: () => ({}),
        sequence() {}, transition() {}, sweep() {}, readElementRect: () => measurement.promise,
        observeElementSize: () => null
    }
    const input = id => ({ run: 1, driver: 'auto', speed: 1, sample: sampleFor(id, false, 0) })
    const drag = await mount(t, path, input('drag'), mocks)
    drag.unmount()
    measurement.resolve({ width: 220 })
    await nextTick()
    assert.equal(binds, 0)
    assert.equal(drag.events.length, 0)
    const widths = [200, 420]
    const loop = await mount(t, path, input('loop'), { ...mocks, readElementRect: async () => ({ width: widths.shift() }) })
    // prepare 先让出一轮 Vue 更新，再等待两次异步量测的 Promise.all。
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(loop.events.at(-1)?.[2].path, 'iOS 图层')
    loop.unmount()
    assert.equal(disposed, 2)
})

test('Motion 收展读取完整自然高度，快速收起不再量测或按行数推算', async t => {
    const heights = [19, 86.5], targets = []
    const stage = await mount(t, 'pages/component/motion/stage.uvue',
        { run: 1, driver: 'auto', speed: 1, sample: sampleFor('layout', true, 0) }, {
            createMotion: () => ({
                set(_, frame) { targets.push(frame.height) },
                to(_, frame) {
                    targets.push(frame.height)
                    return { state: 'running', path: 'script' }
                },
                dispose() {}
            }),
            numberOutput: () => ({}), circleOutput: () => ({}),
            sequence() {}, transition() {}, sweep() {}, readElementRect: async () => ({ height: heights.shift() }),
            observeElementSize: () => null
        })
    await new Promise(resolve => setImmediate(resolve))
    const state = proxyRefs(stage.state)
    state.body = { style: { getPropertyValue: () => '36px' } }
    stage.props.sample = sampleFor('layout', true, 1)
    await nextTick()
    stage.props.sample = sampleFor('layout', true, 2)
    await nextTick()
    assert.deepEqual(targets, [19, 86.5, 19])
})

test('划卡只保留自动与强制兼容，隐藏、复位或切换场景会清除旧选择', async t => {
    const { page, hide, show } = await lab(t)
    page.selectRoute('original')
    page.selectScene('deck')
    await nextTick()
    assert.deepEqual([page.sample, page.route, page.routes.map(r => r.value)],
        [{ id: 'deck', threshold: 52 }, 'auto', ['auto', 'script']])
    page.selectRoute('original')
    assert.equal(page.route, 'auto')
    page.setOption(true)
    const previous = page.run
    await nextTick()
    assert.equal(page.sample.threshold, 76)
    assert.match(page.hint, /76 px/)
    assert.doesNotMatch(page.hint, /52 px/)
    hide()
    show()
    await nextTick()
    page.onSignal(previous, '选择 · 右')
    assert.equal(page.entries.length, 1)
    page.selectScene('drag')
    page.selectRoute('original')
    await nextTick()
    assert.equal(page.original, true)
})

test('扫光只支持 Motion 与强制兼容，隐藏后废弃旧回调，慢放和光条条件在重播时保留', async t => {
    const { page, hide, show } = await lab(t)
    page.selectRoute('original')
    page.selectScene('gradient')
    await nextTick()
    assert.deepEqual(page.routes.map(r => r.value), ['auto', 'script'])
    assert.equal(page.route, 'auto')
    page.setSlow(true)
    page.setOption(true)
    await nextTick()
    page.advance()
    assert.deepEqual(page.sample, { id: 'gradient', trigger: 1, mask: true })
    const run = page.run
    hide()
    page.onStatus(run, { path: 'Web 动画', state: 'running' })
    assert.equal(page.mounted, false)
    show()
    await nextTick()
    assert.deepEqual([page.mounted, page.slow, page.sample.mask, page.sample.trigger], [true, true, true, 0])
    page.onStatus(run, { path: '迟到', state: 'running' })
    assert.equal(page.playing, false)
})

// 用相同的场景切换检查页面重挂、舞台量测和划卡绑定各自等待的渲染时机。
async function checkSceneTicks(t, targets, ticks) {
    const weixin = targets.has('MP-WEIXIN')
    const mocks = { ...ticks, useMioTheme: () => ({ isDark: true }) }
    const { state } = await mount(t, 'pages/component/motion.uvue', {}, {
        ...mocks, scenes, sampleFor, morphModes, morphTarget, onHide() {}, onShow() {}
    }, {}, targets)
    const page = proxyRefs(state)
    page.selectScene('gradient')
    assert.equal(page.mounted, false)
    await nextTick()
    assert.equal(page.mounted, true)
    let measured = 0
    await mount(t, 'pages/component/motion/stage.uvue', {
        run: page.run, driver: 'auto', speed: 1, sample: page.sample
    }, {
        ...mocks, createMotion: () => ({ dispose() {} }), numberOutput: () => ({}), circleOutput: () => ({}),
        sequence() {}, transition() {}, sweep: () => '静态文字',
        readElementRect: async () => { measured++ }
    }, {}, targets)
    await nextTick()
    assert.equal(measured, 1)
    page.selectScene('deck')
    await nextTick()
    assert.equal(page.mounted, true)
    const deck = await mount(t, 'laboratory/motion/swipe-deck.uvue', {
        run: page.run, driver: 'auto', threshold: page.sample.threshold
    }, {
        ...mocks, uni: { getWindowInfo: () => ({ windowWidth: 375 }) },
        createMotion: () => ({ dispose() {} }), bindDeck: () => ({ active: true, path: weixin ? 'weixin' : 'script' })
    }, {}, targets)
    await nextTick()
    assert.equal(deck.events[0]?.[2]?.path, weixin ? '微信 WXS' : '通用手势')
}

test('微信旧页面更新未结束时，新页面仍能挂载扫光并切换到划卡', async t => {
    await checkSceneTicks(t, new Set(['MP-WEIXIN']), { nextTick: () => new Promise(() => {}) })
})

test('iOS Vapor 实例没有 $nextTick 时，页面、扫光和划卡使用 Vue 的 nextTick', async t => {
    const tick = t.mock.fn(nextTick)
    await checkSceneTicks(t, new Set(['APP', 'APP-IOS']), {
        getCurrentInstance: () => ({ proxy: {} }), nextTick: tick
    })
    assert.equal(tick.mock.callCount(), 4)
})

test('调试页仅在暗色扫光时换用卡片底色，切换场景或回到亮色时恢复', async t => {
    const { reactive } = await import('vue')
    const theme = reactive({ isDark: true })
    const { page } = await lab(t, theme)
    const { descriptor } = parse(preprocess(new URL('../../pages/component/motion.uvue', import.meta.url)))
    const render = compile(descriptor.template.content, { isCustomElement: () => true, comments: false })
    const darkStage = async () => (await renderToString(h(() => render(page, [])))).includes('motion-sweep-dark')
    assert.equal(await darkStage(), false)
    page.selectScene('gradient')
    await nextTick()
    assert.equal(await darkStage(), true)
    theme.isDark = false
    assert.equal(await darkStage(), false)
    theme.isDark = true
    page.selectScene('loop')
    await nextTick()
    assert.equal(await darkStage(), false)
})

test('扫光保持亮色配色，暗色底字可读且与高光有明显亮度差，重播和换色释放旧层', async t => {
    const { reactive } = await import('vue')
    const { darkPalette, lightPalette, readableColorOn } = await import(mioSource('utils/mio/components/color.ts'))
    const theme = reactive({ isDark: false })
    const calls = [], colors = []
    const api = {
        to(paints, settings) {
            calls.push([paints.length, settings.duration, settings.repeat])
            return { path: 'web', state: 'running', pause() {}, seek() {}, resume() {} }
        },
        dispose() { calls.push('dispose') }
    }
    const stage = await mount(t, 'pages/component/motion/stage.uvue', {
        run: 1, driver: 'auto', speed: .25, sample: sampleFor('gradient', true, 0)
    }, {
        createMotion: () => api, numberOutput: () => ({}), circleOutput: () => ({}),
        sequence() {}, transition() {}, readElementRect: async () => ({ width: 120 }),
        useMioTheme: () => theme,
        sweep(fx, label, bar, palette) {
            assert.equal(fx, api)
            colors.push(palette)
            return [{}, {}]
        }
    })
    await new Promise(resolve => setImmediate(resolve))
    const shot = [2, 7200, -1]
    assert.deepEqual(calls, [shot])
    assert.deepEqual([colors[0].base, colors[0].glint], [lightPalette.secondaryColor, lightPalette.fourthColor])
    theme.isDark = true
    await nextTick()
    const { base, glint, primary, primaryText } = colors[1]
    assert.equal(glint, darkPalette.emphasisColor)
    assert.equal(readableColorOn(base, darkPalette.emphasisBg), base)
    assert.equal(readableColorOn(base, glint, 3), base)
    assert.deepEqual([primary, primaryText], [darkPalette.primary, darkPalette.primaryText])
    stage.props.sample = sampleFor('gradient', true, 1)
    await nextTick()
    stage.unmount()
    assert.deepEqual(calls, [shot, 'dispose', shot, 'dispose', shot, 'dispose'])
})

test('扫光离屏暂停、回屏续播，手动暂停与取消跨主题保留，隐藏期间不再重启', async t => {
    const { reactive, ref } = await import('vue')
    const theme = reactive({ isDark: false }), near = ref(true)
    let runs = 0, current
    const api = {
        to(_, { onCancel }) {
            runs++
            current = {
                path: 'web', state: 'running', time: 730,
                pause() { this.state = 'paused' }, resume() { this.state = 'running' },
                seek(value) { this.time = value }, cancel() { this.state = 'cancelled'; onCancel() }
            }
            return current
        },
        dispose() {}
    }
    const stage = await mount(t, 'pages/component/motion/stage.uvue', {
        run: 11, driver: 'auto', speed: 1, sample: sampleFor('gradient', false, 0)
    }, {
        createMotion: () => api, numberOutput: () => ({}), circleOutput: () => ({}),
        sequence() {}, transition() {}, readElementRect: async () => ({ width: 120 }),
        useMioTheme: () => theme, useProgressVisibility: () => near, sweep: () => [{}]
    })
    await new Promise(resolve => setImmediate(resolve))
    const visibility = async value => { near.value = value; await nextTick() }
    await visibility(false)
    assert.equal(current.state, 'paused')
    await visibility(true)
    assert.equal(current.state, 'running')
    stage.state.control('toggle')
    current.time = 590
    await visibility(false)
    theme.isDark = true
    await nextTick()
    await visibility(true)
    assert.deepEqual([runs, current.state, current.time], [2, 'paused', 590])
    stage.state.control('cancel')
    theme.isDark = false
    await nextTick()
    assert.equal(runs, 2)
    assert.equal(stage.events.at(-1)[2].path, '静态文字')
    stage.unmount()
    theme.isDark = true
    await nextTick()
    assert.equal(runs, 2)
})
