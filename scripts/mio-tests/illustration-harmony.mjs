import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { illustrations } from './illustration-fixtures.mjs'

// 保留两份 ArkTS 源码的真实几何、查帧和生命周期。只替换系统图形窗口与显示刷新接口。
function harmony() {
    let now = 50
    const displays = new Set()
    const source = {
        on(_, callback) { this.frame = callback },
        off() { this.frame = null },
        start() { displays.add(this) },
        stop() { displays.delete(this) }
    }
    const runtime = {
        display: { getDefaultDisplaySync: () => ({ densityPixels: 2 }) },
        displaySync: { create: () => source },
        systemDateTime: { TimeType: { ACTIVE: 0 }, getUptime: () => now * 1e9 },
        UTSHarmony: { getWindowStage: () => ({ getMainWindowSync: () => ({ getUIContext() {} }) }) },
        RenderNode: class { invalidate() {} },
        FrameNode: class {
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
            Matrix: class { setMatrix(value) { this.values = [...value] } },
            Brush: class { setAntiAlias() {} setColor(...color) { this.color = color } },
            Pen: class {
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
    function paint() {
        const draws = []
        const canvas = {
            save(){}, restore(){}, translate(){}, scale(){},
            concatMatrix(matrix) { this.matrix = matrix.values },
            attachPen(pen) { this.style = pen }, detachPen() { this.style = null },
            attachBrush(brush) { this.style = brush }, detachBrush() { this.style = null },
            drawPath(path) { draws.push({ path:path.commands, matrix:this.matrix, ...this.style }) }
        }
        host.node.layer.draw({canvas, size:host.node.layer.frame})
        return draws
    }
    return { ...plugin, host, displays, paint, source, step(time) {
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
    h.host.node.resize({}, {width:240,height:160})
    assert.deepEqual(h.host.node.layer.frame,{x:0,y:0,width:240,height:160})
    h.update('t',1.5,1,true)
    h.step(.6)
    assert.equal(h.displays.size,1)
    assert.ok(Math.abs(h.paint()[0].dash.phase - 218.5) < 1e-4)
    h.detach('t')
    assert.equal(h.displays.size,0)
    assert.equal(h.source.frame,null)
    assert.equal(h.update('t',1,1,false),false)
    assert.deepEqual(h.paint(),[])
})

test('Illustration 鸿蒙矩阵和颜色与设计稿一致，组内图形独立填充', () => {
    const h = harmony()
    assert.ok(h.attach('g',h.host,JSON.stringify(illustrations.shapes)))
    h.update('g',.5,0,false)
    const [rectangle,circle] = h.paint()
    assert.deepEqual(rectangle.matrix,[0,-1,50,1,0,30,0,0,1])
    assert.deepEqual(rectangle.color,[255,82,101,234])
    assert.deepEqual(circle.color,[128,6,171,145])
    h.detach('g')
})
