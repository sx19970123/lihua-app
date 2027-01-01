import test from 'node:test'
import assert from 'node:assert/strict'
import { mioSource } from './runtime.mjs'
import { compileSvg, core, illustrations, inline, svgFile } from './illustration-fixtures.mjs'

const { parsePath } = await import(mioSource(core + 'svg/path.ts'))
const { frames } = await import(mioSource(core + 'svg/frames.ts'))
const { readSvg } = await import(mioSource(core + 'svg/xml.ts'))
const { sampleFrame } = await import(mioSource(core + 'platform/paint.ts'))
const at = (figure, time) => sampleFrame(figure.frames, time, [])
const near = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) < tolerance, actual + ' ≠ ' + expected)

test('Illustration 读取真实设计稿，首帧全隐藏，圆环、勾、三笔光芒依次完成，1.6 秒与静态稿重合', () => {
    const movie = illustrations.done
    const [ring, check, a, b, c] = movie.figures
    assert.deepEqual(movie.box, [0, 0, 360, 224])
    assert.equal(movie.duration, 1.6)
    assert.equal(movie.loop, false)
    assert.equal(movie.figures.length, 5)
    assert.equal(compileSvg(svgFile('done-static')), svgFile('done-static'))
    const paths = [...svgFile('done-static').matchAll(/ d="([^"]+)"/g)].map(m => parsePath(m[1]))
    for (const [i, shape] of movie.figures.entries()) {
        assert.deepEqual(shape.path, paths[i])
        assert.ok(shape.gapCovers)
        assert.equal(at(shape, 0)[16], shape.dash[0])
        assert.equal(at(shape, 1.6)[16], 0)
        assert.equal(at(shape, 1.6)[14], 1)
        assert.equal(shape.cap, 'round')
        assert.equal(shape.frames[0].length, 17)
    }
    assert.equal(at(check, .78)[16], 175)
    assert.equal(at(ring, 1)[16], 0)
    assert.ok(at(check, 1)[16] > 0 && at(check, 1)[16] < 175)
    assert.ok(at(a, 1.3)[16] < 24 && at(b, 1.3)[16] === 26 && at(c, 1.3)[16] === 20)
    // 按贝塞尔参数独立算横坐标和目标值，检查自适应插值误差。
    for (let i = 1; i < 500; i++) {
        const t = i / 500, u = 1 - t
        const time = 3*u*u*t*.33 + 3*u*t*t*.67 + t*t*t
        const phase = 437 * (1 - 3*u*u*t*.1 - 3*u*t*t*.9 - t*t*t)
        near(at(ring, time)[16], phase, .032)
    }
})

test('Illustration 归一化虚线按各条曲线长度换算，组内同时起笔，延迟期间不露出圆头', () => {
    const { duration, figures } = illustrations.security
    assert.equal(duration, 1.6)
    assert.equal(figures.length, 8)
    assert.deepEqual(figures[0].frames, figures[1].frames)
    for (const shape of figures) {
        assert.ok(shape.gapCovers)
        assert.equal(shape.dash.length, 2)
        assert.equal(shape.dash[0], shape.dash[1])
        assert.equal(at(shape, 0)[16], shape.dash[0])
        assert.equal(at(shape, duration)[16], 0)
    }
    assert.equal(at(figures[2], .48)[16], figures[2].dash[0])
    near(at(figures[2], .785)[16], figures[2].dash[0] / 2)
    near(figures[0].dash[0], 250.92, .01)
})

test('Illustration SVG 路径处理相对、多子路径、隐式重复、光滑控制点、弧标记和闭合起点', () => {
    assert.deepEqual(parsePath('m2 3 1 2 h3 v-4z m1 1L.5-.25'), [0,2,3,1,3,5,1,6,5,1,6,1,3,0,3,4,1,.5,-.25])
    assert.deepEqual(parsePath('M0 0 q3 6 6 0t6 0'), [0,0,0,2,2,4,4,4,6,0,2,8,-4,10,-4,12,0])
    assert.deepEqual(parsePath('M0 0C0 1 2 3 4 5s1 1 2 3'), [0,0,0,2,0,1,2,3,4,5,2,6,7,5,6,6,8])
    const arc = parsePath('M0 0a10 10 0 0120 0')
    assert.equal(arc.length, 17)
    near(arc[8], 10)
    near(arc[9], -10)
    assert.deepEqual(arc.slice(-2), [20, 0])
    assert.deepEqual(parsePath('M0 0A0 5 0 1 1 10 4A4 4 0 0 1 10 4'), [0,0,0,1,10,4])
    for (const bad of ['H1','M1 2C','M1 2 A2 2 0 3 0 4 4', 'M0 0Z 1', 'M1e1000 0']) assert.throws(() => parsePath(bad))
})

test('Illustration 矩阵、基础图形、画笔继承和透明度在一份时间轴中合成', () => {
    const [rect, circle] = illustrations.shapes.figures
    assert.deepEqual(at(rect, .5).slice(1, 7), [0,1,-1,0,50,30])
    assert.equal(at(circle, .5)[10], .5)
    const movie = compileSvg('<svg width="120px" height="60"><g opacity=".5" stroke="#E634" stroke-width="3" transform="scale(2)">' +
        '<line x1="1" x2="20" stroke-dasharray="3,2,1"/><ellipse cx="10" cy="9" rx="4" ry="2"/>' +
        '<polyline points="1,2 3,4"/><polygon points="1,1 20,2 5,6" fill-rule="evenodd" fill="blue" style="fill: red; stroke: none">' +
        '<animate attributeName="fill" from="red" to="rgb(0, 0, 255)" dur="1s" fill="freeze"/></polygon>' +
        '<animateTransform attributeName="transform" type="translate" values="0;20 0" additive="sum" dur="1s" fill="freeze"/></g></svg>')
    assert.deepEqual(movie.box, [0,0,120,60])
    const [line, ellipse, polyline, polygon] = movie.figures
    assert.deepEqual(line.dash, [3,2,1,3,2,1])
    assert.equal(ellipse.path.length, 32)
    assert.deepEqual(polyline.path, [0,1,2,1,3,4])
    assert.equal(polygon.path.at(-1), 3)
    assert.equal(polygon.evenOdd, true)
    assert.deepEqual(at(polygon,.5).slice(1,11), [2,0,0,2,20,0,127.5,0,127.5,.5])
    near(at(line,1)[14], 34/255)
    assert.equal(at(polygon,1)[14], 0)
    assert.equal(at(line,1)[15], 3)
})

test('Illustration 空层只在采样前检查一次，层级仍计入复杂度预算', () => {
    let reads = 0
    const empty = { tracks: [], get style() { reads++; return {} } }
    const track = { name: 'opacity', knots: () => [1], sample: time => [time] }
    const layers = [empty, { style: {}, tracks: [track] }]
    const result = frames(layers, 1, 1, { frames: 10, work: 100 })
    assert.deepEqual(result.map(row => row[10]), [0,1])
    assert.equal(reads, 1)
    assert.throws(() => frames([empty], 1, 1, { frames: 10, work: 0 }), /过于复杂/)
})

test('Illustration 空分组不改变关键帧，纯画笔分组和只有动画的分组仍能向下继承', () => {
    const group = content => compileSvg(inline('<g transform="translate(5 8)" stroke="blue" opacity=".5"><g>' +
        '<animate attributeName="opacity" values="0;1" dur="1s" fill="freeze"/>' + content + '</g></g>'))
    const brush = 'stroke-linecap="round" stroke-dasharray="6 4"'
    const flat = group('<path d="M0 0H50" ' + brush + '/>')
    const nested = group('<g><g ' + brush + '><path d="M0 0H50"/></g></g>')
    assert.deepEqual(nested, flat)
    const [line] = nested.figures
    assert.equal(line.cap, 'round')
    assert.deepEqual(line.dash, [6,4])
    assert.deepEqual(at(line, .5).slice(5,7), [5,8])
    assert.equal(at(line, .5)[14], .25)
})

test('Illustration 开始、重复、移除和离散帧的左右极限不串帧，indefinite 交给播放策略', () => {
    const fig = animation => compileSvg(inline('<circle r="3" opacity=".2"><animate attributeName="opacity" ' + animation + '/></circle>'))
    const finite = fig('begin="500ms" dur="1s" from="0" to="1" repeatCount="2"')
    assert.equal(finite.duration, 2.5)
    const shape = finite.figures[0]
    for (const [time, value] of [[0,.2],[.49,.2],[.5,0],[1,.5],[1.499,.999],[1.5,0],[2.49,.99],[2.5,.2]]) near(at(shape,time)[10], value)
    const discrete = fig('values="0;.6;1" calcMode="discrete" keyTimes="0;0.2;0.7" dur="1" fill="freeze"').figures[0]
    for (const [time, value] of [[.1999,0],[.2,.6],[.699,.6],[.7,1],[1,1]]) near(at(discrete,time)[10],value)
    const infinite = fig('values="0;1" dur="2s" repeatCount="indefinite"')
    assert.equal(infinite.duration, 2)
    assert.equal(infinite.loop, true)
    assert.equal(at(infinite.figures[0],2)[10], 1)
    const short = fig('begin="100ms" dur="200ms" from="0" to="1"')
    assert.equal(short.duration,.3)
    near(at(short.figures[0],.299)[10],.995)
    near(at(short.figures[0],.3)[10],.2)
})

test('Illustration 同一图形的短动画在结束后冻结，长动画继续变化', () => {
    const movie = compileSvg(inline('<circle r="3">' +
        '<animate attributeName="opacity" from="0" to="1" dur=".5s" fill="freeze"/>' +
        '<animate attributeName="stroke-width" values="0;3" dur="1.5s" fill="freeze"/></circle>'))
    const shape = movie.figures[0]
    for (const time of [.25,.5,.75,1,1.25,1.5]) {
        near(at(shape,time)[10],Math.min(1,time*2))
        near(at(shape,time)[15],time*2)
    }
    assert.equal(shape.frames.length,3)
})

test('Illustration 四整圈旋转不被误判为静态，较短的无限轨道在整轮结束前持续播放', () => {
    const rotate = '<rect width="3" height="2"><animateTransform attributeName="transform" type="rotate" ' +
        'from="0" to="1440" dur="4s" fill="freeze"/></rect>'
    const pulse = '<g><animate attributeName="opacity" from="0" to="1" dur=".75s" repeatCount="indefinite"/>' +
        '<circle r="3"/><circle r="2"/></g>'
    for (const order of [rotate + pulse, pulse + rotate]) {
        const movie = compileSvg(inline(order))
        assert.equal(movie.duration, 4)
        assert.equal(movie.loop, true)
        const rect = movie.figures.find(shape => shape.path.length === 13)
        for (const time of [.25,1.25,2.25,3.25]) {
            near(at(rect,time)[1],0)
            near(at(rect,time)[2],1)
        }
        for (const shape of movie.figures.filter(f => f !== rect)) {
            for (const time of [0,.375,.75,1.125,2.25,3.75,4]) near(at(shape,time)[10],time % .75 / .75)
        }
    }
    assert.throws(() => compileSvg(inline(rotate.replace('1440','1000000'))), /旋转/)
    assert.throws(() => compileSvg(inline(rotate + pulse.replace('.75s','.00001s'))), /重复/)
})

test('Illustration 路径形变降级，圆环、对勾和三笔光芒同时取到完成态，对照静态稿', () => {
    const still = compileSvg(svgFile('done-morph'))
    assert.equal(typeof still, 'string')
    assert.equal(compileSvg(still), still)
    assert.doesNotMatch(still, /<animate|<set\b|<discard/)
    const { attrs, children: [ring, check, sparks] } = readSvg(still)
    const original = readSvg(svgFile('done-static'))
    assert.equal(attrs.viewBox, original.attrs.viewBox)
    assert.deepEqual([ring, check, ...sparks.children].map(p => p.attrs.d), original.children.map(p => p.attrs.d))
    assert.equal(ring.attrs['stroke-dashoffset'], '0')
    assert.equal(sparks.attrs.opacity, '1')
})

test('Illustration 取 values 最后一项，覆盖内联样式，保留分组变换和归一化描边', () => {
    const source = inline('<g transform="translate(1 2)" style="opacity: 0; fill: red">' +
        '<animateTransform attributeName="transform" type="scale" additive="sum" values="1;2" dur="1s"/>' +
        '<animate attributeName="opacity" values="0; .5; 1; " dur="1s"/>' +
        '<path d="M0 0H1" pathLength="1" stroke-dasharray="1" style="stroke-dashoffset: 1; stroke: blue">' +
        '<animate attributeName="d" to="M0 0H3" values="M0 0H1; M0 0H9; " dur="1s"/>' +
        '<animate attributeName="stroke-dashoffset" to="0" dur="1s"/></path></g>')
    const still = compileSvg(source)
    const [group] = readSvg(still).children
    assert.equal(group.attrs.transform, 'translate(1 2) scale(2)')
    assert.equal(group.attrs.opacity, '1')
    assert.equal(group.attrs.fill, 'red')
    assert.equal(group.attrs.style, undefined)
    const path = group.children[0].attrs
    assert.equal(path.d, 'M0 0H9')
    assert.equal(path.pathLength, '1')
    assert.equal(path['stroke-dashoffset'], '0')
    assert.equal(path.stroke, 'blue')
})

test('Illustration 无法确定终值时保留原始图形，混合动画不交给系统图片控件自行起播', () => {
    for (const motion of [
        '<animateMotion path="M0 0H9" dur="1s"/>', '<animate attributeName="d" by="M1 1H9"/>',
        '<animate attributeName="d" values="M1 1H9;invalid" dur="1s"/>', '<animate attributeName="d" values="0;1" dur="1s"/>',
        '<animate attributeName="opacity" by=".5" dur="1s"/>',
        '<animate attributeName="opacity" to=".1" href="#other" dur="1s"/>',
        '<animate attributeName="onclick" to="alert(1)"/>', '<discard begin="1s"/>'
    ]) {
        const still = compileSvg(inline('<path d="M0 0H1" opacity=".7">' + motion + '</path>'))
        assert.doesNotMatch(still, /animate|discard|alert|onclick|href/)
        const [path] = readSvg(still).children
        assert.equal(path.attrs.d, 'M0 0H1')
        assert.equal(path.attrs.opacity, '.7')
    }
    const css = compileSvg(inline('<style>@keyframes pulse{}</style><circle r="8" style="animation: pulse 1s; fill: red"/>'))
    assert.doesNotMatch(css, /pulse|keyframes|animation/)
    assert.equal(readSvg(css).children[0].attrs.fill, 'red')
})

test('Illustration 没有明确画框或完整时间轴时，仍可用静态终值呈现', () => {
    const source = '<svg><path d="M1 1H9" stroke="blue" opacity="0">' +
        '<animate attributeName="opacity" dur="indefinite" values="0;1"/>' +
        '<animateTransform attributeName="transform" type="translate" to="4 3" dur="1s"/></path></svg>'
    const [path] = readSvg(compileSvg(source)).children
    assert.equal(path.attrs.opacity, '1')
    assert.equal(path.attrs.transform, 'translate(4 3)')
    assert.equal(path.attrs.d, 'M1 1H9')
})

test('Illustration 形状尺寸与 set 的终值生效，不转发外部引用、未知目标和活动内容', () => {
    const still = compileSvg(inline('<circle cx="4" r="3" opacity="0"><animate attributeName="r" values="3;6" dur="1s"/>' +
        '<set attributeName="opacity" to="1"/><set attributeName="href" to="https://example.invalid"/>' +
        '<animate attributeName="fill" to="url(#other)"/></circle>'))
    assert.doesNotMatch(still, /href|other|invalid|<set/)
    const [circle] = readSvg(still).children
    assert.equal(circle.attrs.r, '6')
    assert.equal(circle.attrs.opacity, '1')
    assert.equal(circle.attrs.cx, '4')
    const motion = '<animate attributeName="d" to="M1 1H9" dur="1s"/>'
    for (const markup of ['<script/>', '<foreignObject/>', '<g onload="run()"/>', '<g>', '<circle r="1" stroke-dasharray="0.00001"/>']) {
        assert.throws(() => compileSvg(inline('<path>' + motion + '</path>' + markup)))
    }
})

test('Illustration 不执行脚本或外部实体，拒绝畸形 XML、无效时间轴、过密虚线和超限关键帧', () => {
    const animate = '<animate attributeName="opacity" values="0;1" dur="1s"/>'
    const path = (attrs, motion = animate) => inline('<path d="M0 0H100" ' + attrs + '>' + motion + '</path>')
    for (const xml of ['', '<html/>', '<svg></svg>bad', '<svg><g></svg>', '<svg onload="x()"/>',
        '<!DOCTYPE svg><svg/>', inline('<script>alert()</script>'), inline('<foreignObject/>'),
        inline('<style>@keyframes spin{}</style>'), inline('<g style="animation: spin 2s"/>'),
        path('stroke-dasharray="0.00001"'), path('stroke="url(#g)"'), path('clip-path="url(#mask)"'),
        path('', animate.replace('1s','0s')), path('', animate.replace('1s','4000s')),
        path('', animate.replace('dur=', 'repeatCount="999" dur=')), path('', animate.replace('dur=', 'keyTimes="0;.6" dur=')),
        path('', animate.replace('dur=', 'calcMode="spline" keySplines="1 0 2 1" dur=')),
        inline('<g>'.repeat(35) + '</g>'.repeat(35)), inline(' '.repeat(1024*1024))]) {
        assert.throws(() => compileSvg(xml), xml.slice(0, 90))
    }
})

test('Illustration 以最终精度限制整幅图的虚线展开量，静态终值也不能绕过', () => {
    const lines = '<path d="M0 0H128" stroke-dasharray=".0078125"/>'
    const group = (content, animation = '<animate attributeName="opacity" from="0" to="1" dur="1s"/>') =>
        inline('<g stroke="blue">' + animation + content + '</g>')
    assert.equal(compileSvg(group(lines.repeat(2))).figures.length, 2)
    assert.throws(() => compileSvg(group(lines.repeat(3))), /虚线过密/)
    assert.throws(() => compileSvg(group(lines.repeat(3), '<animate attributeName="d" to="M0 0H1" dur="1s"/>')), /虚线过密/)
    const tiny = Array(64).fill('.0000002').join(' ')
    assert.throws(() => compileSvg(group('<path d="M0 0H.001" stroke-dasharray="' + tiny + '"/>')), /虚线过密/)
    assert.deepEqual(compileSvg(group('<path d="M0 0H1" stroke-dasharray="0 0"/>')).figures[0].dash, [])
})

test('Illustration 鸿蒙 Canvas 回写虚线数组时，多帧、换图形和重播都不改变原始间距', async () => {
    const { painter } = await import(mioSource(core + 'platform/paint.ts', new Set(['APP', 'APP-HARMONY'])))
    const movie = structuredClone(illustrations.done)
    const calls = []
    const ctx = {
        setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, stroke() {},
        setLineDash(dash) {
            calls.push([...dash])
            for (let i = 0; i < dash.length; i++) dash[i] /= 3
        }
    }
    const render = painter(ctx, movie)
    for (let i = 0; i < 120; i++) render(.5, 720, 480)
    assert.ok(calls.length && calls.every(([on, off]) => on === 437 && off === 437))
    render(1.6, 720, 480)
    render(0, 720, 480)
    render(.5, 720, 480)
    assert.deepEqual(calls.at(-1), [437, 437])
    assert.deepEqual(movie, illustrations.done)

    const mixed = compileSvg(inline('<g fill="none" stroke="blue"><path d="M0 5H90" stroke-dasharray="16 10 4 10">' +
        '<animate attributeName="stroke-dashoffset" from="-40" to="0" dur="1s"/></path>' +
        '<path d="M0 15H90" stroke-dasharray="0 15"/><path d="M0 25H90"/></g>'))
    const paint = painter(ctx, mixed)
    paint(.25, 300, 180)
    paint(.75, 300, 180)
    assert.deepEqual(calls.slice(-6), [[16,10,4,10], [0,15], [], [16,10,4,10], [0,15], []])
})

for (const platform of ['APP-ANDROID', 'APP-IOS']) {
    test('Illustration ' + platform + ' Canvas 压缩横轴时，竖线与折线的虚线不随之变密', async () => {
        const { painter } = await import(mioSource(core + 'platform/paint.ts', new Set(['APP', platform])))
        const movie = compileSvg(inline('<g stroke="blue" stroke-dasharray="15 15" stroke-dashoffset="5" fill="none">' +
            '<animateTransform attributeName="transform" type="scale" from="1 1" to=".000001 1" dur="1s" fill="freeze"/>' +
            '<path d="M50 0V60"/><path d="M0 10H80"/><path d="M20 0V60H40"/></g>'))
        const calls = []
        const render = painter({
            beginPath() {}, moveTo() {}, lineTo() {}, clearRect() {}, setTransform() {},
            setLineDash(values) { this.length = values[0] },
            stroke() { calls.push([this.length, this.lineDashOffset]) }
        }, movie)
        for (const time of [0, 1, 0]) render(time, 200, 120)
        for (let i = 0; i < 9; i++) {
            const ratio = i === 4 ? .000002 : 2
            near(calls[i][0], 15 * ratio, 1e-9)
            near(calls[i][1], 5 * ratio, 1e-9)
        }
        assert.ok(movie.figures.every(figure => figure.dash[0] === 15))
    })
}

for (const [platform, ratio] of [['WEB',1], ['MP-WEIXIN',1], ['APP-IOS',6], ['APP-ANDROID',6], ['APP-HARMONY',1]]) {
    test('Illustration ' + platform + ' 画布对照虚线物理像素和 0、50%、100% 定位', async () => {
        const targets = new Set(platform.startsWith('APP') ? ['APP', platform] : [platform])
        const { painter } = await import(mioSource(core + 'platform/paint.ts', targets))
        const movie = compileSvg(inline('<line x2="80" stroke="blue" stroke-dasharray="80" stroke-dashoffset="80">' +
            '<animate attributeName="stroke-dashoffset" to="0" dur="1s" fill="freeze"/></line>'))
        const calls = []
        const ctx = {
            beginPath() {}, moveTo() {}, lineTo() {}, clearRect() {}, setTransform() {}, fill() {},
            setLineDash(dash) { this.dash = dash },
            stroke() { calls.push([this.dash[0],this.lineDashOffset]) }
        }
        const render = painter(ctx, movie)
        for (const t of [0,.5,1]) render(t,600,360)
        assert.deepEqual(calls, [[80*ratio,40*ratio], [80*ratio,0]])
    })
}
