import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, h, nextTick, proxyRefs, reactive, ref } from 'vue'
import { frameClock } from './motion-view.mjs'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'
import { dragCases, sampleFor, scenes } from '../../pages/component/motion/scenes.ts'
import { controlCadence, controlPath } from '../../pages/component/motion/control-path.ts'
import { createDragLog } from '../../pages/component/motion/drag-log.ts'
import { bindMorph, morphModes, morphStyle, morphTarget, playMorph } from '../../laboratory/motion/morph.ts'
import { bindPipe } from '../../laboratory/motion/pipe-motion.ts'

async function lab(t, theme = { isDark: false }) {
    let hide, show
    const { state, unmount } = await mount(t, 'pages/component/motion.uvue', {}, {
        scenes, sampleFor, dragCases, controlPath, controlCadence, createDragLog, morphModes, morphTarget, useMioTheme: () => theme,
        onHide(fn) { hide = fn }, onShow(fn) { show = fn }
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
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts', targets))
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
        transition: 'mio-transition', sequence: 'IconMotionView', loop: 'mio-text',
        value: 'mio-count-to', layout: 'mio-resize-transition', draw: 'mio-progress-circle'
    }
    assert.deepEqual(new Set(page.options.map(item => item.value)), new Set([...Object.keys(markers), 'drag', 'pipe', 'elastic', 'deck', 'gradient', 'morph']))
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

test('跟手 A 至 F 共用同一手势，逐步加入回调、局部读数和父页回写', async t => {
    const { page } = await lab(t)
    page.selectScene('drag')
    await nextTick()
    assert.equal(page.sample.experiment, 'A')
    for (const id of 'ABCDEF') {
        page.selectExperiment(id)
        await nextTick()
        assert.equal(page.sample.showValue, id === 'E' || id === 'F')
        let options
        const api = {
            bindDrag(_, binding) { options = binding; return { path: 'ios' } },
            dispose() {}
        }
        const { state, events, unmount } = await mount(t, 'pages/component/motion/stage.uvue', {
            sample: page.sample, run: page.run, driver: 'auto', speed: 1, modelValue: 60
        }, {
            createMotion: () => api, numberOutput: () => ({}), circleOutput: () => ({}),
            sequence() {}, transition() {}, sweep() {}, readElementRect: async () => ({ width: 300 }),
            observeElementSize: () => null
        })
        await flush()
        assert.deepEqual([options.range, options.initial, options.step], [[0, 300], 180, 3])
        assert.equal(!!options.onChange, id !== 'A')
        options.onStart(180)
        events.length = 0
        options.onChange?.(135)
        assert.equal(state.readout.value, 'DEF'.includes(id) ? 45 : 60)
        assert.deepEqual(events, id === 'F' ? [['update:modelValue', 45]] : [])
        options.onRelease(135)
        if (id === 'C') assert.match(events.at(-1)[2], /变量 45/)
        unmount()
    }
})

function captureDrags(t) {
    const original = globalThis.uni
    let stored = '', copied = ''
    const lines = []
    globalThis.uni = {
        ...original, getDeviceInfo: () => ({ osName: 'ios', osVersion: '27', deviceId: 'private-id' }),
        getStorageSync: () => stored, setStorageSync(_, value) { stored = value },
        removeStorageSync() { stored = '' }, setClipboardData({ data }) { copied = data }
    }
    t.after(() => { globalThis.uni = original })
    t.mock.method(console, 'log', line => { if (line.startsWith('[MIO-DRAG] ')) lines.push(line) })
    return { lines, row: i => JSON.parse(lines.at(i).slice('[MIO-DRAG] '.length)), stored: () => stored, copied: () => copied }
}

test('拖动日志区分帧间隔和数值间隔，排除首尾等待、过期事件和松手惯性', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const out = captureDrags(t)
    const { clock, frames, advance } = frameClock()
    const log = createDragLog(clock)
    const start = { group: 'F', run: 3, driver: 'auto', path: 'ios', from: 60, readout: true }
    log.start(start)
    assert.equal(frames.size, 0)
    log.enabled.value = true
    log.start(start)
    advance(7)
    log.input(3, 59)
    log.input(2, 1)
    log.input(3, 57)
    log.stageUpdated(3)
    advance(16)
    log.modelFlushed()
    advance(52)
    log.input(3, 60)
    log.end(2, 'unmount')
    assert.deepEqual([frames.size, log.size.value, out.lines.length, out.stored()], [1, 0, 0, ''])
    log.end(3, 'release', 60)
    log.input(3, 70)
    log.end(3, 'release', 70)
    assert.deepEqual([frames.size, log.size.value, out.lines.length], [0, 1, 1])
    const row = out.row(0)
    assert.deepEqual([row.group, row.path, row.duration, row.from, row.to, row.stageUpdates],
        ['F', 'ios', 75, 60, 60, 1])
    assert.deepEqual(row.model, { flushes: 1, avgWait: 16, maxWait: 16, pending: true })
    assert.deepEqual(row.frames, { count: 3, first: 7, tail: 0, p50: 16, p95: 52, max: 52,
        peakAt: 23, over25: 1, over40: 1, capped: false })
    assert.deepEqual([row.changes.count, row.changes.max, row.changes.maxBatch, row.changes.distance,
        row.changes.maxJump, row.changes.turns], [3, 68, 2, 6, 3, 1])
    assert.ok(!out.lines[0].includes('private-id'))
    log.start({ ...start, group: 'A', run: 4, readout: false })
    t.mock.timers.tick(600)
    assert.equal(out.stored(), '')
    log.end(4, 'cancel', 60)
    assert.deepEqual([out.row(1).changes, out.row(1).frames.max, out.row(1).reason], [null, null, 'cancel'])
    t.mock.timers.tick(500)
    assert.equal(out.stored(), out.lines.join('\n'))
})

test('跟手日志跨组和复位保留，G 仅收拖动中的绑定值，暂停、复制、清空与离页可用', async t => {
    const out = captureDrags(t)
    const { page, hide, show } = await lab(t)
    page.selectScene('drag')
    assert.equal(page.logging, false)
    page.setLogging(true)
    page.selectExperiment('G')
    await nextTick()
    page.formal = { motionPath: 'ios' }
    page.updateFormal(65)
    page.startFormal(65)
    page.updateFormal(68)
    page.endFormal(68)
    page.updateFormal(72)
    page.confirmDrag(72)
    assert.deepEqual([page.dragValue, page.confirmed, page.logCount, out.row(0).to, out.row(0).changes.count],
        [72, 72, 1, 68, 1])
    page.setOption(false)
    await nextTick()
    page.startFormal(60)
    page.selectExperiment('A')
    await nextTick()
    assert.deepEqual([page.logCount, out.row(1).reason, out.row(1).readout], [2, 'reset', false])
    page.setLogging(false)
    page.selectExperiment('G')
    await nextTick()
    page.startFormal(60)
    page.updateFormal(45)
    page.endFormal(45)
    assert.deepEqual([page.dragValue, page.logCount], [45, 2])
    page.setLogging(true)
    await nextTick()
    page.startFormal(60)
    hide()
    assert.equal(out.row(2).reason, 'hide')
    show()
    await nextTick()
    for (let i = 0; i < 40; i++) {
        page.startFormal(60)
        page.endFormal(55)
    }
    hide()
    const saved = out.lines.slice(-40).join('\n')
    assert.equal(out.stored(), saved)
    const other = await lab(t)
    other.page.selectScene('drag')
    assert.equal(other.page.logCount, 40)
    other.page.dragLog.copy()
    assert.equal(out.copied(), saved)
    other.page.dragLog.clear()
    assert.deepEqual([other.page.logCount, out.stored()], [0, ''])
})

test('鸿蒙滑块松手后没有新采样时，刷新率行隐藏且保留文字节点', async () => {
    const control = { motionPath: 'harmony', motionCadence: { maximum: 120, updates: 96, touches: 80 } }
    for (const name of ['slider', 'motion']) {
        const source = preprocess(new URL('../../pages/component/' + name + '.uvue', import.meta.url),
            new Set(['APP', 'APP-HARMONY']))
        const { descriptor } = parse(source)
        const row = descriptor.template.content.match(/<text\b[^>]*>\s*{{\s*cadence\s*}}\s*<\/text>/)
        assert.ok(row, name)
        const render = compile(row[0], { isCustomElement: () => true })
        const html = cadence => renderToString(h(() => render({ cadence }, [])))
        assert.match(await html(controlCadence(control)), /系统报告 120 Hz/)
        const hidden = await html(controlCadence({ ...control, motionCadence: null }))
        assert.match(hidden, /<text\b[^>]*display:\s*none[^>]*><\/text>/)
    }
})

test('跟手 G 显示正式 Slider 路径，管道切换输入、隐藏和复位都会中止回放', async t => {
    const { page, hide, show } = await lab(t)
    page.selectScene('drag')
    page.selectExperiment('G')
    await nextTick()
    page.formal = { motionPath: 'ios' }
    assert.equal(page.stagePath, 'Motion · iOS 手势')
    page.formal = { motionPath: 'ios', motionPipe: true, motionCadence: { maximum: 120, updates: 118, touches: 90 } }
    assert.equal(page.stagePath, 'Motion · iOS 手势 + 管道')
    assert.equal(page.cadence, '屏幕上限 120 Hz · 更新回调 118 Hz · 触摸 90 Hz')
    page.formal = { motionPath: 'android', motionPipe: true, motionCadence: { maximum: 60, updates: 59, touches: 58 } }
    assert.equal(page.stagePath, 'Motion · Android 手势 + 管道')
    assert.equal(page.cadence, '屏幕上限 60 Hz · 更新回调 59 Hz · 触摸 58 Hz')
    page.formal = { motionPath: 'harmony', motionPipe: true, motionCadence: { maximum: 90, updates: 89, touches: 65 } }
    assert.equal(page.stagePath, 'Motion · 鸿蒙手势 + 管道')
    assert.equal(page.cadence, '系统报告 90 Hz · 更新回调 89 Hz · 触摸 65 Hz')
    assert.equal(page.sample.showValue, true)
    page.confirmDrag(22)
    assert.equal(page.confirmed, 22)
    page.setOption(false)
    await nextTick()
    assert.deepEqual([page.sample.showValue, page.dragValue, page.confirmed], [false, 60, 60])
    page.selectRoute('script')
    page.formal = null
    await nextTick()
    assert.equal(page.stagePath, 'Motion · 通用手势')
    assert.equal(page.cadence, '')
    page.selectScene('pipe')
    await nextTick()
    assert.equal(page.pipeInput, 'motion')
    page.onStatus(page.run, { path: 'Motion · iOS 图层' })
    assert.equal(page.stagePath, 'Motion · iOS 图层')
    assert.equal(page.pipeHighRate, false)
    page.advance()
    page.setPipeHighRate(true)
    await nextTick()
    assert.deepEqual([page.pipeHighRate, page.sample.trigger], [true, 0])
    page.selectInput('continuous')
    await nextTick()
    assert.equal(page.stagePath, 'Vue · 固定轨迹')
    assert.equal(page.action, '播放往返')
    page.advance()
    assert.equal(page.action, '重新播放')
    page.advance()
    assert.equal(page.sample.trigger, 2)
    const previous = page.run
    page.selectInput('stepped')
    await nextTick()
    assert.deepEqual([page.pipeInput, page.sample.trigger], ['stepped', 0])
    page.onSignal(previous, '旧回放结束')
    assert.equal(page.entries.length, 1)
    page.setOption(true)
    await nextTick()
    page.advance()
    hide()
    show()
    await nextTick()
    assert.deepEqual(page.sample, { id: 'pipe', fixed: true, trigger: 0 })
    assert.equal(page.pipeInput, 'stepped')
})

test('Motion 管道在整数之间连续挤压，双向吸附、换字、固定文字、重播与卸载共用一个时钟', async t => {
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b)
    const node = () => {
        const style = { setProperty(k, v) { style[k] = v } }
        return { style, get x() { return parseFloat(style.transform.split('(')[1]) } }
    }
    for (const fixed of [false, true]) {
        const { clock, frames, advance } = frameClock()
        const theme = reactive({ isDark: false })
        const preferences = []
        let resize, width = 340
        const { state, events, props, unmount } = await mount(t, 'laboratory/motion/pipe-motion.uvue',
            { run: 2, trigger: 0, fixed, highRate: !fixed }, {
                bindPipe, createMotion() {
                    const fx = createMotionEngine({}, undefined, clock)
                    const scene = fx.scene
                    fx.scene = (declare, options) => {
                        preferences.push(options.frameRate)
                        return scene(declare, options)
                    }
                    return fx
                }, useMioTheme: () => theme,
                readElementRect: async () => ({ width }), observeElementSize(_, fn) { resize = fn; return () => { resize = null } }
            })
        state.rail.value = node()
        const thumb = state.thumb.value = node()
        const fill = state.fill.value = node()
        const ports = state.ports.value = Array.from({ length: 4 }, node)
        const cells = state.cells.value = Array.from({ length: 16 }, node)
        await flush()
        assert.equal(state.ready.value, true)
        assert.equal(frames.size, 0)
        assert.equal(thumb.x, 182)
        const before = state.inks.value[2].color
        theme.isDark = true
        assert.notEqual(state.inks.value[2].color, before)
        props.trigger++
        await nextTick()
        assert.equal(frames.size, 1)
        const positions = new Set(), labels = new Set(), thumbs = new Set()
        advance(1275)
        for (let px = 52; px >= 27; px -= .5) {
            advance(5)
            near(thumb.x, px + 2)
            near(ports[0].x, 8 - (55 - px - 2) * 1.25)
            near(ports[2].x - ports[0].x, 340)
            thumbs.add(thumb.x)
            labels.add(state.text.value)
            positions.add(ports[0].x)
        }
        assert.deepEqual([thumbs.size, labels.size, positions.size], [51, fixed ? 1 : 9, 51])
        assert.equal(cells[0].style.transform, cells[4].style.transform)
        assert.notEqual(cells[0].style.transform, cells[2].style.transform)
        assert.ok(+ports[0].style.opacity < +ports[1].style.opacity)
        advance(44)
        near(ports[0].x, 8 - 55 * .9)
        props.trigger++
        await nextTick()
        near(ports[0].x, 8)
        near(thumb.x, 182)
        assert.equal(state.text.value, '60%')
        for (let t = 10; t <= 6400; t += 10) {
            advance(10)
            if (t === 1800 || t === 5000) {
                assert.equal(state.text.value, fixed ? '60%' : t === 1800 ? '0%' : '100%')
                near(ports[0].x, t === 1800 ? -47 : 8)
                near(+fill.style.opacity, t === 1800 ? 0 : 1)
            }
            if (t === 4770) near(ports[0].x, 8 - 55 * .4 * (1 - 36 / 80) ** 2)
        }
        assert.equal(state.text.value, '60%')
        assert.equal(frames.size, 0)
        assert.deepEqual(events.filter(e => e[0] === 'signal'), [['signal', 2, '往返完成 · 换字 ' + (fixed ? 0 : 200) + ' 次']])
        width = 360
        await resize()
        near(thumb.x, 194)
        advance(100)
        unmount()
        assert.deepEqual(preferences, [fixed ? 'system' : 'maximum', fixed ? 'system' : 'maximum'])
        assert.equal(resize, null)
        assert.equal(frames.size, 0)
        advance(6400)
        assert.equal(events.filter(e => e[0] === 'signal').length, 1)
    }
})

test('管道回放逐半像素推进，换字和固定读数都只由采样方式决定挤压位置数', async t => {
    for (const fixed of [false, true]) for (const stepped of [false, true]) {
        const { state, events, unmount } = await mount(t, 'laboratory/motion/pipe-stage.uvue',
            { run: 1, trigger: 0, fixed, stepped }, { readElementRect: async () => ({ width: 340 }) })
        await flush()
        assert.equal(state.length.value, 300)
        const positions = new Set(), labels = new Set(), thumbs = new Set()
        state.move(54 / 300)
        for (let px = 52; px >= 27; px -= .5) {
            state.move(px / 300)
            thumbs.add(state.thumbStyle.value.transform)
            labels.add(state.text.value)
            positions.add(state.readouts.value[0].at)
        }
        assert.deepEqual([thumbs.size, labels.size, positions.size], [51, fixed ? 1 : 9, stepped ? 9 : 51])
        assert.deepEqual(events, [])
        unmount()
    }
})

test('管道往返经过两端并吸附，结束才报采样数，中途卸载不补发', async t => {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    for (const stepped of [true, false]) {
        const { state, props, events, unmount } = await mount(t, 'laboratory/motion/pipe-stage.uvue',
            { run: 3, trigger: 0, fixed: false, stepped }, { readElementRect: async () => ({ width: 340 }) })
        await flush()
        const advance = ms => { for (let i = 0; i < ms; i += 16) t.mock.timers.tick(16) }
        props.trigger++
        await nextTick()
        advance(1584)
        assert.equal(state.placement.value.side, 'end')
        props.trigger++
        await nextTick()
        assert.deepEqual([state.text.value, state.readouts.value.map(item => item.side)], ['60%', ['start']])
        advance(1920)
        assert.deepEqual([state.text.value, state.readouts.value[0].side], ['0%', 'end'])
        advance(3200)
        assert.deepEqual([state.text.value, state.readouts.value[0].side], ['100%', 'start'])
        assert.deepEqual(events, [])
        if (!stepped) unmount()
        advance(1600)
        if (!stepped) assert.deepEqual(events, [])
        else {
            assert.equal(state.text.value, '60%')
            assert.equal(events.length, 1)
            assert.deepEqual(events[0].slice(0, 2), ['signal', 3])
            const [moves, inputs] = events[0][2].match(/\d+/g).map(Number)
            assert.ok(moves > inputs && inputs >= 200)
        }
        unmount()
    }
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

test('Motion 跑马灯只在离屏暂停后自动续播，手动暂停与停止不被相交事件覆盖', async t => {
    const visible = ref(true), widths = [200, 420]
    const playback = {
        path: 'web', state: 'running',
        pause() { this.state = 'paused' },
        resume() { this.state = 'running' },
        cancel() { this.state = 'cancelled' }
    }
    const { state } = await mount(t, 'pages/component/motion/stage.uvue',
        { run: 1, driver: 'auto', speed: 1, sample: sampleFor('loop', false, 0) }, {
            createMotion: () => ({ fromTo: () => playback, dispose() {} }),
            sequence() {}, transition() {}, sweep() {},
            numberOutput: () => ({}), circleOutput: () => ({}), observeElementSize: () => null,
            readElementRect: async () => ({ width: widths.shift() }),
            useProgressVisibility(node, active, owner, selector) {
                assert.equal(selector, '.sample-marquee')
                return visible
            }
        })
    await flush()
    assert.ok(state.tracking.value)
    for (const entered of [false, true]) {
        visible.value = entered
        await nextTick()
        assert.equal(playback.state, entered ? 'running' : 'paused')
    }
    state.control('toggle')
    assert.equal(state.tracking.value, false)
    visible.value = false
    await nextTick()
    visible.value = true
    await nextTick()
    assert.equal(playback.state, 'paused')
    state.control('cancel')
    assert.equal(state.tracking.value, false)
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
    for (const id of ['drag', 'elastic']) {
        page.selectScene('transition')
        page.selectRoute('original')
        assert.equal(page.original, true)
        page.selectScene(id)
        page.selectRoute('original')
        await nextTick()
        assert.equal(page.original, false)
        assert.deepEqual(page.routes.map(r => r.value), ['auto', 'script'])
    }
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
        ...mocks, scenes, sampleFor, dragCases, controlPath, controlCadence, createDragLog, morphModes, morphTarget, onHide() {}, onShow() {}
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
