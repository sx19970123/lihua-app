import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { compileSvg, illustrations, inline } from './illustration-fixtures.mjs'

// 保留两份 ArkTS 源码的真实几何、查帧和生命周期。只替换系统图形窗口与显示刷新接口。
function harmony() {
    let now = 50
    const displays = new Set()
    const work = { matrices: 0, transforms: 0, brushes: 0, pens: 0 }
    const source = {
        on(_, callback) { this.frame = callback },
        off() { this.frame = null },
        start() { displays.add(this) },
        stop() { displays.delete(this) }
    }
    const runtime = {
        display: { getDefaultDisplaySync: () => ({ densityPixels: 2 }) },
        displaySync: { create: () => ({ ...source }) },
        systemDateTime: { TimeType: { ACTIVE: 0 }, getUptime: () => now * 1e9 },
        UTSHarmony: { getWindowStage: () => ({ getMainWindowSync: () => ({ getUIContext() {} }) }) },
        RenderNode: class { invalidate() {} },
        FrameNode: class {
            commonAttribute = {
                width: value => { this.width = value; return this.commonAttribute },
                height: value => { this.height = value; return this.commonAttribute }
            }
            commonEvent = { setOnSizeChange: callback => { this.resize = callback } }
            getRenderNode() { return { appendChild: layer => { this.layer = layer } } }
        },
        drawing: {
            Path: class {
                commands = []
                moveTo(...args) { this.commands.push(0, ...args) }
                lineTo(...args) { this.commands.push(1, ...args) }
                cubicTo(...args) { this.commands.push(2, ...args) }
                close() { this.commands.push(3) }
            },
            Matrix: class {
                constructor() { work.matrices++ }
                setMatrix(value) { this.values = [...value] }
            },
            Brush: class {
                constructor() { work.brushes++ }
                setAntiAlias() {}
                setColor(...color) { this.color = color }
            },
            Pen: class {
                constructor() { work.pens++ }
                setAntiAlias() {} setMiterLimit() {} setCapStyle() {} setJoinStyle() {}
                setStrokeWidth(width) { this.width = width }
                setPathEffect(dash) { this.dash = dash }
                setColor(...color) { this.color = color }
            },
            PathEffect: { createDashPathEffect: (dash, phase) => ({ dash, phase }) },
            CapStyle:{}, JoinStyle:{}
        }
    }
    const dir = new URL('../../uni_modules/mio-native-illustration/utssdk/app-harmony/',import.meta.url)
    const body = ['IllustrationDrawing.ets','MioIllustration.ets'].map(file =>
        stripTypeScriptTypes(readFileSync(new URL(file,dir),'utf8').replace(/^import .+$/gm,'').replace(/^export /gm,''))).join('\n')
    const plugin = Function(...Object.keys(runtime), '"use strict";\n' + body + '\nreturn { attach, update, detach }')(...Object.values(runtime))
    const host = {
        tagName:'NATIVE-VIEW', offsetWidth:180, offsetHeight:112,
        getHarmonyFrameNode() { return this.node }, bindHarmonyFrameNode(node) { this.node = node }
    }
    function paint(target = host) {
        const draws = [], stack = []
        const canvas = {
            save() { stack.push(this.matrix) },
            restore() { assert.ok(stack.length); this.matrix = stack.pop() },
            translate(){}, scale(){},
            concatMatrix(matrix) { work.transforms++; this.matrix = matrix.values },
            attachPen(pen) { this.style = pen }, detachPen() { this.style = null },
            attachBrush(brush) { this.style = brush }, detachBrush() { this.style = null },
            drawPath(path) { draws.push({ path:path.commands, matrix:this.matrix, ...this.style }) }
        }
        target.node.layer.draw({canvas, size:target.node.layer.frame})
        assert.equal(stack.length, 0)
        return draws
    }
    return { ...plugin, host, displays, paint, work, step(time) {
        now += time
        for (const task of displays) task.frame({ timestamp: now * 1e9 })
    } }
}

test('Illustration 鸿蒙按刷新时间推进并切换倍速、循环和停帧，离开后无显示订阅', () => {
    const h = harmony()
    const data = JSON.stringify(illustrations.done)
    assert.equal(h.attach('t',{},data),false)
    assert.equal(h.attach('t',h.host,'{}'),false)
    assert.ok(h.attach('t',h.host,data))
    assert.equal(h.attach('t',h.host,data),false)
    assert.deepEqual(h.paint(),[])
    assert.ok(h.update('t',0,2,false))
    const [source] = h.displays
    h.step(.25)
    const half = h.paint()
    assert.equal(half.length,1)
    assert.equal(half[0].dash.phase,218.5)
    assert.deepEqual(half[0].color,[255,82,101,234])
    assert.deepEqual(half[0].path, illustrations.done.figures[0].path)
    h.step(.56)
    assert.equal(h.displays.size,0)
    assert.equal(h.paint().length,5)
    assert.ok(h.update('t',.5,0,false))
    assert.deepEqual(h.paint(),half)
    assert.equal(h.displays.size,0)
    assert.deepEqual([h.host.node.width, h.host.node.height], ['100%', '100%'])
    for (const [width, height] of [[144,96], [304,608/3], [120,120], [240,160]]) {
        h.host.node.resize({}, {width, height})
        assert.deepEqual(h.host.node.layer.frame, {x:0, y:0, width, height})
        assert.deepEqual(h.paint(), half)
        assert.equal(h.displays.size, 0)
    }
    h.update('t',1.5,1,true)
    h.step(.6)
    assert.equal(h.displays.size,1)
    assert.ok(Math.abs(h.paint()[0].dash.phase - 218.5) < 1e-4)
    h.detach('t')
    assert.equal(h.displays.size,0)
    assert.equal(source.frame,null)
    assert.equal(h.update('t',1,1,false),false)
    assert.deepEqual(h.paint(),[])
})

test('Illustration 鸿蒙反复挂卸一个实例，不打断同屏的另一条时间轴', () => {
    const h = harmony()
    assert.ok(h.attach('active', h.host, JSON.stringify(illustrations.done)))
    h.update('active', 0, 1, true)
    for (let i = 0; i < 10; i++) {
        const other = { ...h.host, node: undefined }
        assert.ok(h.attach('other', other, JSON.stringify(illustrations.security)))
        h.update('other', 0, 2, true)
        assert.equal(h.displays.size, 2)
        h.step(.05)
        h.detach('other')
        assert.equal(h.displays.size, 1)
        assert.deepEqual(h.paint(other), [])
    }
    assert.ok(Math.abs(h.paint()[0].dash.phase - 218.5) < 1e-4)
    h.detach('active')
    assert.equal(h.displays.size, 0)
})

test('Illustration 鸿蒙纯描边示例保留完整路径，不分配或提交单位矩阵', () => {
    for (const movie of [illustrations.done, illustrations.security]) {
        const h = harmony()
        assert.ok(h.attach('t', h.host, JSON.stringify(movie)))
        for (let i = 0; i <= 192; i++) {
            h.update('t', i / 120, 0, false)
            const draws = h.paint()
            if (i === 0) assert.deepEqual(draws, [])
            if (i === 192) assert.deepEqual(draws.map(d => d.path), movie.figures.map(f => f.path))
        }
        assert.deepEqual(h.work, { matrices: 0, transforms: 0, brushes: 0, pens: movie.figures.length })
        h.detach('t')
    }
})

test('Illustration 鸿蒙从原位开始的平移不会影响紧随其后的图形', () => {
    const h = harmony()
    const movie = compileSvg(inline('<rect width="8" height="8"><animateTransform attributeName="transform" ' +
        'type="translate" from="0 0" to="20 10" dur="1s" fill="freeze"/></rect><circle cx="40" cy="30" r="3"/>'))
    assert.ok(h.attach('t', h.host, JSON.stringify(movie)))
    h.update('t', .5, 0, false)
    const [rect, circle] = h.paint()
    assert.deepEqual(rect.matrix, [1,0,10,0,1,5,0,0,1])
    assert.equal(circle.matrix, undefined)
    h.detach('t')
})

test('Illustration 鸿蒙矩阵和颜色与设计稿一致，组内图形独立填充', () => {
    const h = harmony()
    assert.ok(h.attach('g',h.host,JSON.stringify(illustrations.shapes)))
    h.update('g',.5,0,false)
    const [rectangle,circle] = h.paint()
    assert.deepEqual(rectangle.matrix,[0,-1,50,1,0,30,0,0,1])
    assert.deepEqual(rectangle.color,[255,82,101,234])
    assert.deepEqual(circle.color,[128,6,171,145])
    assert.equal(h.work.brushes, 2)
    assert.equal(h.work.pens, 0)
    h.detach('g')
})
