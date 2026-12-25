import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs, reactive, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { lightPalette, darkPalette, resolveColors, readableColorOn } = await import(mioSource('utils/mio/components/color.ts'))
const { useButtonStyle } = await import(mioSource('components/mio-button/core/button-style.ts'))

async function fixture(t, props = {}, targets) {
    if (!targets) {
        t.mock.method(performance, 'now', () => Date.now())
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    }
    const theme = reactive({ isDark: false })
    const page = {}
    const app = await mount(t, 'progress', props, {
        useMioTheme: () => theme,
        onPageHide(fn) { page.hide = fn },
        onPageShow(fn) { page.show = fn }
    }, {}, targets)
    return { ...app, theme, page, tick: ms => t.mock.timers.tick(ms),
        async set(values) { Object.assign(app.props, values); await nextTick() } }
}

test('进度条默认显示细轨和下方读数，空值和越界值受限，首帧按实际百分比填充', async t => {
    const { state, set, tick } = await fixture(t)
    assert.equal(state.railStyle.value.height, '44px')
    assert.equal(state.breadth.value, 4)
    assert.equal(state.reading.value, true)
    assert.equal(state.layers.value.length, 1)
    assert.equal(state.text.value, '0%')
    for (const [value, fill, text] of [
        [1, 1, '1%'], [0.25, 0.25, '<1%'], [62.5, 62.5, '63%'], [99.99, 99.99, '>99%'],
        [100, 100, '100%'], [130, 100, '100%'], [-1, 0, '0%'], [NaN, 0, '0%'], [Infinity, 0, '0%']
    ]) {
        await set({ value, thick: true })
        tick(240)
        assert.equal(state.fill.value, fill)
        assert.equal(state.layers.value[1]?.style.width, fill ? fill + '%' : undefined)
        assert.equal(state.text.value, text)
        assert.equal(state.effect.value, '')
    }
})

test('进度条实际数值与业务阶段独立，收尾和完成才强制满格，失败保留比例', async t => {
    const { state, set, tick } = await fixture(t, { value: 37, phase: 'preparing', thick: true, pulse: true })
    state.length.value = 200
    assert.equal(state.layers.value.length, 1)
    assert.equal(state.text.value, '准备中')
    assert.equal(state.effect.value, 'prepare')
    assert.equal(state.haze.value, .43)
    tick(500)
    await set({ phase: 'running' })
    assert.equal(state.fill.value, 37)
    assert.equal(state.showPulse.value, true)
    assert.equal(state.layers.value[1].style.transform, undefined)
    await set({ phase: 'paused' })
    assert.equal(state.fill.value, 37)
    assert.equal(state.effect.value, '')
    assert.equal(state.text.value, '已暂停 37%')
    await set({ phase: 'finishing' })
    assert.equal(state.fill.value, 100)
    assert.equal(state.showPulse.value, true)
    assert.equal(state.effect.value, 'finish')
    assert.equal(state.text.value, '收尾中')
    await set({ phase: 'failed' })
    assert.equal(state.text.value, '失败')
    assert.equal(state.fill.value, 37)
    assert.equal(state.effect.value, '')
    assert.equal(state.text.value, '失败')
    assert.equal(state.layers.value[1].style.backgroundColor, lightPalette.dangerSolid)
    await set({ phase: 'preparing' })
    assert.equal(state.fill.value, 0)
    await set({ phase: 'completed' })
    assert.equal(state.fill.value, 100)
    assert.equal(state.text.value, '已完成')
    assert.equal(state.effect.value, '')
    assert.equal(state.text.value, '已完成')
    assert.equal(state.layers.value[1].style.backgroundColor, lightPalette.primarySolid)
})

test('范围不以零起算时，格式化参数和填充共享阶段值，缺省和非法范围回退可预测', async t => {
    const seen = []
    const { state, set } = await fixture(t, {
        min: -40, max: 60, valueFormatter: context => { seen.push({ ...context }); return context.percent + '%' }
    })
    for (const [changes, min, max, value, percent] of [
        [{}, -40, 60, -40, 0],
        [{ value: -10 }, -40, 60, -10, 30],
        [{ value: -90 }, -40, 60, -40, 0],
        [{ value: 80 }, -40, 60, 60, 100],
        [{ min: 5, max: 205, value: 105 }, 5, 205, 105, 50],
        [{ phase: 'preparing' }, 5, 205, 5, 0],
        [{ phase: 'paused' }, 5, 205, 105, 50],
        [{ phase: 'finishing' }, 5, 205, 205, 100],
        [{ phase: 'failed' }, 5, 205, 105, 50],
        [{ phase: 'completed' }, 5, 205, 205, 100],
        [{ phase: 'running', max: 5, value: 16 }, 0, 100, 16, 16],
        [{ min: 200, max: 100 }, 0, 100, 16, 16],
        [{ min: 2, max: Infinity }, 0, 100, 16, 16],
        [{ min: NaN, max: 200 }, 0, 100, 16, 16],
        [{ min: -1e308, max: 1e308, value: 0 }, -1e308, 1e308, 0, 50],
        [{ min: 20, max: 40, value: NaN }, 20, 40, 20, 0]
    ]) {
        await set(changes)
        assert.equal(state.text.value, percent + '%')
        assert.deepEqual(seen.at(-1), { min, max, value, percent, phase: state.phase.value })
        assert.equal(state.value.value, percent)
    }
})

test('进度条连续改值从当前画面接续，读数始终显示最新目标，切阶段终止旧动画', async t => {
    const { state, set, tick } = await fixture(t, { value: 1, thick: true })
    assert.equal(state.layers.value[1].style.width, '1%')
    await set({ value: 100 })
    tick(80)
    const frame = state.fill.value
    assert.ok(frame > 1 && frame < 100)
    assert.equal(state.text.value, '100%')
    await set({ value: 0 })
    assert.equal(state.fill.value, frame)
    tick(32)
    assert.ok(state.fill.value < frame && state.fill.value > 0)
    await set({ phase: 'failed', value: 7 })
    tick(500)
    assert.equal(state.fill.value, 7)
})

test('准备失败时空轨有危险色提示，不虚构进度，重试或已有进度时恢复指定底色', async t => {
    const { state, theme, set } = await fixture(t, { thick: true, trackColor: 'primary' })
    for (const dark of [false, true]) {
        theme.isDark = dark
        const palette = dark ? darkPalette : lightPalette
        await set({ phase: 'preparing', value: 0 })
        assert.equal(state.background.value.backgroundColor, palette.primarySolid)
        await set({ phase: 'failed' })
        assert.equal(state.layers.value.length, 1)
        const danger = state.colors.value
        assert.equal(danger.fog, resolveColors('danger', dark).base)
        assert.notEqual(danger.track, palette.primarySolid)
        assert.equal(danger.trackInk, readableColorOn(danger.fog, danger.track, 7))
        await set({ value: .5 })
        assert.equal(state.layers.value[1].style.width, '0.5%')
        assert.equal(state.background.value.backgroundColor, palette.primarySolid)
        await set({ value: NaN })
        assert.equal(state.background.value.backgroundColor, danger.track)
        await set({ phase: 'preparing' })
        assert.equal(state.background.value.backgroundColor, palette.primarySolid)
    }
})

test('粗细两态只改变云雾浓度，基础档收尾只播放一层，显隐读数不影响行程', async t => {
    const { state, theme, set } = await fixture(t, { value: 76, pulse: true })
    assert.equal(state.pulseStrength.value, .88)
    assert.equal(state.haze.value, .6)
    assert.equal(state.portion.value, .76)
    await set({ thick: true, showValue: false })
    assert.equal(state.pulseStrength.value, .65)
    assert.equal(state.portion.value, .76)
    theme.isDark = true
    assert.equal(state.haze.value, .65)
    await set({ phase: 'finishing', motion: 'essential' })
    assert.equal(state.showPulse.value, false)
    assert.equal(state.effect.value, 'finish')
    await set({ motion: 'full' })
    assert.equal(state.showPulse.value, true)
    assert.equal(state.portion.value, 1)
    await set({ pulse: false })
    assert.equal(state.effect.value, 'finish')
    assert.equal(state.showPulse.value, false)
    await set({ phase: 'running', pulse: true, value: 0 })
    assert.equal(state.tracking.value, false)
})

test('进度条三档轨道和滑块一致，关闭按压和读数后只占轨道高度', async t => {
    const { state, set } = await fixture(t, { pressable: false, value: 65 })
    for (const [size, track, expanded] of [['small', 3, 24], ['medium', 4, 28], ['large', 5, 32]]) {
        await set({ size, thick: false })
        assert.ok(parseFloat(state.railStyle.value.height) > track)
        assert.equal(state.reading.value, true)
        await set({ showValue: false })
        assert.equal(state.railStyle.value.height, track + 'px')
        await set({ thick: true, showValue: true })
        assert.equal(state.railStyle.value.height, expanded + 'px')
        assert.equal(state.text.value, '65%')
    }
    await set({ trackSize: 38 })
    assert.equal(state.breadth.value, 38)
    await set({ trackSize: 80, pressable: true })
    assert.equal(state.breadth.value, 44)
    await set({ trackSize: 8, thick: false })
    assert.equal(state.breadth.value, 8)
    await set({ trackSize: NaN })
    assert.equal(state.breadth.value, 5)
})

test('进度条可按阶段定制短读数，隐藏和返回空串都不绘字', async t => {
    const format = ({ value, phase }) => phase === 'failed' ? '' : phase + ' ' + value
    const { state, set } = await fixture(t, { value: 40.25, valueFormatter: format, thick: true })
    assert.equal(state.text.value, 'running 40.25')
    await set({ phase: 'finishing' })
    assert.equal(state.text.value, 'finishing 100')
    await set({ phase: 'failed' })
    assert.equal(state.reading.value, false)
    await set({ phase: 'running', showValue: false, valueFormatter: assert.fail })
    assert.equal(state.reading.value, false)
    assert.equal(state.text.value, '')
    await set({ showValue: true, valueFormatter: undefined })
    assert.equal(state.text.value, '40%')
})

test('进度条双色覆盖边界两侧分别取字色，切主题和撤掉自定义样式不残留', async t => {
    const color = 'linear-gradient(to right, blue, purple)'
    const { state, theme, set } = await fixture(t, { value: 5, color, trackColor: '#ffffff',
        thick: true, rootStyle: { width: '72%' } })
    // iOS 上只清 backgroundImage 仍可能保留旧渐变，模板应移除整个渐变节点。
    const { descriptor } = parse(preprocess(mioSource('components/mio-progress/mio-progress.uvue')))
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })
    const context = proxyRefs({ ...state })
    const draw = () => renderToString(h(() => render(context, [])))
    state.length.value = 320
    assert.match(await draw(), /mio-progress-gradient/)
    assert.equal(state.innerStyle.value.width, '296px')
    assert.equal(state.colors.value.gradient.backgroundImage, resolveColors(color).backgroundImage)
    assert.equal(state.labelInk.value, '#000000')
    assert.equal(state.colors.value.fillInk, '#ffffff')
    theme.isDark = true
    assert.equal(state.colors.value.gradient.backgroundImage, resolveColors(color, true).backgroundImage)
    await set({ color: 'invalid', trackColor: 'invalid', rootStyle: undefined })
    assert.equal(state.background.value.backgroundColor, state.colors.value.track)
    assert.equal(state.layers.value[1].style.backgroundColor, darkPalette.primarySolid)
    assert.equal(state.colors.value.gradient, null)
    assert.doesNotMatch(await draw(), /mio-progress-gradient/)
    assert.deepEqual(state.rootStyle.value, {})
    await set({ color })
    assert.equal(state.layers.value[1].style.backgroundColor, 'transparent')
    await set({ phase: 'failed' })
    assert.equal(state.colors.value.gradient, null)
    assert.equal(state.layers.value[1].style.backgroundColor, darkPalette.dangerSolid)
    assert.doesNotMatch(await draw(), /mio-progress-gradient/)
})

test('进度条在后台停止云雾和插值，返回后从最新值恢复，卸载后不再调帧', async t => {
    const { state, page, set, tick, unmount } = await fixture(t, { value: 5, pulse: true })
    await set({ value: 95 })
    tick(64)
    assert.ok(state.fill.value > 5 && state.fill.value < 95)
    page.hide()
    await nextTick()
    assert.equal(state.tracking.value, false)
    assert.equal(state.effect.value, '')
    assert.equal(state.fill.value, 95)
    await set({ value: 14 })
    assert.equal(state.fill.value, 14)
    page.show()
    await nextTick()
    assert.equal(state.showPulse.value, true)
    await set({ value: 90 })
    tick(48)
    const last = state.fill.value
    unmount()
    tick(500)
    assert.equal(state.fill.value, last)
})

test('iOS 渐变进度条在准备、微小进度、满格和失败之间切换时按实际边界裁圆', async t => {
    const { state, set, tick } = await fixture(t, {
        phase: 'preparing', thick: true, color: 'linear-gradient(to right, blue, purple)'
    })
    assert.equal(state.background.value.backgroundColor, state.colors.value.track)
    state.length.value = 320
    tick(500)
    assert.equal(state.layers.value.length, 1)
    assert.deepEqual(state.trackTails.value, [])
    assert.equal(state.colors.value.fog, state.colors.value.gradient.backgroundImage.match(/#[0-9a-f]{6}/i)[0])
    await set({ phase: 'running', value: .5 })
    assert.equal(state.layers.value[1].style.width, '0.5%')
    assert.equal(state.text.value, '<1%')
    assert.deepEqual(state.trackTails.value.map(tail => tail.side), ['end'])
    await set({ phase: 'finishing' })
    const full = state.layers.value[1]
    assert.equal(full.style.borderTopLeftRadius, '0px')
    assert.equal(full.style.borderTopRightRadius, '0px')
    assert.equal(state.background.value.backgroundColor, 'transparent')
    assert.deepEqual(state.trackTails.value, [])
    await set({ phase: 'failed', value: 47 })
    assert.equal(state.gradientStyle.value, null)
    assert.equal(state.background.value.backgroundColor, state.colors.value.track)
    assert.equal(state.layers.value[1].style.top, '0px')
    await set({ phase: 'running', value: 0 })
    assert.equal(state.layers.value.length, 1)
    assert.equal(state.background.value.backgroundColor, state.colors.value.track)
})

test('进度条带读数的填充与实底按钮选用同一色对，底轨独立取色', async t => {
    const { state, theme, set } = await fixture(t, { value: 76, thick: true })
    const input = reactive({ color: 'primary', variant: 'solid' })
    const button = useButtonStyle(input, theme, ref(false))
    for (const dark of [false, true]) {
        theme.isDark = dark
        for (const color of ['primary', 'processing', 'danger', 'error', 'warning', 'purple',
            '#ffeebb', '#012367', 'linear-gradient(to right, blue, purple)']) {
            input.color = color
            await set({ color })
            assert.equal(state.colors.value.fillInk, button.foreground.value, color)
            assert.equal('background-color:' + state.layers.value[1].style.backgroundColor, button.fillStyle.value)
            assert.equal(state.labelInk.value, readableColorOn(state.colors.value.fog, state.colors.value.track, 7))
        }
        await set({ phase: 'failed', trackColor: 'primary' })
        assert.equal(state.colors.value.fillInk, '#ffffff')
        assert.equal(state.labelInk.value, '#ffffff')
        assert.equal(state.background.value.backgroundColor, (dark ? darkPalette : lightPalette).primarySolid)
        await set({ phase: 'running', trackColor: undefined })
    }
})

test('进度条按压时在读数进入轨道前转入实底，松手或关闭文字后恢复图形色', async t => {
    const { state, set } = await fixture(t, { value: 62 })
    const fillColor = () => state.layers.value[1].style.backgroundColor
    assert.equal(fillColor(), lightPalette.primary)
    state.press.value = .25
    assert.notEqual(fillColor(), lightPalette.primary)
    assert.notEqual(fillColor(), lightPalette.primarySolid)
    assert.equal(state.reading.value, true)
    state.press.value = 1
    assert.equal(fillColor(), lightPalette.primarySolid)
    assert.equal(state.colors.value.fillInk, '#ffffff')
    state.press.value = 0
    assert.equal(fillColor(), lightPalette.primary)
    await set({ thick: true, showValue: false })
    assert.equal(fillColor(), lightPalette.primary)
    await set({ showValue: true, valueFormatter: () => '' })
    assert.equal(fillColor(), lightPalette.primary)
})
