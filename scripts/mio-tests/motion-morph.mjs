import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { frameClock } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const load = (name, flags) => import(mioSource('shared/mio/motion/' + name + '.ts', flags))
const { createMotionEngine } = await load('core/engine')
const { createBridge } = await load('platform/native/bridge')
const { signedDistance } = await load('effects/morph-field')
const { soften } = await load('effects/morph-paint')
const { morphPlan } = await load('effects/morph-plan')
const config = { width: 96, height: 48, fontSize: 28, pixelRatio: 1, from: '123', to: '456' }
const host = () => ({ style: { setProperty(name, value) { this[name] = value } }, isConnected: true })

// 每个数字画一条带灰阶边缘、位置不同的竖线，能精确对照所有像素。
function canvas() {
    let alpha, image
    const writes = [], masks = []
    const context = {
        canvas: { width: 20, height: 10 },
        measureText() { return { width: 10 } },
        clearRect(_, __, w, h) { alpha = new Uint8ClampedArray(w * h) },
        fillText(digit, x) {
            const { width, height } = this.canvas
            const start = Math.floor(x - 5 + Number(digit))
            for (let y = 15; y < height - 15; y++) {
                const left = y * width + start
                alpha.fill(255, left, left + 4)
                alpha[left + 4] = 85
            }
        },
        getImageData(_, __, w, h) {
            const data = new Uint8ClampedArray(w * h * 4)
            if (alpha) {
                for (let i = 0; i < alpha.length; i++) data[4 * i + 3] = alpha[i]
                masks.push(alpha)
                alpha = null
            }
            return { data }
        },
        putImageData(next, x, y) {
            assert.deepEqual([x, y], [0, 0])
            if (image) assert.equal(next, image)
            image = next
            writes.push(next.data.slice())
        }
    }
    return { context, masks, writes, mask: () => writes.at(-1).filter((_, i) => i % 4 === 3) }
}

test('距离场保留内外符号、对角距离和抗锯齿像素，虚化不串行、不泄漏到对侧', () => {
    const a = new Uint8ClampedArray(11 * 7)
    a[3 * 11 + 4] = 255
    a[5 * 11 + 10] = 64
    const d = signedDistance(a, 11, 7)
    assert.equal(d[0], 5)
    assert.equal(d[3 * 11 + 4], -1)
    assert.ok(Math.abs(d[5 * 11 + 10] - (.5 - 64 / 255)) < .0001)
    const source = new Float32Array(21 * 19)
    source[9 * 21 + 10] = 1
    soften(source, new Float32Array(source.length), 21, 19, 2)
    assert.ok(Math.abs(source.reduce((s, v) => s + v, 0) - 1) < .00001)
    assert.ok(source[199] > source[201] && source[201] > 0)
    assert.ok(Math.abs(source[201] - source[241]) < 1e-6)
    assert.equal(source[189], 0)
})

test('固定位数字位、曲线范围和绘制预算在挂载前验证，形态定义不会被调用方反向修改', () => {
    const point = { x: .4, y: .2, radiusX: .1, radiusY: .2 }
    const via = [{ at: .2, shape: { ellipses: [point] } }, { at: .75, shape: 'capsule' }]
    const plan = morphPlan({ ...config, via })
    point.x = 2
    assert.ok(plan.via[0].blobs[0].x < plan.width / 2)
    assert.deepEqual(plan.via.map(v => v.at), [.2, .75])
    assert.ok(morphPlan({ ...config, via: [] }).via.length === 0)
    for (const invalid of [
        { fontSize: NaN }, { fontWeight: 99 }, { pixelRatio: 0 }, { width: Infinity }, { effect: 'unknown' },
        { via }, { via: 'fire' }, { via: { ellipses: [] } }, { via: [{ at: 0, shape: 'dots' }] },
        { via: [{ at: .7, shape: 'dots' }, { at: .7, shape: 'dots' }] },
        { via: Array(7).fill({ at: .1, shape: 'dots' }) }, { effect: 'crossfade', via: 'liquid' },
        { fill: { colors: ['#fff'] } }, { color: 'red' }
    ]) assert.throws(() => morphPlan({ ...config, ...invalid }))
    const big = morphPlan({ ...config, width: 500, height: 200, pixelRatio: 8 })
    assert.ok(big.width * big.height <= 160000)
    for (const unsupported of [{ to: '99' }, { to: '1.5' }, { to: '文字' }, { width: 30 }]) {
        assert.equal(typeof morphPlan({ ...config, ...unsupported }), 'string')
    }
})

for (const platform of ['WEB', 'MP-WEIXIN']) {
    const flags = new Set([platform])
    const backend = platform === 'WEB' ? (await load('platform/web/web', flags)).web : (await load('platform/weixin/weixin', flags)).weixin
    const rig = (opts = {}) => {
        const timer = frameClock(), node = host(), draw = canvas()
        const fx = createMotionEngine({}, backend, timer.clock)
        const paint = fx.morphText(node, { ...config, ...opts, context: draw.context })
        assert.equal(paint.active, true, paint.reason)
        return { ...draw, ...timer, node, paint, fx }
    }

    test(platform + ' 端点保留原字、缓存按字重区分，暂停跳转与反向只复用一份绘制缓冲', () => {
        const { fx, node, paint, mask, writes, masks, context, advance, frames } = rig()
        assert.equal(ref(paint).value, paint)
        assert.equal(paint.path, backend.path)
        assert.equal(masks.length, 2)
        assert.deepEqual(mask(), masks[0])
        const job = fx.to(paint, { value: 1, duration: 600, ease: 'linear' })
        assert.equal(job.path, 'script')
        advance(300)
        const mid = mask()
        assert.notDeepEqual(mid, masks[0])
        assert.notDeepEqual(mid, masks[1])
        assert.equal(mid[24 * 96 + 38], 255)
        job.pause()
        job.seek(600)
        assert.deepEqual(mask(), masks[1])
        job.reverse()
        job.resume()
        advance(300)
        assert.deepEqual(mask(), mid)
        advance(300)
        assert.deepEqual(mask(), masks[0])
        assert.equal(job.state, 'finished')
        assert.equal(frames.size, 0)
        assert.equal(masks.length, 2)
        assert.ok(writes.length >= 5)
        paint.dispose()
        assert.deepEqual(context.canvas, { width: 20, height: 10 })
        assert.throws(() => fx.set(paint, { blur: 2 }), /已释放/)
        assert.throws(() => fx.set(node, { blur: 2 }), /文字/)
        assert.throws(() => fx.to(fx.effect(0, () => {}), { blur: 1 }), /文字/)
        assert.equal(rig().masks.length, 0)
        assert.equal(rig({ fontWeight: 500 }).masks.length, 2)
        fx.dispose()
    })

    test(platform + ' 命中两端字形时跳过离屏画布，换到新数字时按需取得并复用', t => {
        const name = platform === 'WEB' ? 'document' : 'wx'
        const original = globalThis[name]
        t.after(() => {
            if (original === undefined) delete globalThis[name]
            else globalThis[name] = original
        })
        const surfaces = []
        const create = () => {
            const surface = canvas()
            surfaces.push(surface)
            return Object.assign(surface.context.canvas, { width: config.width, height: config.height,
                getContext: () => surface.context })
        }
        globalThis[name] = platform === 'WEB' ? { createElement: create } : { createOffscreenCanvas: create }
        const opts = { from: '234', to: '567', fontWeight: 600 }
        const first = rig(opts)
        assert.deepEqual(surfaces.map(s => s.masks.length), [2])
        first.fx.dispose()
        const next = rig(opts)
        assert.deepEqual(surfaces.map(s => s.masks.length), [2])
        assert.ok(next.paint.retarget('890'))
        assert.ok(next.paint.retarget('012'))
        assert.ok(next.paint.retarget('234'))
        assert.deepEqual(surfaces.map(s => s.masks.length), [2, 2])
        assert.equal(next.masks.length, 0)
        next.fx.dispose()
    })

    test(platform + ' 自定义形态逐段融合，单帧只合成一次，虚化与渐变在中断时保持当前画面', () => {
        const { fx, paint, mask, writes, advance } = rig({
            via: [{ at: .25, shape: 'dots' }, { at: .7, shape: 'capsule' }],
            fill: { colors: ['#00f', '#f00'], to: { colors: ['#0ff', '#ff0'] } }
        })
        const job = fx.timeline()
            .to(paint, { blur: 3, duration: 100, ease: 'linear' }, 0)
            .to(paint, { value: 1, duration: 400, ease: 'linear' }, 0)
            .to(paint, { blur: 0, duration: 100, ease: 'linear' }, 300).play()
        const before = writes.length
        advance(100)
        assert.deepEqual([paint.value, paint.blur, writes.length - before], [.25, 3, 1])
        const soft = mask()
        job.pause()
        fx.set(paint, { blur: 0 })
        assert.equal(job.state, 'cancelled')
        assert.equal(mask()[24 * 96 + 38], 0)
        assert.ok(soft[24 * 96 + 38] > 0)
        fx.set(paint, { value: .7 })
        assert.equal(mask()[24 * 96 + 38], 255)
        const mid = writes.at(-1)
        assert.ok(mid[4 * (24 * 96 + 25)] < mid[4 * (24 * 96 + 70)])
        const retiring = fx.to(paint, { value: 1, blur: 2, duration: 100, ease: 'linear' })
        advance(40)
        const held = writes.at(-1)
        assert.equal(paint.retarget('789'), true)
        assert.equal(retiring.state, 'cancelled')
        assert.deepEqual([paint.value, paint.blur], [0, .8])
        assert.deepEqual(writes.at(-1), held)
        fx.to(paint, { value: 1, blur: 0 }).finish()
        assert.equal(paint.value, 1)
        assert.equal(paint.retarget('42'), false)
        assert.equal(paint.active, false)
        fx.dispose()
    })

    test(platform + ' 单独虚化和交叉淡化共用文字层，场景的两条轨道接受独立表达式', () => {
        const { fx, paint, mask, frames, writes, advance } = rig({ effect: 'crossfade' })
        const first = mask()
        fx.set(paint, { value: 1 })
        const last = mask(), progress = fx.value(0)
        const scene = fx.scene(s => {
            s.bind(paint, { value: progress })
            s.bind(paint, { blur: progress.map([0, .5, 1], [0, 0, 4]) })
        })
        const count = writes.length
        progress.set(.5)
        assert.equal(writes.length, count + 1)
        assert.deepEqual(mask(), first.map((v, i) => (v + last[i]) / 2))
        progress.to(1, { duration: 100, ease: 'linear' })
        advance(50)
        assert.deepEqual([paint.value, paint.blur], [.75, 2])
        const blur = fx.to(paint, { blur: 0 })
        assert.equal(scene.active, false)
        assert.equal(blur.state, 'running')
        paint.dispose()
        assert.equal(blur.state, 'cancelled')
        fx.dispose()
        assert.equal(frames.size, 0)
        const lone = rig({ from: '111', to: '111' })
        const original = lone.mask()
        lone.fx.set(lone.paint, { blur: 3 })
        assert.notDeepEqual(lone.mask(), original)
        lone.fx.set(lone.paint, { blur: 0 })
        assert.deepEqual(lone.mask(), original)
        lone.fx.dispose()
    })

    test(platform + ' 不可用画布、运行中丢失、重复挂载与整组回收', () => {
        const { fx, node, paint, advance, frames } = rig()
        const errors = []
        const job = fx.to(paint, { value: 1, duration: 500, onError: e => errors.push(e) })
        assert.throws(() => fx.morphText(node, { ...config, via: 'invalid' }))
        assert.equal(job.state, 'running')
        const ctx = canvas().context
        const fallback = fx.morphText(node, { ...config, to: '1000', context: ctx })
        assert.equal(job.state, 'cancelled')
        assert.equal(paint.active, false)
        assert.equal(fallback.active, false)
        const next = fx.morphText(node, { ...config, context: ctx })
        const failed = fx.keyframes(next, [{ blur: 0 }, { blur: 2 }, { blur: 0 }], { onError: e => errors.push(e) })
        ctx.canvas.width = 0
        advance(80)
        assert.equal(failed.state, 'failed')
        assert.equal(errors.length, 1)
        assert.equal(frames.size, 0)
        next.dispose()
        assert.equal(ctx.canvas.width, 0)
        assert.equal(fx.morphText(node, config).active, false)
        assert.equal(fx.morphText(node, { ...config, context: { canvas: {} } }).active, false)
        fx.dispose()
    })
}

test('iOS 只下发字形、原始轨道与控制命令，跳转、反播与改目标隔离迟到通知', () => {
    const { clock, frames, advance } = frameClock()
    const area = host()
    const plans = [], writes = [], submitted = [], stopped = [], detached = [], changed = []
    const backend = createBridge({
        attachMotionMorph(id, node, data) { plans.push({ id, node, plan: JSON.parse(data) }); return true },
        setMotionMorph(id, value, blur) { writes.push([id, value, blur]); return true },
        retargetMotionMorph(id, text) { changed.push([id, text]); return true },
        detachMotionMorph(id) { detached.push(id) },
        prepareMotionNode(_id, el) { assert.equal(el, area); return true },
        playMotion(id, data, done) { submitted.push({ ...JSON.parse(data), id, done }); return true },
        stopMotion(id) { stopped.push(id) }
    })
    const fx = createMotionEngine({}, backend, clock)
    const context = { toJSON() { throw Error('不可传给原生') } }
    const paint = fx.morphText(area, { ...config, context, via: 'capsule' })
    assert.equal(paint.path, 'ios', paint.reason)
    const [{ id, node, plan }] = plans
    assert.equal(node, area)
    assert.ok(!('context' in plan))
    assert.equal(plan.via.length, 1)
    const job = fx.timeline().to(paint, { value: 1, ease: 'linear', duration: 400 }, 0)
        .to(paint, { blur: 4, duration: 160 }, 0).to(paint, { blur: 0, duration: 160 }, 240)
        .to(area, { x: 30, duration: 400 }, 0).play()
    assert.equal(job.path, 'ios', job.reason)
    const track = submitted[0].layers[0].morph
    assert.equal(track.id, id)
    assert.equal(track.value.spans.length, 1)
    assert.equal(track.blur.spans.length, 2)
    assert.equal(submitted[0].layers.length, 2)
    const count = writes.length
    advance(200)
    assert.equal(frames.size, 0)
    assert.equal(writes.length, count)
    job.pause()
    assert.deepEqual(writes.at(-1), [id, .5, 4])
    job.seek(240)
    job.reverse()
    job.resume()
    assert.equal(submitted[1].layers[0].morph.reverse, true)
    assert.equal(submitted[1].offset, 160)
    advance(40)
    assert.equal(paint.retarget('789'), true)
    assert.equal(job.state, 'cancelled')
    assert.deepEqual(stopped, submitted.map(s => s.id))
    assert.deepEqual(changed, [[id, '789']])
    assert.deepEqual([paint.value, paint.blur], [0, 4])
    fx.set(paint, { value: .3 })
    assert.deepEqual(writes.at(-1), [id, .3, -1])
    fx.set(paint, { blur: 2 })
    assert.deepEqual(writes.at(-1), [id, -1, 2])
    const total = writes.length
    fx.dispose()
    for (const flight of submitted) flight.done('')
    assert.equal(writes.length, total)
    assert.deepEqual(detached, [id])
    assert.equal(paint.active, false)
})

test('iOS 缺少原生实现、旧基座和未就绪宿主可识别静态回退，原生时钟拒绝后沿用绘制层', () => {
    const node = host()
    for (const backend of [undefined, createBridge({}), createBridge({
        attachMotionMorph() { throw new Error('undefined class') },
        setMotionMorph() {}, retargetMotionMorph() {}, detachMotionMorph() {}
    })]) {
        const fx = createMotionEngine({}, backend)
        const paint = fx.morphText(node, config)
        assert.equal(paint.active, false)
        assert.equal(paint.path, 'instant')
        assert.match(paint.reason, /基座|绘制层|undefined class/)
        assert.throws(() => fx.to(paint, { value: 1 }), /未挂载/)
        assert.equal(paint.retarget('789'), false)
        fx.dispose()
    }
    const { clock, advance } = frameClock()
    const output = []
    const fx = createMotionEngine({}, createBridge({
        attachMotionMorph() { return true }, retargetMotionMorph() { return true }, detachMotionMorph() {},
        setMotionMorph(_id, value, blur) { output.push([value, blur]); return true },
        prepareMotionNode() { return false }
    }), clock)
    const paint = fx.morphText(node, config)
    const job = fx.to(paint, { value: 1, blur: 4, duration: 100, ease: 'linear' })
    assert.equal(job.path, 'script')
    advance(50)
    assert.deepEqual(output.at(-1), [.5, 2])
    advance(50)
    assert.deepEqual(output.at(-1), [1, 4])
    fx.dispose()
})
