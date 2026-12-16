import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { drawCircle } = await import(mioSource('components/mio-progress-circle/core/draw.ts'))
const turn = 2 * Math.PI
const top = -Math.PI / 2
const spin = { angle: 1, length: 2, strength: 1 }
const base = {
    side: 64, diameter: 32, stroke: 2, variant: 'ring', phase: 'running',
    color: '#6148dd', trackColor: '#eeeeee', value: 25, appear: 1, exit: 0,
    angle: 0, length: 0, strength: 0
}

// 记录同一张画布连续绘制的路径。宿主已处理像素比，不提供图层合成能力。
function canvas() {
    const paint = []
    let path, saved
    const ctx = {
        x: 0, y: 0, globalAlpha: 1, lineCap: 'butt',
        save() { saved = { ...this } },
        restore() { Object.assign(this, saved) },
        clearRect(x, y, w, h) { paint.length = 0; paint.push([x, y, w, h]) },
        translate(x, y) { this.x += x; this.y += y },
        beginPath() { path = { arcs: [], moves: [], closed: 0 } },
        moveTo(x, y) { path.moves.push([x, y]) },
        arc(x, y, r, start, end, reverse) {
            assert.ok(r > 0 && [x, y, r, start, end].every(Number.isFinite))
            path.arcs.push({ x, y, r, start, end, reverse })
        },
        closePath() { path.closed++ },
        stroke() { paint.push({ ...path, width: this.lineWidth, cap: this.lineCap, color: this.strokeStyle, alpha: this.globalAlpha }) },
        fill() { paint.push({ ...path, color: this.fillStyle, alpha: this.globalAlpha }) }
    }
    Object.defineProperty(ctx, 'globalCompositeOperation', { set: () => assert.fail('合成模式不可用') })
    return props => {
        const frame = { ...base, ...props }
        drawCircle(ctx, frame)
        assert.deepEqual(paint[0], [0, 0, frame.side, frame.side])
        assert.deepEqual([ctx.x, ctx.y, ctx.globalAlpha, ctx.lineCap], [0, 0, 1, 'butt'])
        return paint.slice(1)
    }
}

test('圆形进度从十二点顺时针展开，零进度无圆点，满格闭合，失败保留比例', () => {
    const draw = canvas()
    for (const variant of ['ring', 'sector']) {
        const [track, empty] = draw({ variant, value: 0 })
        assert.equal(track.color, base.trackColor)
        assert.equal(track.arcs[0].r, 15)
        assert.equal(empty, undefined)
        const [, partial] = draw({ variant, phase: 'failed' })
        assert.equal(partial.color, base.color)
        assert.deepEqual(partial.moves, variant === 'sector' ? [[0, 0]] : [])
        const [arc] = partial.arcs
        assert.deepEqual([arc.start, arc.end, arc.reverse], [top, 0, false])
        if (variant === 'ring') assert.equal(partial.cap, 'round')
        const [, full] = draw({ variant, value: 100 })
        assert.equal(full.arcs[0].end - full.arcs[0].start, turn)
        assert.equal(full.closed, 1)
        assert.deepEqual(full.moves, [])
    }
})

test('准备仅转动短弧，圆环收尾沿满格轨道旋转低亮弧', () => {
    const draw = canvas()
    for (const variant of ['ring', 'sector']) {
        const [track, arc] = draw({ variant, phase: 'preparing', ...spin })
        assert.equal(arc.cap, 'round')
        assert.equal(arc.color, base.color)
        assert.equal(arc.arcs[0].r, variant === 'ring' ? track.arcs[0].r : 7.2)
        assert.equal(arc.arcs[0].start, top - 1)
        assert.equal(arc.arcs[0].end, top + 1)
    }
    const [, fill, arc] = draw({ phase: 'finishing', value: 100, ...spin })
    assert.equal(arc.arcs[0].r, fill.arcs[0].r)
    assert.equal(arc.alpha, .36)
})

test('扇形收尾用同一路径的逆向圆头轮廓镂空，退场由中心向外掏空', () => {
    const draw = canvas()
    const full = { variant: 'sector', value: 100 }
    const [, disk] = draw({ ...full, phase: 'finishing', ...spin })
    assert.equal(disk.closed, 2)
    const [outer, a, head, b, tail] = disk.arcs
    assert.deepEqual(disk.arcs.map(arc => arc.reverse), [false, true, true, false, true])
    assert.ok(outer.r > a.r && a.r > b.r && b.r > 0)
    assert.ok(Math.abs(a.r - b.r - 2 * head.r) < 1e-9)
    assert.equal(head.r, tail.r)
    assert.equal(a.start, b.end)
    assert.equal(a.end, b.start)
    const leaving = { ...full, phase: 'completed' }
    const [, hollow] = draw({ ...leaving, exit: .25 })
    assert.equal(hollow.arcs.length, 2)
    assert.equal(hollow.arcs[1].reverse, true)
    assert.ok(hollow.arcs[1].r < hollow.arcs[0].r)
    assert.equal(draw({ ...leaving, exit: .5 }).length, 1)
    assert.deepEqual(draw({ ...leaving, exit: 1 }), [])
})

test('圆形进度入场和散开均不出界，极小尺寸的预备弧不碰外框', () => {
    const draw = canvas()
    assert.deepEqual(draw({ appear: 0 }), [])
    for (const diameter of [1, 8, 16, 32, 64]) for (const side of [diameter, diameter * 2]) {
        const props = { variant: 'sector', diameter, side, stroke: diameter * .16 }
        const [track, spinArc] = draw({ ...props, phase: 'preparing', ...spin })
        assert.ok(spinArc.arcs[0].r + spinArc.width / 2 < track.arcs[0].r - track.width / 2)
        const [dot] = draw({ ...props, appear: .1 })
        const [out] = draw({ ...props, exit: .75 })
        assert.ok(dot.arcs[0].r < track.arcs[0].r)
        assert.ok(out.alpha < track.alpha && out.width < track.width)
        assert.ok(out.arcs[0].r + out.width / 2 <= side / 2)
    }
})
