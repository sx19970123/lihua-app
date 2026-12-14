import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { placeTooltip } = await import(mioSource('components/mio-tooltip/core/layout.ts'))

// 所有坐标都以视口为原点，保留容器与屏幕之间的偏移。
function box(left, top, width, height) {
    return { left, top, width, height }
}

const area = box(8, 8, 304, 184)
const target = box(148, 88, 24, 24)
const bubble = { width: 64, height: 30 }

test('Tooltip 四向定位以箭头尖端计算间距，外接矩形包含箭头', () => {
    for (const [placement, rect, body, arrowCenter] of [
        ['top', box(128, 44, 64, 36), box(128, 44, 64, 30), 32],
        ['bottom', box(128, 120, 64, 36), box(128, 126, 64, 30), 32],
        ['left', box(70, 85, 70, 30), box(70, 85, 64, 30), 15],
        ['right', box(180, 85, 70, 30), box(186, 85, 64, 30), 15]
    ]) {
        assert.deepEqual(placeTooltip(area, target, bubble, placement, 8, true), { placement, rect, body, arrowCenter })
    }
})

test('Tooltip 靠近边缘时本体限位，箭头保持对准中心，遇到圆角或过短的边则隐藏', () => {
    const near = placeTooltip(area, box(10, 88, 24, 24), bubble, 'top', 8, true)
    assert.equal(near.body.left, 8)
    assert.equal(near.arrowCenter, 14)
    const far = placeTooltip(area, box(288, 88, 24, 24), bubble, 'top', 8, true)
    assert.equal(far.arrowCenter, null)
    assert.deepEqual(far.rect, box(248, 50, 64, 30))
    assert.deepEqual(far.body, far.rect)
    for (const [side, size] of [['left', { width: 54, height: 25 }], ['bottom', { width: 22, height: 30 }]]) {
        assert.deepEqual(placeTooltip(area, target, size, side, 8, true),
            placeTooltip(area, target, size, side, 8, false))
    }
})

test('Tooltip 首选方向不足时先翻面，两面都窄时选择余量较多的一侧', () => {
    assert.equal(placeTooltip(area, box(144, 12, 32, 32), bubble, 'top', 8, true).placement, 'bottom')
    assert.equal(placeTooltip(area, box(36, 50, 32, 100), bubble, 'bottom', 8, true).placement, 'right')
    assert.equal(placeTooltip(area, box(240, 50, 32, 100), bubble, 'top', 8, true).placement, 'left')
    assert.equal(placeTooltip(area, box(64, 134, 192, 20), bubble, 'right', 8, true).placement, 'top')
    assert.equal(placeTooltip(area, box(64, 30, 192, 20), bubble, 'left', 8, true).placement, 'bottom')
})

test('Tooltip 四向均无法同时容纳正文和箭头时保留间距与正文', () => {
    const plan = placeTooltip(box(8, 54, 304, 92), box(120, 92, 80, 16), { width: 160, height: 30 }, 'top', 8, true)
    assert.equal(plan.arrowCenter, null)
    assert.deepEqual(plan.rect, box(80, 54, 160, 30))
})

test('Tooltip 拖动过程连续居中，翻面后保留可用方向直至该侧放不下', () => {
    for (let x = 44; x < 248; x += 0.5) {
        const plan = placeTooltip(area, box(x, 88, 24, 24), bubble, 'top', 8, true)
        assert.equal(plan.body.left, x + 12 - bubble.width / 2)
    }
    let previous
    for (const [y, side] of [[53, 'top'], [52, 'top'], [51, 'bottom'], [53, 'bottom'], [88, 'bottom'], [125, 'top']]) {
        const plan = placeTooltip(area, box(140, y, 24, 24), bubble, 'top', 8, true, previous)
        assert.equal(plan.placement, side)
        previous = plan.placement
    }
})

test('Tooltip 隐藏不可见锚点与无法容纳的气泡，过滤无效量测和异常间距', () => {
    for (const anchor of [box(-16, 90, 24, 24), box(310, 192, 24, 24), box(NaN, 36, 44, 44),
        box(56, 52, 0, 24), area]) {
        assert.equal(placeTooltip(area, anchor, bubble, 'top', 8, true), null)
    }
    for (const width of [0, NaN, Infinity, area.width + 1]) {
        assert.equal(placeTooltip(area, target, { width, height: 30 }, 'left', 8, true), null)
    }
    assert.equal(placeTooltip(area, box(0, 110, 24, 24), bubble, 'top', 8, true).body.left, 8)
    assert.equal(placeTooltip(area, target, bubble, 'right', NaN, false).body.left, 180)
    assert.equal(placeTooltip(area, target, bubble, 'bottom', -100, false).body.top, 112)
})
