import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { circleColors, circleMetrics } = await import(mioSource('components/mio-progress-circle/core/presentation.ts'))
const { alpha, darkPalette, lightPalette, resolveColors } = await import(mioSource('utils/mio/components/color.ts'))
const { MIO_ON_COLOR } = await import(mioSource('utils/mio/tokens.ts'))

function fixture(t, props = {}, slots = {}) {
    return mount(t, 'progress-circle', props, {
        createMotion: () => createMotionEngine(), useMioTheme: () => ({ isDark: false }), onPageHide() {}, onPageShow() {}
    }, slots)
}

test('圆环独立显示默认为 48px，进度从 0 开始，数值到顶不会自动完成', async t => {
    const { state, props } = await fixture(t)
    assert.equal(state.ring.value, true)
    assert.deepEqual(state.rootStyle.value, { width: '48px', height: '48px' })
    assert.equal(state.label.value, '0%')
    for (const [percent, label] of [[-5, '0%'], [.4, '<1%'], [62.7, '63%'], [99.9, '>99%'], [104, '100%']]) {
        props.percent = percent
        await nextTick()
        assert.equal(state.label.value, label)
        assert.equal(state.phase.value, 'running')
    }
    props.value = 0
    await nextTick()
    assert.equal(state.percent.value, 0)
    props.value = 36
    props.status = 'success'
    await nextTick()
    assert.equal(state.colors.value.icon, 'check-circle')
    assert.equal(state.label.value, '')
    assert.equal(state.percent.value, 36)
    assert.equal(state.phase.value, 'running')
})

test('包裹图片只量取宿主，默认隐藏读数，按需可显示并格式化阶段', async t => {
    const { state, props } = await fixture(t, {
        phase: 'finishing', value: 42, mask: true,
        rootStyle: { width: '120px', height: '100px', borderRadius: '16px' },
        valueFormatter: (value, phase) => phase === 'finishing' ? value + '!' : '…'
    }, { default: () => [] })
    assert.equal(state.masked.value, true)
    assert.equal(state.shown.value, false)
    assert.deepEqual(state.rootStyle.value, props.rootStyle)
    state.root.value = { getBoundingClientRectAsync: async () => ({ width: 120, height: 100, left: 0, top: 0 }) }
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(state.metrics.value.diameter, 50)
    assert.equal(state.label.value, '')
    props.showValue = true
    await nextTick()
    assert.equal(state.label.value, '100!')
    props.variant = 'sector'
    await nextTick()
    assert.equal(state.label.value, '')
    assert.equal(state.metrics.value.diameter, 40)
})

test('自定义中心、小直径、粗线和关闭读数时不会计算被遮住的内置文案', async t => {
    const format = () => assert.fail('不应格式化不可见读数')
    for (const [config, slots] of [
        [{}, { center: () => [] }], [{ size: 24 }], [{ strokeWidth: 14 }], [{ showValue: false }], [{ variant: 'sector' }]
    ]) {
        const { state } = await fixture(t, { ...config, valueFormatter: format, mask: true }, slots)
        assert.equal(state.masked.value, false)
        assert.equal(state.label.value, '')
    }
})

test('圆环和扇形的自动尺寸按短边缩放，散开空间限制在宿主内', () => {
    const edges = [0, 16, 48, 100, 135, 500]
    const sector = { variant: 'sector' }
    assert.deepEqual(edges.map(side => circleMetrics(sector, side).diameter), [0, 16, 24, 40, 48, 48])
    assert.deepEqual(edges.map(side => circleMetrics({}, side).diameter), [0, 16, 24, 50, 64, 64])
    assert.equal(circleMetrics({ size: '50%' }, 135).diameter, 68)
    assert.equal(circleMetrics({ size: '200%' }, 32).side, 32)
    assert.equal(circleMetrics({ size: '40px' }, 500).side, 80)
    assert.equal(circleMetrics({ size: 56 }, 48).diameter, 48)
    for (const size of ['auto', '50%', 'x', -1, NaN, Infinity]) {
        assert.equal(circleMetrics({ size }, null).diameter, 48)
    }
    assert.equal(circleMetrics({ size: Number.MAX_VALUE }, null).side, 1024)
})

test('固定线宽优先于百分比粗细，两种模式都预留内部空间', () => {
    const config = { size: 80, thickness: 5 }
    assert.equal(circleMetrics(config, null).stroke, 4)
    assert.equal(circleMetrics({ ...config, strokeWidth: 2.5 }, null).stroke, 2.5)
    assert.equal(circleMetrics({ ...config, strokeWidth: NaN }, null).stroke, 4)
    assert.equal(circleMetrics({ size: 100, thickness: 80 }, null).stroke, 40)
    assert.equal(circleMetrics({ size: 100, variant: 'sector', strokeWidth: 80 }, null).stroke, 16)
})

test('主题、遮罩、单色外环和状态色各自生效，任务失败优先且空进度有浅红轨道', () => {
    for (const dark of [false, true]) {
        const palette = dark ? darkPalette : lightPalette
        assert.equal(circleColors({}, dark, false, false).color, palette.primary)
        assert.equal(circleColors({}, dark, true, false).color, MIO_ON_COLOR)
        const config = { color: 'purple', trackColor: '#568399', variant: 'sector' }
        const sector = circleColors(config, dark, true, false)
        assert.equal(sector.color, resolveColors(config.color, dark).base)
        assert.equal(sector.trackColor, resolveColors(config.trackColor, dark).base)
        const warning = circleColors({ ...config, status: 'warning' }, dark, true, false)
        assert.equal(warning.icon, 'warning')
        assert.equal(warning.color, palette.warning)
        assert.equal(warning.trackColor, palette.warning)
        const failed = circleColors({ status: 'success', phase: 'failed' }, dark, false, true)
        assert.equal(failed.icon, 'close')
        assert.equal(failed.color, palette.danger)
        assert.equal(failed.trackColor, alpha(palette.danger, .3))
    }
})

test('暂停的内置读数保留短文案，显式格式化、隐藏和真值优先级不变', async t => {
    const { state, props } = await fixture(t, { value: 68, phase: 'paused' })
    assert.equal(state.percent.value, 68)
    assert.equal(state.label.value, '已暂停')
    props.valueFormatter = (n, phase) => phase === 'paused' ? n + '%' : '…'
    await nextTick()
    assert.equal(state.label.value, '68%')
    props.showValue = false
    await nextTick()
    assert.equal(state.label.value, '')
})

test('自定义范围共用百分比和实际值，格式化保留前两个参数，失败按下限判断空轨道', async t => {
    const { state, props } = await fixture(t, { min: 20, max: 220, value: 70, percent: 51,
        valueFormatter: (percent, phase, ctx) => [percent, phase, ctx.value, ctx.max].join('/') })
    assert.equal(state.percent.value, 25)
    assert.equal(state.label.value, '25/running/70/220')
    delete props.value
    await nextTick()
    assert.equal(state.label.value, '51/running/122/220')
    props.phase = 'finishing'
    await nextTick()
    assert.equal(state.label.value, '100/finishing/220/220')
    Object.assign(props, { phase: 'failed', value: 0 })
    await nextTick()
    assert.equal(state.percent.value, 0)
    assert.equal(state.colors.value.trackColor, alpha(lightPalette.danger, .3))
    Object.assign(props, { phase: 'running', min: 10, max: 10, value: 140 })
    await nextTick()
    assert.equal(state.label.value, '100/running/100/100')
    Object.assign(props, { min: -Number.MAX_VALUE, max: Number.MAX_VALUE, value: undefined, percent: 50 })
    await nextTick()
    assert.equal(state.context.value.value, 0)
    assert.equal(state.percent.value, 50)
    Object.assign(props, { min: 0, max: 200, percent: 14 })
    await nextTick()
    assert.equal(state.context.value.value, 28)
    Object.assign(props, { percent: Infinity, phase: 'failed' })
    await nextTick()
    assert.equal(state.colors.value.trackColor, alpha(lightPalette.danger, .3))
})

test('独立外壳缩窄后圆环和文字一起适配，撤销样式恢复原始尺寸', async t => {
    const { state, props } = await fixture(t, { strokeWidth: 4, rootStyle: ['width:32px;', { height: '40px' }], value: 54 })
    assert.equal(state.metrics.value.diameter, 32)
    assert.equal(state.label.value, '')
    props.rootStyle = { width: '40px', height: '48px' }
    props.phase = 'finishing'
    await nextTick()
    assert.equal(state.inside.value, 32)
    assert.equal(state.label.value, '收尾')
    props.rootStyle = 'max-width: 24px'
    await nextTick()
    assert.equal(state.metrics.value.diameter, 24)
    assert.equal(state.label.value, '')
    props.rootStyle = undefined
    await nextTick()
    assert.equal(state.label.value, '收尾中')
    assert.equal(state.metrics.value.diameter, 48)
})
