import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'
import { sampleFor, scenes } from '../../pages/component/motion/scenes.ts'

async function lab(t, theme = { isDark: false }) {
    let hide, show
    const { state, unmount } = await mount(t, 'pages/component/motion.uvue', {}, {
        scenes, sampleFor, useMioTheme: () => theme, onHide(fn) { hide = fn }, onShow(fn) { show = fn }
    })
    return { page: proxyRefs(state), hide, show, unmount }
}

test('Motion 调试页每次只挂载当前场景的参考实现，切换条件会改变输入', async t => {
    const { page } = await lab(t)
    const path = 'pages/component/motion/reference.uvue'
    const { descriptor } = parse(preprocess(new URL('../../' + path, import.meta.url)))
    const render = compile(descriptor.template.content, { isCustomElement: () => true, comments: false })
    const markers = {
        transition: 'mio-transition', sequence: 'IconMotionView', loop: 'mio-text', drag: 'mio-slider',
        elastic: 'mio-switch', value: 'mio-count-to', layout: 'mio-resize-transition', draw: 'mio-progress-circle'
    }
    assert.deepEqual(new Set(page.options.map(item => item.value)), new Set([...Object.keys(markers), 'deck', 'gradient']))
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

test('微信旧页面更新未结束时，新页面仍能挂载扫光并切换到划卡', async t => {
    const targets = new Set(['MP-WEIXIN'])
    const pending = { nextTick: () => new Promise(() => {}), useMioTheme: () => ({ isDark: true }) }
    const { state } = await mount(t, 'pages/component/motion.uvue', {}, {
        ...pending, scenes, sampleFor, onHide() {}, onShow() {}
    }, {}, targets)
    const page = proxyRefs(state)
    page.selectScene('gradient')
    await nextTick()
    assert.equal(page.mounted, true)
    let measured = 0
    await mount(t, 'pages/component/motion/stage.uvue', {
        run: page.run, driver: 'auto', speed: 1, sample: page.sample
    }, {
        ...pending, createMotion: () => ({ dispose() {} }), numberOutput: () => ({}), circleOutput: () => ({}),
        sequence() {}, transition() {}, sweep: () => '静态文字',
        readElementRect: async () => { measured++ }
    }, {}, targets)
    await nextTick()
    assert.equal(measured, 1)
    page.selectScene('deck')
    await nextTick()
    const deck = await mount(t, 'laboratory/motion/swipe-deck.uvue', {
        run: page.run, driver: 'auto', threshold: page.sample.threshold
    }, {
        ...pending, uni: { getWindowInfo: () => ({ windowWidth: 375 }) },
        createMotion: () => ({ dispose() {} }), bindDeck: () => ({ active: true, path: 'weixin' })
    }, {}, targets)
    await nextTick()
    assert.equal(deck.events[0]?.[2]?.path, '微信 WXS')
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
