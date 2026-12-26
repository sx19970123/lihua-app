import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive } from 'vue'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { circleGeometry, circleMetrics } = await import(mioSource('components/mio-progress-circle/core/presentation.ts'))

// 同时运行父子模板，切阶段后先检查第一次渲染，再推进 Motion 时钟。
async function circle(t, values) {
    const props = reactive({ showValue: false, ...values })
    let engines = 0
    const host = await mountMotionView(t, async (_, motion) => {
        const createMotion = () => { engines++; return motion() }
        const sweep = await view('mio-progress-circle/parts/circle-sweep', { createMotion })
        const component = await view('mio-progress-circle/mio-progress-circle', {
            createMotion, useMioTheme: () => ({ isDark: false }), onPageHide() {}, onPageShow() {}
        }, { 'circle-sweep': sweep })
        return { render: () => h(component, { ...props }) }
    })
    return { ...host, engines: () => engines, async set(changes) { Object.assign(props, changes); await nextTick() } }
}

function angle(node) {
    return Number(node.style.transform.match(/rotate\(([-.\d]+)deg\)/)[1])
}

test('扇形收尾第一帧直接换成整圆，上一段追值不得在呼吸中重新打开接缝', async t => {
    const { find, frames, advance, set } = await circle(t, { variant: 'sector', value: 0 })
    for (const size of [24, 33, 40, 48, 63, 80]) {
        await set({ size, phase: 'running', value: 37 })
        await set({ value: size % 2 ? 100 : 99.8 })
        await advance(40)
        assert.ok(find('mio-circle-rotor'))
        await set({ phase: 'finishing' })
        const sweep = find('mio-circle-sweep')
        const piece = find('mio-progress-circle-piece')
        const face = find('mio-progress-circle-face')
        const outer = face.style.transform
        const solid = find('mio-circle-round')
        assert.ok(solid)
        assert.deepEqual(sweep.children.filter(child => child.tag), [solid])
        assert.equal(find('mio-circle-half'), null)
        assert.equal(find('mio-circle-cap'), null)
        assert.equal(find('mio-progress-circle-arc'), null)
        assert.equal(frames.size, 1)
        assert.match(piece.style.transform, /scale\(1, 1\)/)
        await advance(530)
        assert.match(piece.style.transform, /scale\(0\.915, 0\.915\)/)
        assert.equal(face.style.transform, outer)
        assert.equal(find('mio-circle-round'), solid)
        await advance(530)
        assert.match(piece.style.transform, /scale\(1, 1\)/)
        assert.equal(find('mio-circle-rotor'), null)
        await set({ phase: 'completed' })
        assert.equal(find('mio-circle-round'), solid)
        assert.equal(frames.size, 0)
    }
})

test('空进度不画圆点，圆环两端有圆帽，过半顺时针接续，满格撤下裁片和圆帽', async t => {
    const { find, advance, frames, set, engines } = await circle(t, { value: 0 })
    assert.ok(find('mio-progress-circle-track'))
    assert.equal(find('mio-circle-round'), null)
    assert.equal(find('mio-circle-cap'), null)
    assert.equal(engines(), 0)
    await set({ value: 50 })
    await advance(40)
    const right = find('mio-circle-rotor'), left = find('mio-circle-overlay')
    assert.ok(angle(right) > 0 && angle(right) < 180)
    assert.equal(angle(left), 0)
    assert.equal(Number(left.style.opacity), 0)
    assert.equal(find('mio-circle-sweep').children.filter(n => n.class?.includes('mio-circle-cap')).length, 1)
    await advance(200)
    assert.equal(angle(right), 180)
    assert.equal(frames.size, 0)
    await set({ value: 75 })
    await advance(220)
    assert.equal(angle(right), 180)
    assert.equal(angle(left), 90)
    assert.equal(Number(left.style.opacity), 1)
    await set({ value: 100 })
    await advance(230)
    assert.ok(find('mio-circle-round'))
    assert.equal(find('mio-circle-cap'), null)
    assert.equal(find('mio-circle-half'), null)
    assert.equal(find('mio-progress-circle-arc'), null)
    await set({ phase: 'finishing' })
    const quarter = find('mio-progress-circle-quarter')
    assert.ok(quarter)
    await advance(200)
    assert.equal(angle(quarter.parent), 90)
    assert.equal(find('mio-progress-circle-face').style.transform, undefined)
    await set({ phase: 'completed' })
    assert.ok(find('mio-circle-round'))
    assert.equal(find('mio-progress-circle-arc'), null)
    assert.equal(frames.size, 0)
})

test('连续上报与换色、改尺寸共用一次联动，反向从当前角度接续，暂停或失败立即停止', async t => {
    const { find, set, engines, advance, frames } = await circle(t, { value: 12, variant: 'sector' })
    assert.equal(engines(), 0)
    const right = find('mio-circle-rotor')
    for (let value = 15; value < 98; value += 3) {
        await set({ value, size: value + 20, color: value % 2 ? '#abcdef' : '#234567' })
        await advance(16)
        assert.equal(find('mio-circle-rotor'), right)
        assert.ok(angle(right) <= Math.min(value * 3.6, 180))
        assert.equal(frames.size, 1)
    }
    const left = find('mio-circle-overlay')
    const before = angle(left)
    assert.ok(before > 0)
    await set({ value: 5 })
    assert.equal(angle(left), before)
    await advance(55)
    assert.ok(angle(left) < before)
    assert.equal(engines(), 1)
    await set({ value: 12, phase: 'failed' })
    assert.equal(frames.size, 0)
    assert.ok(Math.abs(angle(right) - 43.2) < .01)
    assert.equal(angle(left), 0)
    await set({ phase: 'paused', value: 32 })
    await set({ phase: 'running' })
    assert.equal(frames.size, 0)
    await set({ value: 87 })
    await advance(30)
    await set({ variant: 'ring' })
    assert.equal(frames.size, 0)
    assert.ok(find('mio-circle-cap'))
    await set({ value: 0 })
    await advance(240)
    assert.equal(find('mio-circle-round'), null)
    assert.equal(frames.size, 0)
})

test('极小扇形仍保留间隙，准备弧不碰轨道，圆环收尾短弧和轨道同径，退场不超出短边', () => {
    for (const size of [1, 8, 16, 32, 63.5, 120]) for (const side of [size, size * 1.2, size * 3]) {
        for (const variant of ['sector', 'ring']) {
            const metrics = circleMetrics({ size, variant, strokeWidth: size }, side)
            const { piece, arc, band, expansion } = circleGeometry(metrics, variant === 'ring')
            assert.ok(band > 0 && band * 2 < arc)
            assert.ok(expansion >= 1 && expansion * size <= side + 1e-8)
            if (variant === 'ring') assert.deepEqual([arc, piece, band], [size, size, metrics.stroke])
            else assert.ok(arc <= piece && piece + metrics.stroke * 2 < size)
        }
    }
})

test('动态添加图片插槽后按短边量测，退场中撤下图片立即恢复独立圆环和中心内容', async t => {
    const options = reactive({ image: false, center: false, phase: 'running', showValue: undefined })
    const { find, frames, advance } = await mountMotionView(t, async (_, createMotion) => {
        const sweep = await view('mio-progress-circle/parts/circle-sweep', { createMotion })
        const component = await view('mio-progress-circle/mio-progress-circle', {
            createMotion, useMioTheme: () => ({ isDark: false }), onPageHide() {}, onPageShow() {}
        }, { 'circle-sweep': sweep })
        return { render: () => h(component, { mask: true, value: 64, phase: options.phase, showValue: options.showValue }, {
            ...(options.image ? { default: () => h('image') } : {}),
            ...(options.center ? { center: () => h('custom-center') } : {})
        }) }
    })
    const root = find('mio-progress-circle')
    root.getBoundingClientRectAsync = async () => ({ width: 160, height: 112, left: 0, top: 0 })
    assert.ok(find('mio-progress-circle-label'))
    options.image = true
    await advance(0)
    assert.ok(find('image'))
    assert.ok(find('mio-progress-circle-mask'))
    assert.equal(find('mio-progress-circle-label'), null)
    options.showValue = true
    await nextTick()
    assert.ok(find('mio-progress-circle-shade'))
    assert.ok(find('mio-progress-circle-label'))
    options.showValue = undefined
    options.phase = 'completed'
    // 等待退场前的 App 视口读数，然后从首帧开始计时。
    await advance(0)
    await advance(170)
    assert.ok(+find('mio-progress-circle-layer').style.opacity < 1)
    Object.assign(options, { image: false, center: true })
    await advance(0)
    assert.equal(find('mio-progress-circle-mask'), null)
    assert.equal(find('mio-progress-circle-shade'), null)
    assert.ok(find('custom-center'))
    assert.equal(+find('mio-progress-circle-layer').style.opacity, 1)
    assert.match(find('mio-progress-circle-face').style.transform, /scale\(1, 1\)/)
    assert.equal(frames.size, 0)
    options.center = false
    await nextTick()
    assert.ok(find('mio-progress-circle-label'))
})

test('环心插槽立即得到校正后的实际值、百分比和阶段，切换到扇形时移除', async t => {
    const props = reactive({ min: -50, max: 150, value: 0, showValue: false })
    const { find, advance } = await mountMotionView(t, async (_, createMotion) => {
        const sweep = await view('mio-progress-circle/parts/circle-sweep', { createMotion })
        const component = await view('mio-progress-circle/mio-progress-circle', {
            createMotion, useMioTheme: () => ({ isDark: false }), onPageHide() {}, onPageShow() {}
        }, { 'circle-sweep': sweep })
        return { render: () => h(component, { ...props }, { center: ctx => h('reading', { ctx }) }) }
    })
    const color = find('reading').ctx.color
    assert.ok(color)
    assert.deepEqual(find('reading').ctx, { min: -50, max: 150, value: 0, percent: 25, phase: 'running', color })
    props.value = 100
    await advance(0)
    assert.equal(find('reading').ctx.percent, 75)
    assert.equal(angle(find('mio-circle-rotor')), 90)
    props.phase = 'finishing'
    await advance(0)
    assert.deepEqual(find('reading').ctx, { min: -50, max: 150, value: 150, percent: 100, phase: 'finishing', color })
    props.variant = 'sector'
    await advance(0)
    assert.equal(find('reading'), null)
    Object.assign(props, { variant: 'ring', phase: 'failed', value: -100 })
    await advance(0)
    assert.equal(find('reading').ctx.value, -50)
    assert.equal(find('mio-icon'), null)
})
