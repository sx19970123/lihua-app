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

test('进度条默认只画细轨，空值和越界值受限，首帧按实际百分比填充', async t => {
    const { state, set, tick } = await fixture(t)
    assert.equal(state.railStyle.value.height, '44px')
    assert.equal(state.breadth.value, 4)
    assert.deepEqual(state.readouts.value, [])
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
        assert.equal(state.readouts.value[0].text, text)
        assert.equal(state.effect.value, '')
    }
})

test('进度条实际数值与业务阶段独立，收尾和完成才强制满格，失败保留比例', async t => {
    const { state, set, tick } = await fixture(t, { value: 37, phase: 'preparing', thick: true, pulse: true })
    state.length.value = 200
    assert.equal(state.layers.value[1].style.width, '40%')
    assert.equal(state.text.value, '准备中')
    tick(500)
    const segment = state.layers.value[1]
    const offset = node => parseFloat(node.transform.slice('translateX('.length))
    assert.ok(Math.abs(offset(segment.style) - 60) < 1e-6)
    assert.equal(offset(segment.plane), -offset(segment.style))
    await set({ phase: 'running' })
    assert.equal(state.fill.value, 37)
    assert.equal(state.shine.value, 'mio-progress-pulse')
    assert.equal(state.layers.value[1].style.transform, undefined)
    await set({ phase: 'finishing' })
    assert.equal(state.fill.value, 100)
    assert.equal(state.shine.value, 'mio-progress-finish')
    assert.equal(state.text.value, '收尾中')
    await set({ phase: 'failed' })
    assert.equal(state.text.value, '失败')
    assert.equal(state.fill.value, 37)
    assert.equal(state.shine.value, '')
    assert.equal(state.layers.value[1].style.backgroundColor, lightPalette.dangerSolid)
    await set({ phase: 'preparing' })
    assert.equal(state.fill.value, 0)
    await set({ phase: 'completed' })
    assert.equal(state.fill.value, 100)
    assert.equal(state.text.value, '已完成')
    assert.equal(state.shine.value, '')
    assert.equal(state.layers.value[1].style.backgroundColor, lightPalette.primarySolid)
})

test('进度条连续改值从当前画面接续，读数始终显示最新目标，切阶段终止旧动画', async t => {
    const { state, set, tick } = await fixture(t, { value: 1, thick: true })
    assert.equal(state.layers.value[1].style.width, '1%')
    await set({ value: 100 })
    tick(80)
    const frame = state.fill.value
    assert.ok(frame > 1 && frame < 100)
    assert.equal(state.readouts.value[0].text, '100%')
    await set({ value: 0 })
    assert.equal(state.fill.value, frame)
    tick(32)
    assert.ok(state.fill.value < frame && state.fill.value > 0)
    await set({ phase: 'failed', value: 7 })
    tick(500)
    assert.equal(state.fill.value, 7)
})

test('准备失败时空轨有危险色提示，不虚构进度，重试或已有进度时恢复底色', async t => {
    const { state, theme, set } = await fixture(t)
    for (const dark of [false, true]) {
        theme.isDark = dark
        const palette = dark ? darkPalette : lightPalette
        const danger = resolveColors('danger', dark)
        for (const trackColor of [undefined, 'primary']) {
            await set({ phase: 'preparing', value: 0, trackColor, thick: false })
            const track = state.trackStyle.value.backgroundColor
            await set({ phase: 'failed' })
            assert.equal(state.layers.value.length, 1)
            assert.notEqual(state.trackStyle.value.backgroundColor, track)
            assert.equal(state.trackStyle.value.backgroundColor, danger.tintBorder)
            await set({ thick: true, value: -1 })
            assert.equal(state.fill.value, 0)
            assert.equal(state.readouts.value[0].text, '失败')
            assert.equal(state.readouts.value[0].glyphs[0].style.color, readableColorOn(palette.danger, danger.tintBorder))
            await set({ value: .5 })
            assert.equal(state.layers.value[1].style.width, '0.5%')
            assert.equal(state.trackStyle.value.backgroundColor, trackColor ? palette.primarySolid : track)
            await set({ value: NaN, thick: false })
            assert.equal(state.trackStyle.value.backgroundColor, danger.tintBorder)
            await set({ phase: 'preparing' })
            assert.equal(state.trackStyle.value.backgroundColor, track)
        }
    }
})

test('脉冲和收尾扫光贯穿填充区，白字换边和显隐不改变行程', async t => {
    const { state, set, tick } = await fixture(t, { pulse: true, thick: true, value: 60 })
    state.length.value = 300
    const offset = () => parseFloat(state.shineStyle.value.transform.slice('translateX('.length))
    for (const [phase, start, end] of [['running', -180, 180], ['finishing', -126, 300]]) {
        await set({ phase, valueFormatter: undefined })
        state.cycle.value = 0
        assert.equal(state.readouts.value[0].fillGlyphs[0].style.color, '#ffffff')
        assert.ok(state.shineStyle.value.opacity > 0 && state.shineStyle.value.opacity < 1)
        assert.equal(offset(), start)
        state.finger.value = 10
        assert.equal(offset(), start)
        tick(160)
        state.cycle.value = 0
        assert.equal(state.readouts.value[0].side, 'end')
        assert.equal(offset(), start)
        state.finger.value = 246
        assert.equal(state.readouts.value.length, 2)
        assert.equal(offset(), start)
        state.cycle.value = 1
        assert.ok(Math.abs(offset() - end) < 1e-6)
        state.finger.value = null
        await set({ valueFormatter: () => '' })
        assert.ok(Math.abs(offset() - end) < 1e-6)
        assert.equal(state.shineStyle.value.opacity, 1)
    }
    await set({ phase: 'running', value: 1, valueFormatter: undefined })
    state.finger.value = 290
    assert.equal(offset(), -3)
    await set({ color: '#ffeebb' })
    assert.equal(offset(), -3)
})

test('进度条三档轨道和滑块一致，关闭按压只占可见高度，恢复细轨时同时收起读数', async t => {
    const { state, set } = await fixture(t, { pressable: false, value: 65 })
    for (const [size, track, expanded] of [['small', 3, 24], ['default', 4, 28], ['large', 5, 32]]) {
        await set({ size, thick: false })
        assert.equal(state.railStyle.value.height, track + 'px')
        assert.deepEqual(state.readouts.value, [])
        await set({ thick: true })
        assert.equal(state.railStyle.value.height, expanded + 'px')
        assert.equal(state.readouts.value[0].text, '65%')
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
    const format = (value, phase) => phase === 'failed' ? '' : phase + ' ' + value
    const { state, set } = await fixture(t, { value: 40.25, valueFormatter: format, thick: true })
    assert.equal(state.readouts.value[0].text, 'running 40.25')
    await set({ phase: 'finishing' })
    assert.equal(state.readouts.value[0].text, 'finishing 100')
    await set({ phase: 'failed' })
    assert.deepEqual(state.readouts.value, [])
    await set({ phase: 'running', showValue: false, valueFormatter: assert.fail })
    assert.deepEqual(state.readouts.value, [])
    assert.equal(state.text.value, '')
    await set({ showValue: true, valueFormatter: undefined })
    assert.equal(state.readouts.value[0].text, '40%')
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
    assert.equal(state.layers.value[1].plane.width, '320px')
    assert.equal(state.colors.value.gradient.backgroundImage, resolveColors(color).backgroundImage)
    const label = state.readouts.value[0]
    assert.equal(label.glyphs[0].style.color, '#000000')
    assert.equal(label.fillGlyphs[0].style.color, '#ffffff')
    theme.isDark = true
    assert.equal(state.colors.value.gradient.backgroundImage, resolveColors(color, true).backgroundImage)
    await set({ color: 'invalid', trackColor: 'invalid', rootStyle: undefined })
    assert.equal(state.trackStyle.value.backgroundColor, darkPalette.secondaryActiveBg)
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

test('进度条在后台停止扫光和插值，返回后从最新值恢复，卸载后不再调帧', async t => {
    const { state, page, tick, set, unmount } = await fixture(t, { pulse: true, thick: true })
    assert.equal(state.effect.value, '')
    await set({ value: 65 })
    tick(32)
    assert.ok(state.cycle.value > 0)
    page.hide()
    await nextTick()
    assert.equal(state.effect.value, '')
    assert.deepEqual(state.readouts.value, [])
    await set({ value: 82 })
    tick(400)
    assert.equal(state.cycle.value, 0)
    assert.equal(state.fill.value, 82)
    page.show()
    await nextTick()
    assert.equal(state.text.value, '82%')
    await set({ value: 100 })
    tick(32)
    const cycle = state.cycle.value
    const fill = state.fill.value
    assert.ok(cycle > 0 && fill < 100)
    unmount()
    tick(500)
    assert.equal(state.cycle.value, cycle)
    assert.equal(state.fill.value, fill)
})

test('进度条小程序和 Web 用相反的关键帧保持准备读数原位，进入收尾时撤掉位移', async t => {
    for (const target of ['WEB', 'MP-WEIXIN']) {
        const { state, set, unmount } = await fixture(t, { thick: true, phase: 'preparing' }, new Set([target]))
        const layer = state.layers.value[1]
        assert.equal(layer.motion, 'mio-progress-prepare')
        assert.equal(layer.counter, 'mio-progress-counter')
        assert.equal(parseFloat(layer.plane.width) * parseFloat(layer.style.width), 10000)
        await set({ phase: 'finishing' })
        assert.equal(state.layers.value[1].motion, '')
        assert.equal(state.layers.value[1].counter, '')
        assert.equal(state.shine.value, 'mio-progress-finish')
        unmount()
    }
})

test('iOS 渐变进度条在准备、微小进度、满格和失败之间切换时按实际边界裁圆', async t => {
    const { state, set, tick } = await fixture(t, {
        phase: 'preparing', thick: true, color: 'linear-gradient(to right, blue, purple)'
    })
    assert.equal(state.trackStyle.value.backgroundColor, state.colors.value.track)
    state.length.value = 320
    tick(500)
    const moving = state.layers.value[1]
    assert.equal(moving.style.borderTopLeftRadius, '14px')
    assert.equal(moving.style.borderTopRightRadius, '14px')
    assert.deepEqual(state.trackTails.value.map(tail => tail.side), ['start', 'end'])
    await set({ phase: 'running', value: .5 })
    assert.equal(state.layers.value[1].style.width, '0.5%')
    assert.equal(state.text.value, '<1%')
    assert.deepEqual(state.trackTails.value.map(tail => tail.side), ['end'])
    await set({ phase: 'finishing' })
    const full = state.layers.value[1]
    assert.equal(full.style.borderTopLeftRadius, '0px')
    assert.equal(full.style.borderTopRightRadius, '0px')
    assert.equal(state.trackStyle.value.backgroundColor, 'transparent')
    assert.deepEqual(state.trackTails.value, [])
    await set({ phase: 'failed', value: 47 })
    assert.equal(state.gradientStyle.value, null)
    assert.equal(state.trackStyle.value.backgroundColor, state.colors.value.track)
    assert.equal(state.layers.value[1].style.top, '0px')
    await set({ phase: 'running', value: 0 })
    assert.equal(state.layers.value.length, 1)
    assert.equal(state.trackStyle.value.backgroundColor, state.colors.value.track)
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
            const readout = state.readouts.value[0]
            assert.equal(readout.fillGlyphs[0].style.color, button.foreground.value, color)
            assert.equal('background-color:' + state.layers.value[1].style.backgroundColor, button.fillStyle.value)
            assert.equal(readout.glyphs[0].style.color, dark ? '#ffffff' : '#000000')
        }
        await set({ phase: 'failed', trackColor: 'primary' })
        const failed = state.readouts.value[0]
        assert.equal(failed.fillGlyphs[0].style.color, '#ffffff')
        assert.equal(failed.glyphs[0].style.color, '#ffffff')
        assert.equal(state.trackStyle.value.backgroundColor, (dark ? darkPalette : lightPalette).primarySolid)
        await set({ phase: 'running', trackColor: undefined })
    }
})

test('进度条按压时在读数出现前转入实底，松手或关闭文字后恢复图形色', async t => {
    const { state, set } = await fixture(t, { value: 62 })
    const fillColor = () => state.layers.value[1].style.backgroundColor
    assert.equal(fillColor(), lightPalette.primary)
    state.press.value = .25
    assert.notEqual(fillColor(), lightPalette.primary)
    assert.notEqual(fillColor(), lightPalette.primarySolid)
    assert.deepEqual(state.readouts.value, [])
    state.press.value = 1
    assert.equal(fillColor(), lightPalette.primarySolid)
    assert.equal(state.readouts.value[0].fillGlyphs[0].style.color, '#ffffff')
    state.press.value = 0
    assert.equal(fillColor(), lightPalette.primary)
    await set({ thick: true, showValue: false })
    assert.equal(fillColor(), lightPalette.primary)
    await set({ showValue: true, valueFormatter: () => '' })
    assert.equal(fillColor(), lightPalette.primary)
})
