import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { arrowGlyph, arrowStyle } = await import(mioSource('components/mio-tooltip/core/position.ts'))
const { placeTooltip } = await import(mioSource('components/mio-tooltip/core/layout.ts'))

// 所有坐标都以视口为原点，保留容器与屏幕之间的偏移。
function box(left, top, width, height) {
    return { left, top, width, height }
}

const area = box(8, 8, 304, 184)
const target = box(148, 88, 24, 24)
const bubble = { width: 64, height: 30 }

test('Tooltip 四向定位以箭头尖端计算间距，外接矩形包含箭头', () => {
    for (const [placement, rect, body, arrowCenter, pivotX, pivotY] of [
        ['top', box(128, 44, 64, 36), box(128, 44, 64, 30), 32, 0, 21],
        ['bottom', box(128, 120, 64, 36), box(128, 126, 64, 30), 32, 0, -21],
        ['left', box(70, 85, 70, 30), box(70, 85, 64, 30), 15, 38, 0],
        ['right', box(180, 85, 70, 30), box(186, 85, 64, 30), 15, -38, 0]
    ]) {
        assert.deepEqual(placeTooltip(area, target, bubble, placement, 8, true),
            { placement, rect, body, arrowCenter, pivotX, pivotY })
    }
})

test('Tooltip 贴边、隐藏箭头与自动换向均使用实际近边作为缩放原点', () => {
    for (const [anchor, side, arrow, placement, x, y] of [
        [box(10, 88, 24, 24), 'top', true, 'top', -18, 21],
        [box(10, 88, 24, 24), 'top', false, 'top', -18, 15],
        [box(288, 88, 24, 24), 'bottom', true, 'bottom', 20, -15],
        [box(-12, 88, 24, 24), 'bottom', false, 'bottom', -32, -15],
        [box(132, 9, 24, 24), 'top', true, 'bottom', 0, -21],
        [box(132, 9, 24, 24), 'right', false, 'right', -32, -2]
    ]) {
        const plan = placeTooltip(area, anchor, bubble, side, 8, arrow)
        assert.deepEqual([plan.placement, plan.pivotX, plan.pivotY], [placement, x, y])
    }
})

for (const length of [28, 32, 40, 64]) test(`Tooltip 圆形与胶囊气泡四向覆盖箭头侧角和背面，长边 ${length}px`, () => {
    const diameter = Math.min(length, 40)
    for (const placement of ['left', 'right', 'top', 'bottom']) {
        const horizontal = placement === 'left' || placement === 'right'
        const size = horizontal ? { width: length, height: diameter } : { width: diameter, height: length }
        const plan = placeTooltip(area, target, size, placement, 8, true, { customSurface: true })
        const style = arrowStyle(plan, '#000')
        const edge = placement === 'left' || placement === 'top' ? length : 0
        const radius = diameter / 2
        assert.deepEqual(style, {
            left: (horizontal ? edge : radius) - 8 + 'px',
            top: (horizontal ? radius : edge) - 8 + 'px',
            color: '#000'
        })
        // 检查字形的底边两端都落在圆弧内部。
        const center = parseFloat(horizontal ? style.top : style.left) + 8
        for (const corner of [center - 7.25, center + 7.25]) {
            assert.ok(Math.hypot(radius - 3, corner - radius) < radius)
        }
    }
})

test('Tooltip 按箭头底边两端选择轮廓，刚好与圆角相切时保留直边', () => {
    const size = { width: 60, height: 29 }
    const side = placeTooltip(area, target, size, 'left', 8, true, { customSurface: true })
    assert.equal(arrowGlyph(side, '14px'), '\ue907')
    assert.equal(arrowGlyph(side, 8), '\ue903')
    assert.equal(arrowGlyph(side, 8.5), '\ue903')
    assert.equal(arrowGlyph(side, 20), '\ue907')
    const top = placeTooltip(area, target, size, 'top', 8, true, { customSurface: true })
    assert.equal(arrowGlyph(top, 20), '\ue900')
})

test('Tooltip 正圆贴边时保留安全偏移，侧角将露出时隐藏箭头', () => {
    const circle = { width: 40, height: 40 }
    const place = x => placeTooltip(area, box(x, 88, 24, 24), circle, 'top', 8, true, { customSurface: true })
    assert.equal(place(14).arrowCenter, 18)
    assert.equal(arrowGlyph(place(14), '50%'), '\ue904')
    assert.equal(place(13).arrowCenter, null)
    assert.equal(place(10).arrowCenter, null)
    assert.deepEqual(place(10).rect, place(10).body)
})

test('Tooltip 靠近边缘时本体限位，箭头保持对准中心，遇到圆角或过短的边则隐藏', () => {
    const near = placeTooltip(area, box(10, 88, 24, 24), bubble, 'top', 8, true)
    assert.equal(near.body.left, 8)
    assert.equal(near.arrowCenter, 14)
    const far = placeTooltip(area, box(288, 88, 24, 24), bubble, 'top', 8, true)
    assert.equal(far.arrowCenter, null)
    assert.deepEqual(far.rect, box(248, 44, 64, 30))
    assert.deepEqual(far.body, far.rect)
    for (const [side, size] of [['left', { width: 54, height: 25 }], ['bottom', { width: 22, height: 30 }]]) {
        assert.deepEqual(placeTooltip(area, target, size, side, 8, true),
            placeTooltip(area, target, size, side, 8, false))
    }
})

test('Tooltip 四向贴边时只收起箭头，外壳与缩放原点分别按实际绘制范围计算', () => {
    for (const [side, x, y, dx, dy] of [
        ['top', 10, 88, -1, 0], ['bottom', 286, 88, 1, 0],
        ['left', 148, 10, 0, -1], ['right', 148, 166, 0, 1]
    ]) {
        const at = (n, arrow) => placeTooltip(area, box(x + n * dx, y + n * dy, 24, 24), bubble, side, 8, arrow)
        const first = at(0, true)
        const hidden = at(1, true)
        const off = at(1, false)
        assert.notEqual(first.arrowCenter, null)
        assert.equal(hidden.arrowCenter, null)
        assert.equal(hidden.placement, side)
        assert.deepEqual(hidden.body, first.body)
        assert.deepEqual(hidden.rect, hidden.body)
        assert.deepEqual([hidden.pivotX, hidden.pivotY], [off.pivotX, off.pivotY])
        assert.equal(Math.abs(hidden.body.left - off.body.left) + Math.abs(hidden.body.top - off.body.top), 6)
    }
})

test('Tooltip 靠近上角横移时不会因为箭头重新出现而翻面，狭小区域仍可让出箭头空间', () => {
    for (const left of [9, 10, 9]) {
        const plan = placeTooltip(area, box(left, 49, 24, 24), bubble, 'top', 8, true)
        assert.equal(plan.placement, 'bottom')
        assert.equal(plan.body.top, 87)
    }
    const tight = box(8, 8, 80, 100)
    const plan = placeTooltip(tight, box(9, 46, 24, 24), bubble, 'top', 8, true)
    assert.equal(plan.arrowCenter, null)
    assert.deepEqual(plan.rect, box(8, 8, 64, 30))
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
        const plan = placeTooltip(area, box(140, y, 24, 24), bubble, 'top', 8, true, { previous, moving: true })
        assert.equal(plan.placement, side)
        previous = plan.placement
    }
})

test('Tooltip 四向滚动按各自真实占用回切，主动隐藏箭头时不多等 6px', () => {
    for (const [preferred, other] of [['top', 'bottom'], ['bottom', 'top'], ['left', 'right'], ['right', 'left']]) {
        for (const arrow of [true, false]) {
            let previous
            for (const [extra, expected] of [[0, preferred], [-1, other], [0, other], [5.99, other], [6, preferred]]) {
                const vertical = preferred === 'top' || preferred === 'bottom'
                const depth = (vertical ? bubble.height : bubble.width) + (arrow ? 6 : 0) + extra
                const x = preferred === 'left' ? 8 + depth : preferred === 'right' ? 312 - depth - 24 : 148
                const y = preferred === 'top' ? 8 + depth : preferred === 'bottom' ? 192 - depth - 24 : 88
                const plan = placeTooltip(area, box(x, y, 24, 24), bubble, preferred, 0, arrow, { previous })
                assert.equal(plan.placement, expected)
                previous = plan.placement
            }
        }
    }
})

test('Tooltip 当前侧已越界时立刻返回刚好够用的首选侧，左右等宽时保持可用侧', () => {
    const tight = box(8, 8, 304, 111)
    const prev = { previous: 'bottom' }
    assert.equal(placeTooltip(tight, box(148, 52, 24, 24), bubble, 'top', 8, true, prev).placement, 'top')
    const middle = box(148, 42, 24, 120)
    const left = placeTooltip(area, middle, bubble, 'top', 8, true, { previous: 'left' })
    assert.equal(left.placement, 'left')
    const right = placeTooltip(area, { ...middle, left: 147 }, bubble, 'top', 8, true, { previous: 'right' })
    assert.equal(right.placement, 'right')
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
