import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, reactive, ref, watch } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource } from './runtime.mjs'

const { transitionDurations, transitionStrategies } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createCropContext } = await import(mioSource('components/mio-image-cropper/crop-context.ts'))
const { cover, midpoint } = await import(mioSource('components/mio-image-cropper/core/geometry.ts'))
const { createCropMotion, BACKDROP_FADE_MS } = await import(mioSource('components/mio-image-cropper/core/crop-motion.ts'))
const { 'slide-bottom': slide, fade } = transitionDurations
const square = { id: 'square', aspect: 1 }

function mockAppCanvas(t, drawing, onDecode) {
    const original = globalThis.uni
    t.after(() => { globalThis.uni = original })
    const context = {
        getContext: () => drawing,
        createImage: () => ({ set src(value) { onDecode?.(value); this.onload() } }),
        toDataURL: () => 'data:image/jpeg;base64,AA=='
    }
    globalThis.uni = {
        env: { CACHE_PATH: '/cache' },
        getWindowInfo: () => ({ pixelRatio: 3 }),
        createCanvasContextAsync: options => options.success(context),
        getFileSystemManager: () => ({
            open: options => options.fail(), readFile: options => options.fail(), writeFile: options => options.success()
        })
    }
}

test('鸿蒙用本地路径绘制缓存照片，按段读取跨边界的 EXIF，保留镜像旋转和用户操作', async t => {
    const { exportImage } = await import(mioSource('components/mio-image-cropper/core/export-image.ts', new Set(['APP', 'APP-HARMONY'])))
    const decoded = [], matrices = []
    mockAppCanvas(t, {
        canvas: {}, fillRect() {}, drawImage() {},
        setTransform(...matrix) { matrices.push(matrix.map(n => n === 0 ? 0 : n)) }
    }, src => decoded.push(src))
    const file = uni.getFileSystemManager()
    uni.getFileSystemManager = () => file
    uni.getImageInfo = t.mock.fn(opts => opts.success({ path: '/cache/photo.jpg', orientation: 'up' }))
    // APP2 填充到读取边界前 10 字节。EXIF #5 跨越边界，后续图片数据无需读取。
    const bytes = Buffer.alloc(200000)
    bytes.write('ffd8ffe2fff3', 'hex')
    const marker = 4 + 0xfff3
    bytes.write('ffe100224578696600004d4d002a00000008000101120003000000010005000000000000ffda', marker, 'hex')
    const reads = []
    file.open = opt => opt.success({ fd: 'photo' })
    file.read = opt => {
        reads.push([opt.fd, opt.position, opt.length])
        const part = bytes.subarray(opt.position, opt.position + opt.length)
        new Uint8Array(opt.arrayBuffer).set(part)
        opt.success({ arrayBuffer: opt.arrayBuffer, bytesRead: part.length })
    }
    file.readFile = t.mock.fn(opt => opt.fail())
    file.close = t.mock.fn()
    const edit = {
        frame: { x: 0, y: 0, width: 200, height: 150 },
        center: { x: 100, y: 75 }, scale: 1, turns: 0, flipped: false
    }
    const run = () => exportImage({}, 'unifile://cache/photo.jpg', { width: 300, height: 400 }, edit, 400, .9)
    await run()
    assert.deepEqual(decoded, ['/cache/photo.jpg'])
    assert.deepEqual(reads, [['photo', 0, 65537], ['photo', marker, 65537]])
    assert.equal(file.readFile.mock.callCount(), 0)
    assert.equal(file.close.mock.calls[0].arguments[0].fd, 'photo')
    assert.deepEqual(matrices.at(-1), [0, 2, 2, 0, 200, 150])
    Object.assign(edit, { turns: 1, flipped: true })
    await run()
    assert.deepEqual(matrices.at(-1), [2, 0, 0, 2, 200, 150])
    // 读失败时沿用无方向标记的绘制方式，也必须归还文件句柄。
    file.read = opt => opt.fail()
    await run()
    assert.deepEqual(matrices.at(-1), [0, 2, 2, 0, 200, 150])
    assert.equal(file.close.mock.callCount(), 3)
})

test('鸿蒙无法解析缓存路径或解析期间已换源，均不启动解码和画布分配', async t => {
    const { exportImage } = await import(mioSource('components/mio-image-cropper/core/export-image.ts', new Set(['APP', 'APP-HARMONY'])))
    const resizeCanvas = t.mock.fn(), decoded = t.mock.fn()
    mockAppCanvas(t, {}, decoded)
    const run = (assertActive = () => {}) => exportImage({}, 'unifile://cache/photo.jpg', { width: 400, height: 300 },
        { frame: { width: 200, height: 150 }, scale: 1 }, 400, .9, { resizeCanvas, assertActive })
    uni.getImageInfo = opt => opt.success({ path: opt.src })
    await assert.rejects(run(), /路径/)
    uni.getImageInfo = opt => opt.success({ path: '/cache/photo.jpg' })
    await assert.rejects(run(() => { throw new Error('已换源') }), /已换源/)
    assert.equal(resizeCanvas.mock.callCount(), 0)
    assert.equal(decoded.mock.callCount(), 0)
})

test('iOS 和鸿蒙分段读取小端 EXIF 并尊重实际长度，其他端不重复应用解码器的方向', async t => {
    const previous = globalThis.uni
    t.after(() => { globalThis.uni = previous })
    const photo = Uint8Array.from(Buffer.from('ffd8ffe1002245786966000049492a0008000000010012010300010000000600000000000000ffda', 'hex'))
    let length = photo.byteLength
    const file = {
        open: opt => opt.success({ fd: 'jpeg' }), close() {},
        read: opt => opt.success({ arrayBuffer: photo.buffer, bytesRead: length }),
        readFile: t.mock.fn(opt => opt.fail())
    }
    globalThis.uni = { getFileSystemManager: t.mock.fn(() => file) }
    const upright = { turns: 0, mirrored: false }
    for (const platform of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'WEB', 'MP-WEIXIN']) {
        const app = platform.startsWith('APP-')
        const raw = platform === 'APP-IOS' || platform === 'APP-HARMONY'
        const targets = new Set(app ? ['APP', platform] : [platform])
        const { readExifTransform } = await import(mioSource('components/mio-image-cropper/core/platform/image-source.ts', targets))
        const calls = uni.getFileSystemManager.mock.callCount()
        length = photo.byteLength
        assert.deepEqual(await readExifTransform('A.jpg'), raw ? { turns: 1, mirrored: false } : upright, platform)
        length = 16
        assert.deepEqual(await readExifTransform('B.jpg'), upright, platform)
        assert.equal(uni.getFileSystemManager.mock.callCount(), calls + (raw ? 2 : 0))
        assert.equal(file.readFile.mock.callCount(), 0)
    }
})

for (const platform of ['APP-HARMONY', 'APP-ANDROID', 'APP-IOS']) {
    test(platform + ' 裁剪旋转后水平翻转，导出矩阵保留偏移且不回写像素', async t => {
        const { exportImage } = await import(mioSource('components/mio-image-cropper/core/export-image.ts', new Set(['APP', platform])))
        const transforms = []
        mockAppCanvas(t, {
            canvas: { width: 400, height: 300 },
            setTransform(...matrix) { transforms.push(matrix.map(n => n === 0 ? 0 : n)) },
            fillRect() {},
            drawImage(image, ...bounds) { assert.deepEqual(bounds, [-72, -72, 144, 144]) }
        })
        uni.getImageInfo = opt => opt.success({ width: 400, height: 300 })
        const result = await exportImage({}, '/static/logo.png', { width: 72, height: 72 }, {
            frame: { x: 10, y: 20, width: 100, height: 75 },
            center: { x: 60, y: 55 }, turns: 1, flipped: true, scale: 2
        }, 400, .9)
        assert.deepEqual(transforms, [[1, 0, 0, 1, 0, 0], [0, 4, 4, 0, 200, 140]])
        assert.deepEqual([result.width, result.height], [400, 300])
    })

    test(platform + ' 裁剪分配前限制画布面积和单边，原图像素和指定长边走同一检查', async t => {
        const { exportImage } = await import(mioSource('components/mio-image-cropper/core/export-image.ts', new Set(['APP', platform])))
        const resizeCanvas = t.mock.fn(async () => { throw new Error('拦截画布分配') })
        const request = (outputSize, height = 240, scale = 1) => exportImage({}, 'A.jpg', { width: 12000, height: 12000 }, {
            frame: { x: 0, y: 0, width: 240, height }, center: { x: 120, y: height / 2 }, scale, turns: 0, flipped: false
        }, outputSize, .9, { resizeCanvas, assertActive() {} })
        for (const args of [[65536], [4097], [8193, 1], [0, 240, .02], [Number.MAX_VALUE], [0, 240, 0], [512, 0]]) {
            await assert.rejects(request(...args), /尺寸/)
        }
        assert.equal(resizeCanvas.mock.callCount(), 0)
        for (const args of [[4096], [8192, 60], [0, 240, .08]]) {
            await assert.rejects(request(...args), /拦截画布分配/)
        }
        assert.deepEqual(resizeCanvas.mock.calls.map(c => c.arguments[0]), [
            { width: 4096, height: 4096 }, null, { width: 8192, height: 2048 }, null, { width: 3000, height: 3000 }, null
        ])
    })
}

for (const [platform, dpr] of [['APP-HARMONY', 3], ['APP-ANDROID', 2.5]]) {
    test(platform + ' 裁剪超限保留取景，重试按目标像素排版、铺底和导出，忽略取整的只读画布尺寸', async t => {
        const { createCropSession } = await import(mioSource('components/mio-image-cropper/core/crop-session.ts', new Set(['APP', platform])))
        t.mock.timers.enable({ apis: ['setTimeout'] })
        const fillRect = t.mock.fn(), setTransform = t.mock.fn()
        mockAppCanvas(t, { canvas: { width: dpr === 3 ? 510 : 512.5, height: 384 }, setTransform, fillRect, drawImage() {} })
        uni.getWindowInfo = () => ({ pixelRatio: dpr })
        const props = { src: 'A.jpg', outputSize: 65536 }
        const ctx = {
            image: ref({ width: 1200, height: 900 }),
            edit: ref({ frame: { x: 0, y: 0, width: 256, height: 192 }, center: { x: 128, y: 96 }, scale: 1, turns: 0, flipped: false }),
            finishGesture: t.mock.fn(), cancelGesture() {}
        }
        const errors = [], results = []
        const session = createCropSession(props, {}, ctx, { finish() {} }, r => results.push(r), e => errors.push(e))
        const editing = ctx.edit.value
        const rejected = session.confirm()
        await flush()
        assert.equal(session.exportCanvasStyle.value, '')
        await rejected
        assert.match(errors[0], /尺寸过大/)
        assert.equal(ctx.finishGesture.mock.callCount(), 1)
        assert.equal(ctx.edit.value, editing)
        assert.equal(session.visible.value, true)
        assert.equal(session.locked.value, false)
        assert.equal(fillRect.mock.callCount(), 0)
        props.outputSize = 512
        const retry = session.confirm()
        await flush()
        assert.equal(session.exportCanvasStyle.value, 'width:' + 512 / dpr + 'px;height:' + 384 / dpr + 'px;')
        t.mock.timers.tick(16)
        await retry
        assert.deepEqual(fillRect.mock.calls[0].arguments, [0, 0, 512, 384])
        assert.deepEqual(setTransform.mock.calls[1].arguments, [2, 0, -0, 2, 256, 192])
        assert.equal(session.exportCanvasStyle.value, '')
        assert.deepEqual(results, [])
        session.onTransitionLeave()
        assert.deepEqual(results.map(r => [r.width, r.height]), [[512, 384]])
        assert.equal(errors.length, 1)
    })
}

function editor(t) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { clock, frames, advance } = frameClock()
    const fx = createMotionEngine({ driver: 'script' }, undefined, clock)
    const ctx = createCropContext()
    ctx.stage.value = { x: 0, y: 0, width: 400, height: 600 }
    ctx.image.value = { width: 1200, height: 800 }
    ctx.initialize(square)
    const motion = createCropMotion(ctx.edit, fx)
    t.after(() => fx.dispose())
    return { ctx, motion, advance, frames }
}

function near(actual, expected, tolerance = 1e-7) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} 应接近 ${expected}`)
}

test('裁剪间隔 100ms 连点只等第一轮背景淡出，四次旋转保留一整圈', t => {
    const { ctx, motion, advance, frames } = editor(t)
    const turn = () => motion.run('rotate', () => ctx.rotate(square))
    turn()
    const anchor = motion.selectionMotion.value.from
    t.mock.timers.tick(100)
    turn()
    assert.equal(ctx.edit.value.turns, 2)
    assert.equal(motion.preview.value.angle, 0)
    assert.equal(motion.selectionMotion.value.from, anchor)
    t.mock.timers.tick(BACKDROP_FADE_MS - 100)
    assert.equal(frames.size, 1)
    advance(50)
    assert.ok(motion.preview.value.angle > 0)
    turn()
    advance(100)
    turn()
    assert.equal(ctx.edit.value.turns, 0)
    let last = motion.preview.value.angle
    for (let elapsed = 0; elapsed < 500 && frames.size; elapsed++) {
        advance(1)
        const angle = motion.selectionMotion.value?.angle ?? 360
        assert.ok(angle >= last && angle - last <= 1.2 + 1e-7, `角度从 ${last} 到 ${angle}`)
        last = angle
    }
    assert.equal(last, 360)
    assert.equal(motion.preview.value.angle, 0)
    assert.equal(frames.size, 0)
})

test('裁剪转至 45° 再点，照片和选区从当前角速度接续', t => {
    const { ctx, motion, advance, frames } = editor(t)
    const turn = () => motion.run('rotate', () => ctx.rotate(square))
    turn()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(149)
    const before = motion.preview.value.angle
    advance(1)
    const halfway = motion.preview.value.angle
    near(halfway, 45)
    turn()
    near(motion.preview.value.angle, halfway)
    near(motion.selectionMotion.value.angle, halfway)
    assert.equal(ctx.edit.value.turns, 2)
    assert.equal(frames.size, 1)
    advance(1)
    near(motion.preview.value.angle - halfway, halfway - before, .006)
    advance(300)
    assert.equal(motion.preview.value.angle, 180)
    assert.equal(frames.size, 0)
})

test('半程再次翻转先制动再折返，过零也能交接，整段包含制动时间', t => {
    const { ctx, motion, advance, frames } = editor(t)
    motion.run('mirror', ctx.flip)
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(129)
    const before = motion.preview.value.mirror
    advance(1)
    motion.run('mirror', ctx.flip)
    assert.equal(ctx.edit.value.flipped, false)
    assert.equal(motion.preview.value.mirror, 0)
    assert.equal(motion.selectionMotion.value.scaleX, 0)
    let lowest = 0, braking = 0
    for (let elapsed = 1; elapsed < transitionStrategies.mirror.duration; elapsed++) {
        advance(1)
        const value = motion.preview.value.mirror
        if (elapsed === 1) near(value, -before, .0003)
        if (value < lowest) { lowest = value; braking = elapsed }
        assert.ok(value >= -.4 && value <= 1)
    }
    assert.ok(braking >= 40 && braking <= 80)
    assert.ok(lowest < 0)
    advance(1)
    assert.equal(motion.preview.value.mirror, 1)
    assert.equal(motion.selectionMotion.value, null)
    assert.equal(frames.size, 0)
})

test('旋转途中加入翻转，原旋转继续收尾，复原在最淡时才释放当前选区', t => {
    const { ctx, motion, advance, frames } = editor(t)
    const initial = motion.preview.value
    motion.run('rotate', () => ctx.rotate(square))
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(150)
    const anchor = motion.selectionMotion.value.from
    motion.run('mirror', ctx.flip)
    near(motion.preview.value.angle, 45)
    advance(90)
    const pose = motion.preview.value
    const selection = motion.selectionMotion.value
    near(pose.angle, transitionStrategies.rotate.ease(.8) * 90)
    assert.ok(pose.mirror > 0 && pose.mirror < 1)
    assert.equal(selection.from, anchor)
    near(selection.angle, pose.angle)
    near(selection.scaleX, pose.mirror)
    motion.run('reset', ctx.reset)
    assert.deepEqual(motion.preview.value, pose)
    assert.deepEqual(motion.selectionMotion.value, selection)
    const half = transitionStrategies.reset.duration / 2
    advance(half - 1)
    assert.equal(motion.selectionMotion.value.from, anchor)
    advance(1)
    assert.equal(motion.preview.value.opacity, .12)
    assert.equal(motion.selectionMotion.value, null)
    advance(half)
    assert.deepEqual(motion.preview.value, initial)
    assert.equal(frames.size, 0)
})

test('偏心构图在复原淡出中再操作时，保留当前裁切位置和透明度', t => {
    const { ctx, motion, advance, frames } = editor(t)
    ctx.edit.value = { ...ctx.edit.value, center: { x: 145, y: 300 } }
    motion.run('rotate', () => ctx.rotate(square))
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(150)
    motion.run('reset', ctx.reset)
    advance(60)
    const faded = motion.preview.value
    const selection = motion.selectionMotion.value
    motion.run('mirror', ctx.flip)
    assert.deepEqual(motion.selectionMotion.value, selection)
    near(motion.preview.value.opacity, faded.opacity)
    near(motion.preview.value.angle, faded.angle)
    advance(400)
    assert.equal(motion.preview.value.angle, 0)
    assert.equal(motion.preview.value.mirror, -1)
    assert.equal(motion.preview.value.opacity, 1)
    assert.equal(frames.size, 0)
})

// 独立从画面上的点验证变换顺序。选区内的照片相对原框旋转，最后沿屏幕横轴镜像。
function projected(edit, x, y) {
    const a = edit.turns * Math.PI / 2
    return {
        x: edit.center.x + edit.scale * (edit.flipped ? -1 : 1) * (x * Math.cos(a) - y * Math.sin(a)),
        y: edit.center.y + edit.scale * (x * Math.sin(a) + y * Math.cos(a))
    }
}

function checkHandoff(selection, target) {
    const { from, center, angle, scaleX, scaleY } = selection
    const a = angle * Math.PI / 180
    const pivot = midpoint(from.frame)
    for (const [x, y] of [[0, 0], [120, 0], [0, 120]]) {
        const point = projected(from, x, y)
        const dx = point.x - pivot.x, dy = point.y - pivot.y
        const expected = projected(target, x, y)
        near(center.x + scaleX * (dx * Math.cos(a) - dy * Math.sin(a)), expected.x, .1)
        near(center.y + scaleY * (dx * Math.sin(a) + dy * Math.cos(a)), expected.y, .1)
    }
    // 窗口四角在放开选区的前一帧已经有照片覆盖。
    const { x, y, width, height } = target.frame
    for (const px of [x, x + width]) for (const py of [y, y + height]) {
        const dx = (px - center.x) / scaleX, dy = (py - center.y) / scaleY
        assert.ok(Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= selection.width / 2 + .1)
        assert.ok(Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) <= selection.height / 2 + .1)
    }
}

test('偏心贴边的横竖框、已镜像照片连续交替，选区末帧与逐次编辑的取景和方向一致', t => {
    const { ctx, motion, advance, frames } = editor(t)
    const sequential = createCropContext()
    sequential.image.value = ctx.image.value
    sequential.stage.value = ctx.stage.value
    const ratios = [square, { id: 'original', aspect: 0 }, { id: 'wide', aspect: 16 / 9 }, { id: 'tall', aspect: 3 / 4 }]
    for (const option of ratios) for (const flipped of [true, false]) {
        for (const actions of ['RM', 'MR', 'RMR', 'MRM', 'RRMRM', 'MRRMR']) {
            ctx.initialize(option)
            if (flipped) ctx.flip()
            ctx.edit.value = cover({ ...ctx.edit.value, center: { x: 1, y: 580 }, scale: ctx.edit.value.scale * 1.6 }, ctx.image.value)
            sequential.edit.value = ctx.edit.value
            for (let i = 0; i < actions.length; i++) {
                const operation = state => actions[i] === 'R' ? state.rotate(option) : state.flip()
                const before = motion.preview.value
                const selection = motion.selectionMotion.value
                operation(sequential)
                motion.run(actions[i] === 'R' ? 'rotate' : 'mirror', () => operation(ctx))
                assert.deepEqual(ctx.edit.value, sequential.edit.value)
                const current = motion.preview.value
                for (const key of ['angle', 'mirror', 'scale']) near(current[key], before[key])
                for (const key of ['x', 'y']) near(current.center[key], before.center[key])
                for (const key of ['x', 'y', 'width', 'height']) near(current.frame[key], before.frame[key])
                if (selection) {
                    const next = motion.selectionMotion.value
                    assert.equal(next.from, selection.from)
                    for (const key of ['scaleX', 'scaleY', 'angle', 'width', 'height']) near(next[key], selection[key])
                    for (const key of ['x', 'y']) near(next.center[key], selection.center[key])
                }
                if (i === 0) t.mock.timers.tick(BACKDROP_FADE_MS)
                if (i + 1 < actions.length) advance(87)
            }
            let last
            for (let i = 0; i < 800 && frames.size; i++) {
                last = motion.selectionMotion.value
                advance(1)
            }
            assert.equal(frames.size, 0)
            checkHandoff(last, sequential.edit.value)
            assert.deepEqual(motion.preview.value, {
                ...sequential.edit.value, angle: sequential.edit.value.turns * 90,
                mirror: sequential.edit.value.flipped ? -1 : 1, opacity: 1
            })
        }
    }
})

test('密集点按合并积压的完整圈，最后一次输入仍生效且只有一份播放', t => {
    const { ctx, motion, advance, frames } = editor(t)
    for (let i = 0; i < 101; i++) motion.run('rotate', () => ctx.rotate(square))
    t.mock.timers.tick(BACKDROP_FADE_MS)
    assert.equal(frames.size, 1)
    advance(750)
    assert.equal(motion.preview.value.angle, 90)
    assert.equal(frames.size, 0)
})

test('五端预览在旋转中切换比例再翻转，裁剪框同步、背景持续隐藏，结束时释放外层变换', async t => {
    const { ctx, motion, advance, frames } = editor(t)
    const previews = []
    for (const target of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']) {
        const flags = new Set([target])
        if (target.startsWith('APP-')) flags.add('APP')
        const { createCropPreview } = await import(mioSource('components/mio-image-cropper/core/crop-preview.ts', flags))
        previews.push(createCropPreview(ctx, motion, ref({ pixelRatio: 2 }), () => '#000'))
    }
    motion.run('rotate', () => ctx.rotate(square))
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(120)
    const before = previews.map(p => [p.rotationStyle.value, p.selectionStyle.value, p.windowPhotoStyle.value])
    motion.run('move', () => ctx.select({ id: 'wide', aspect: 2 }))
    assert.deepEqual(previews.map(p => [p.rotationStyle.value, p.selectionStyle.value, p.windowPhotoStyle.value]), before)
    advance(30)
    motion.run('mirror', ctx.flip)
    advance(100)
    const { angle, scaleX, scaleY } = motion.selectionMotion.value
    for (const p of previews) {
        assert.equal(p.frameStyle.value, previews[0].frameStyle.value)
        assert.match(p.photoStyle.value, /opacity:0;/)
        assert.ok(p.selectionStyle.value.endsWith('transform:scale(' + scaleX + ',' + scaleY + ');'))
        assert.equal(p.rotationStyle.value, 'transform:rotate(' + angle + 'deg);')
        if (p.windowAngle) assert.equal(p.windowAngle.value, 0)
        else assert.match(p.windowPhotoStyle.value, /rotate\(0deg\)/)
    }
    advance(300)
    for (const p of previews) {
        assert.match(p.photoStyle.value, /opacity:1;/)
        assert.match(p.frameStyle.value, /width:320px;height:160px;/)
        assert.doesNotMatch(p.selectionStyle.value, /transform/)
        assert.doesNotMatch(p.rotationStyle.value, /transform/)
        assert.match(p.windowPhotoStyle.value, /scaleX\(-1\)/)
        if (p.windowAngle) assert.equal(p.windowAngle.value, 90)
        else assert.match(p.windowPhotoStyle.value, /rotate\(90deg\)/)
    }
    assert.equal(frames.size, 0)
})

test('裁剪镜像与选区同步收窄，镜像后旋转仍按屏幕顺时针，打断立即落到目标', t => {
    const { ctx, motion, advance, frames } = editor(t)
    motion.run('mirror', ctx.flip)
    assert.equal(ctx.edit.value.flipped, true)
    t.mock.timers.tick(BACKDROP_FADE_MS - 1)
    assert.equal(frames.size, 0)
    t.mock.timers.tick(1)
    advance(transitionStrategies.mirror.duration / 2)
    assert.equal(motion.preview.value.mirror, 0)
    assert.equal(motion.selectionMotion.value.scaleX, 0)
    advance(transitionStrategies.mirror.duration / 2)
    assert.equal(motion.preview.value.mirror, -1)
    assert.equal(motion.selectionMotion.value, null)
    motion.run('rotate', () => ctx.rotate(square))
    t.mock.timers.tick(BACKDROP_FADE_MS)
    advance(transitionStrategies.rotate.duration / 2)
    assert.ok(Math.abs(motion.selectionMotion.value.angle - 45) < 1e-8)
    assert.ok(Math.abs(motion.preview.value.angle + 45) < 1e-8)
    motion.finish()
    assert.equal(motion.preview.value.angle, 270)
    assert.equal(motion.selectionMotion.value, null)
    assert.equal(frames.size, 0)
})

test('裁剪连续切比例从当前画面接续，复原时只在最淡一帧切回初始构图', t => {
    const { ctx, motion, advance, frames } = editor(t)
    const initial = motion.preview.value
    motion.run('move', () => ctx.select({ id: 'wide', aspect: 2 }))
    advance(80)
    const visible = motion.preview.value
    assert.ok(visible.frame.height < initial.frame.height && visible.frame.height > ctx.edit.value.frame.height)
    motion.run('move', () => ctx.select({ id: 'tall', aspect: 0.75 }))
    assert.deepEqual(motion.preview.value.frame, visible.frame)
    assert.equal(motion.preview.value.scale, visible.scale)
    assert.equal(frames.size, 1)
    advance(transitionStrategies.move.duration)
    const tall = motion.preview.value
    assert.equal(tall.ratio, 'tall')
    motion.run('reset', ctx.reset)
    const half = transitionStrategies.reset.duration / 2
    advance(half - 1)
    assert.equal(motion.preview.value.ratio, 'tall')
    advance(1)
    assert.equal(motion.preview.value.opacity, 0.12)
    assert.equal(motion.preview.value.ratio, 'square')
    advance(half)
    assert.deepEqual(motion.preview.value, initial)
    assert.equal(frames.size, 0)
})

test('松手等待期间重抓保留裁剪框，再松手平滑归中，关闭取消待播的旋转', t => {
    const { ctx, motion, frames, advance } = editor(t)
    const contact = (x, y) => [{ identifier: 1, clientX: x, clientY: y }]
    const initial = ctx.edit.value.frame
    ctx.begin(contact(initial.x, initial.y), { x: -1, y: -1 })
    ctx.move(contact(initial.x + 60, initial.y + 60), square)
    ctx.cancelGesture()
    const smaller = ctx.edit.value.frame
    assert.ok(smaller.width < initial.width)
    motion.scheduleMove(ctx.finishGesture)
    t.mock.timers.tick(199)
    motion.finish()
    t.mock.timers.tick(1)
    assert.equal(ctx.edit.value.frame, smaller)
    motion.scheduleMove(ctx.finishGesture)
    t.mock.timers.tick(200)
    assert.deepEqual(motion.preview.value.frame, smaller)
    advance(transitionStrategies.move.duration)
    assert.deepEqual(motion.preview.value.frame, initial)
    motion.run('rotate', () => ctx.rotate(square))
    t.mock.timers.tick(BACKDROP_FADE_MS - 1)
    motion.finish()
    t.mock.timers.tick(500)
    assert.equal(frames.size, 0)
    assert.equal(motion.preview.value.angle, 90)
})

test('Web 类数组触点可从单指平移接到双指缩放，交换顺序再松开一指后继续拖动', t => {
    const { ctx } = editor(t)
    const point = (identifier, clientX, clientY = 300) => ({ identifier, clientX, clientY })
    const touches = (...points) => ({ ...points, length: points.length })
    const initial = ctx.edit.value
    ctx.begin(touches(point(0, 138)))
    ctx.move(touches(point(0, 150)), square)
    assert.deepEqual(ctx.edit.value.center, { x: 212, y: 300 })
    ctx.begin(touches(point(0, 150), point(4, 250)))
    ctx.move(touches(point(4, 300), point(0, 100)), square)
    near(ctx.edit.value.scale, initial.scale * 2)
    assert.deepEqual(ctx.edit.value.center, { x: 224, y: 300 })
    ctx.begin(touches(point(4, 300)))
    ctx.move(touches(point(4, 318, 286)), square)
    assert.deepEqual(ctx.edit.value.center, { x: 242, y: 286 })
    ctx.begin(touches(point(4, 318), point(5, 319)))
    ctx.move(touches(point(4, 10), point(5, 390)), square)
    near(ctx.edit.value.scale, initial.scale * 12)
    ctx.move(touches(point(4, 200), point(5, 200)), square)
    near(ctx.edit.value.scale, initial.scale)
    assert.deepEqual(cover(ctx.edit.value, ctx.image.value), ctx.edit.value)
})

test('入场量测校准舞台原点时，已经按住的手指不会带着图片或裁剪框跳动', t => {
    const { ctx } = editor(t)
    const point = (identifier, clientX, clientY) => ({ identifier, clientX, clientY })
    const initial = ctx.edit.value
    ctx.stage.value = { ...ctx.stage.value, y: 600 }
    ctx.begin([point(1, 40, 740)], { x: -1, y: -1 })
    ctx.stage.value = { ...ctx.stage.value, y: 0 }
    ctx.move([point(1, 45, 745)], square)
    assert.deepEqual(ctx.edit.value.frame, { x: 45, y: 145, width: 315, height: 315 })
    ctx.reset()
    ctx.begin([point(1, 150, 300), point(2, 250, 300)])
    ctx.stage.value = { ...ctx.stage.value, x: 25, y: 120 }
    ctx.move([point(1, 100, 300), point(2, 300, 300)], square)
    near(ctx.edit.value.scale, initial.scale * 2)
    assert.deepEqual(ctx.edit.value.center, initial.center)
})

test('贴边继续外拖只提交一次构图，回到边界以内仍逐点响应', t => {
    const { ctx } = editor(t)
    const touch = clientX => [{ identifier: 1, clientX, clientY: 300 }]
    const changed = t.mock.fn()
    t.after(watch(ctx.edit, changed, { flush: 'sync' }))
    ctx.begin(touch(100))
    for (let x = 200; x < 400; x++) ctx.move(touch(x), square)
    assert.equal(changed.mock.callCount(), 1)
    ctx.move(touch(179.999), square)
    near(ctx.edit.value.center.x, 279.999)
    assert.equal(changed.mock.callCount(), 2)
})

// 保留真实取景、导出和退场流程，只模拟原生节点、画布与异步文件写入。
async function mountCropper(t, options = {}, canvas = {}, measure) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const draws = [], writes = [], results = [], page = {}
    const removed = [], corrections = []
    let encoded, instance
    const measureStage = t.mock.fn(measure ?? (async () => ({ left: 0, top: 70, width: 390, height: 640 })))
    const open = ref(true)
    const original = globalThis.uni
    t.after(() => { globalThis.uni = original })
    globalThis.uni = {
        ...original, env: { CACHE_PATH: '/cache' },
        getWindowInfo: () => ({ windowHeight: 844, pixelRatio: canvas.dpr ?? 2 }),
        getFileSystemManager: () => ({
            open: request => request.fail(), writeFile: request => writes.push(request),
            unlink: request => removed.push(request.filePath)
        }),
        getImageInfo: request => request.success(canvas.files?.[request.src] ?? encoded),
        compressImage: request => corrections.push(request),
        createCanvasContextAsync({ success }) {
            success({
                createImage: () => ({ set src(value) {
                    this.path = value
                    if (canvas.decode) canvas.decode(this.onload)
                    else this.onload()
                } }),
                getContext: () => ({
                    canvas, fillRect(x, y, width, height) { encoded = { width, height } },
                    setTransform(a, b, c, d) {
                        this.axes = [a, b, c, d].map(value => value === 0 ? 0 : Math.sign(value))
                    },
                    drawImage(image) { draws.push([image.path, ...this.axes]) }
                }),
                toDataURL: () => 'data:image/jpeg;base64,QQ=='
            })
        }
    }
    const props = reactive({
        src: 'A.jpg', onError: assert.fail, ...options,
        onCancel: () => results.push(null), onConfirm: value => results.push(value)
    })
    const host = await mountMotionView(t, async (transition, createMotion) => {
        transition.mounted = function () {
            this.$el.getBoundingClientRectAsync = async () => ({ height: 844 })
        }
        const cropper = await view('mio-image-cropper/mio-image-cropper', {
            createMotion, onResize() {}, useMioTheme: () => ({ isDark: false }),
            onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn }
        }, { 'mio-motion-transition': transition })
        cropper.mounted = function () {
            instance = this
            this.stageNode.getBoundingClientRectAsync = measureStage
            this.canvasNode.getBoundingClientRectAsync = async () => ({})
        }
        return { render: () => open.value ? h(cropper, props) : null }
    })
    await flush()
    const { find } = host
    const button = name => find('mio-button', find('mio-cropper-' + name))
    const load = () => find('mio-cropper-photo').onLoad({ detail: { width: 1200, height: 800 } })
    // 等待 App 画布调尺寸后的一帧，暂停在文件写入回调之前。
    async function waitForWrite() {
        await flush()
        t.mock.timers.tick(16)
        await flush()
        assert.equal(writes.length, 1)
        return writes.shift()
    }
    return {
        ...host, instance, props, page, draws, waitForWrite, results, load, measureStage, removed, corrections,
        layer: find('mio-motion-transition-fullscreen'),
        tool: index => find('mio-cropper-tools').children.filter(child => child.onTap)[index].onTap(),
        reopen: async () => { open.value = true; await flush() },
        unmount: async () => { open.value = false; await flush() },
        cancel: button('action-leading'), confirm: button('action-trailing'), reset: () => button('reset')
    }
}

function touch(clientX, clientY = 390, identifier = 1) {
    return { touches: [{ identifier, clientX, clientY }], stopPropagation() {}, preventDefault() {} }
}

function shrinkFrame(find, identifier = 1) {
    const stage = find('mio-cropper-stage')
    find('mio-cropper-handle').onTouchstart(touch(40, 235, identifier))
    stage.onTouchmove(touch(100, 295, identifier))
    stage.onTouchend({ touches: [] })
}

test('换图、触摸取消或离页后，迟到的移动和松指事件不能重新接管构图', async t => {
    const { load, find, page, props, instance } = await mountCropper(t, { motion: 'essential' })
    load()
    await flush()
    const stage = find('mio-cropper-stage')
    for (const interrupt of [
        async () => { props.src = 'B.jpg'; await flush(); load() },
        () => stage.onTouchcancel({ touches: [] }),
        () => { page.hide(); page.show() }
    ]) {
        stage.onTouchstart(touch(120))
        await interrupt()
        const before = instance.edit
        stage.onTouchmove(touch(128))
        stage.onTouchmove(touch(140))
        stage.onTouchend(touch(180, 390, 2))
        stage.onTouchmove(touch(196, 390, 2))
        stage.onTouchend({ touches: [] })
        assert.deepEqual(instance.edit, before)
        stage.onTouchstart(touch(140))
        stage.onTouchmove(touch(150))
        stage.onTouchend({ touches: [] })
        near(instance.edit.center.x, before.center.x + 10)
    }
})

test('点按和平移松手无需安排归中，缩框后重抓再松手仍会归中', async t => {
    const { load, find, instance, advance } = await mountCropper(t)
    load()
    await advance(slide.enter)
    const schedule = t.mock.method(instance.motion, 'scheduleMove')
    const frame = instance.edit.frame
    const stage = find('mio-cropper-stage')
    stage.onTouchstart(touch(180))
    stage.onTouchend({ touches: [] })
    stage.onTouchstart(touch(180))
    stage.onTouchmove(touch(195))
    stage.onTouchend({ touches: [] })
    assert.equal(schedule.mock.callCount(), 0)
    shrinkFrame(find)
    t.mock.timers.tick(100)
    stage.onTouchstart(touch(180))
    t.mock.timers.tick(250)
    assert.ok(instance.edit.frame.width < frame.width)
    stage.onTouchend({ touches: [] })
    t.mock.timers.tick(200)
    await advance(transitionStrategies.move.duration)
    assert.deepEqual(instance.edit.frame, frame)
})

test('缩框松手后立即翻转和旋转，保留所选像素并归中，不丢失待执行的缩放', async t => {
    const { load, find, instance, advance, tool, frames } = await mountCropper(t)
    load()
    await advance(slide.enter)
    const initial = instance.edit.frame
    shrinkFrame(find)
    const selected = instance.edit.frame.width / instance.edit.scale
    tool(1)
    tool(0)
    await flush()
    t.mock.timers.tick(500)
    await advance(1000)
    assert.deepEqual(instance.edit.frame, initial)
    near(instance.edit.frame.width / instance.edit.scale, selected)
    assert.equal(instance.edit.flipped, true)
    assert.equal(instance.edit.turns, 3)
    assert.equal(frames.size, 0)
})

test('裁剪舞台在滑入真正落位时校准一次，定时器不能提前或重复校准', async t => {
    const { measureStage, advance, cancel, results } = await mountCropper(t)
    const before = measureStage.mock.callCount()
    assert.ok(before > 0)
    await advance(slide.enter - 1)
    t.mock.timers.tick(1000)
    await flush()
    assert.equal(measureStage.mock.callCount(), before)
    await advance(1)
    assert.equal(measureStage.mock.callCount(), before + 1)
    cancel.onClick()
    await flush()
    await advance(slide.leave)
    t.mock.timers.tick(1000)
    await flush()
    assert.equal(measureStage.mock.callCount(), before + 1)
    assert.deepEqual(results, [null])
})

test('裁剪舞台量测失败可复用已读图片重试，迟到的旧量测不再覆盖尺寸', async t => {
    const errors = []
    let rect = null
    const { load, props, confirm, find, measureStage, instance } = await mountCropper(t, {
        motion: 'essential', onError: message => errors.push(message)
    }, {}, async () => rect)
    const photo = find('mio-cropper-photo')
    load()
    await flush()
    assert.equal(confirm.disabled, true)
    const retry = () => find('mio-button', find('mio-cropper-retry')).onClick()
    measureStage.mock.mockImplementationOnce(async () => { throw Error('测量失败') })
    retry()
    await flush()
    assert.equal(errors.at(-1), '裁剪区域不可用')
    let late
    rect = new Promise(resolve => { late = resolve })
    retry()
    await flush()
    rect = { left: 5, top: 80, width: 350, height: 500 }
    props.rootStyle = { paddingBottom: '12px' }
    await flush()
    assert.equal(find('mio-cropper-photo'), photo)
    assert.equal(find('mio-cropper-retry'), null)
    assert.equal(confirm.disabled, false)
    assert.equal(instance.edit.frame.width, 270)
    late({ ...rect, width: 420 })
    await flush()
    assert.equal(instance.edit.frame.width, 270)
})

test('旋转中更换初始比例，旧选区动作立即停止且新构图可以复原', async t => {
    const { instance, props, load, advance, tool, frames } = await mountCropper(t)
    load()
    await advance(slide.enter)
    tool(0)
    await flush()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(fade.enter)
    assert.equal(frames.size, 1)
    const [rotation] = frames
    assert.ok(instance.motion.selectionMotion.value)
    props.initialRatio = 'original'
    await flush()
    assert.equal(frames.has(rotation), false)
    assert.equal(instance.edit.ratio, 'original')
    assert.equal(instance.edit.turns, 0)
    assert.equal(instance.changed, false)
    tool(1)
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(400)
    assert.equal(instance.edit.flipped, true)
    instance.reset()
    await advance(500)
    assert.equal(instance.edit.ratio, 'original')
    assert.equal(instance.changed, false)
})

test('裁剪器翻转中接旋转再立即完成，按点击顺序导出镜像和方向，只通知一次', async t => {
    const { load, advance, frames, tool, confirm, cancel, waitForWrite, draws, results } =
        await mountCropper(t, { initialRatio: 'original', outputSize: 60 })
    load()
    await advance(slide.enter)
    tool(1)
    await flush()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(130)
    tool(0)
    await advance(30)
    confirm.onClick()
    confirm.onClick()
    cancel.onClick()
    const write = await waitForWrite()
    assert.deepEqual(draws, [['A.jpg', 0, -1, -1, 0]])
    write.success()
    await flush()
    await advance(slide.leave)
    assert.deepEqual(results, [{ tempFilePath: write.filePath, width: 40, height: 60 }])
    assert.equal(frames.size, 0)
})

test('裁剪器混合操作中换图，旧帧无效，重新连点后卸载同时清理等待和播放', async t => {
    const { load, advance, frames, tool, props, find, results, unmount } = await mountCropper(t)
    load()
    await advance(slide.enter)
    tool(0)
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(110)
    tool(1)
    await advance(25)
    const old = [...frames]
    props.src = 'B.jpg'
    await flush()
    load()
    await advance(400)
    assert.equal(frames.size, 0)
    assert.equal(find('mio-cropper-photo').src, 'B.jpg')
    tool(0)
    tool(0)
    await flush()
    for (const tick of old) tick(10000)
    t.mock.timers.tick(BACKDROP_FADE_MS - 1)
    await unmount()
    t.mock.timers.tick(500)
    await advance(500)
    assert.equal(frames.size, 0)
    assert.equal(find('mio-cropper'), null)
    assert.deepEqual(results, [])
})

test('反复挂载裁剪器，在松手等待、背景淡出和旋转中卸载均无残留任务', async t => {
    const { load, find, frames, advance, tool, unmount, reopen, results } = await mountCropper(t, { enterAnimation: false })
    const scheduled = t.mock.method(globalThis, 'setTimeout')
    const cleared = t.mock.method(globalThis, 'clearTimeout')
    for (let i = 0; i < 9; i++) {
        if (i > 0) await reopen()
        load()
        await flush()
        assert.equal(frames.size, 0)
        const phase = i % 3
        if (phase === 0) shrinkFrame(find)
        else tool(0)
        const timer = scheduled.mock.calls.at(-1)
        assert.equal(timer.arguments[1], phase === 0 ? 200 : BACKDROP_FADE_MS)
        await flush()
        if (phase === 2) {
            t.mock.timers.tick(BACKDROP_FADE_MS)
            await advance(60)
            assert.ok(frames.size > 0)
        }
        await unmount()
        if (phase !== 2) assert.ok(cleared.mock.calls.some(call => call.arguments[0] === timer.result))
        assert.equal(frames.size, 0)
        t.mock.timers.tick(500)
        await advance(500)
        assert.equal(frames.size, 0)
    }
    assert.deepEqual(results, [])
})

test('裁剪器从屏幕底部滑入，编辑后复原按钮淡入，复原后保留至淡出末帧', async t => {
    const { layer, load, find, advance, frames, confirm, reset } = await mountCropper(t)
    assert.match(layer.style.transform, /translate\(0px, 844px\)/)
    assert.equal(confirm.disabled, true)
    load()
    await advance(slide.enter)
    assert.match(layer.style.transform, /translate\(0px, 0px\)/)
    assert.equal(confirm.disabled, false)
    assert.equal(reset(), null)
    find('mio-cropper-tool').onTap()
    await flush()
    const button = reset()
    assert.equal(button.parent.style.opacity, '0')
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(fade.enter)
    assert.equal(button.parent.style.opacity, '1')
    button.onClick()
    await flush()
    await advance(fade.leave - 1)
    assert.equal(reset(), button)
    await advance(1)
    assert.equal(reset(), null)
    await advance(transitionStrategies.reset.duration)
    assert.equal(frames.size, 0)
})

test('相册跳过入场，旋转时点击「完成」按目标方向导出一次，退场结束才回传结果', async t => {
    const { layer, load, find, advance, frames, confirm, cancel, draws, waitForWrite, results } = await mountCropper(t, {
        enterAnimation: false, initialRatio: 'original', outputSize: 600
    })
    assert.equal(frames.size, 0)
    assert.ok(layer)
    load()
    await flush()
    find('mio-cropper-tool').onTap()
    await flush()
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(fade.enter)
    assert.equal(frames.size, 1)
    confirm.onClick()
    assert.equal(frames.size, 0)
    confirm.onClick()
    cancel.onClick()
    const write = await waitForWrite()
    assert.equal(confirm.loading, true)
    assert.deepEqual(draws, [['A.jpg', 0, 1, -1, 0]])
    write.success()
    await flush()
    await advance(slide.leave - 1)
    assert.deepEqual(results, [])
    assert.ok(find('mio-cropper'))
    await advance(1)
    assert.equal(find('mio-cropper'), null)
    assert.deepEqual(results, [{ tempFilePath: write.filePath, width: 400, height: 600 }])
    assert.equal(frames.size, 0)
})

test('裁剪导出期间换源，旧图写入完成释放文件与画布，新图仍可编辑', async t => {
    const { load, find, advance, confirm, waitForWrite, props, results, removed } = await mountCropper(t)
    load()
    await advance(slide.enter)
    confirm.onClick()
    const write = await waitForWrite()
    props.src = 'B.jpg'
    await flush()
    load()
    await flush()
    assert.equal(confirm.loading, true)
    write.success()
    await flush()
    await advance(slide.leave)
    assert.deepEqual(results, [])
    assert.deepEqual(removed, [write.filePath])
    assert.equal(find('mio-cropper-photo').src, 'B.jpg')
    assert.equal(confirm.loading, false)
    assert.equal(confirm.disabled, false)
})

test('画布排版时换源不解码旧图，解码时换源不再绘制，画布可继续导出新图', async t => {
    const pending = []
    const canvas = { decode: resolve => pending.push(resolve) }
    const { load, confirm, props, draws, results, waitForWrite } = await mountCropper(t, { motion: 'essential' }, canvas)
    load()
    await flush()
    confirm.onClick()
    await flush()
    props.src = 'B.jpg'
    await flush()
    load()
    t.mock.timers.tick(16)
    await flush()
    assert.equal(pending.length, 0)
    assert.equal(confirm.loading, false)
    confirm.onClick()
    await flush()
    t.mock.timers.tick(16)
    await flush()
    assert.equal(pending.length, 1)
    props.src = 'C.jpg'
    await flush()
    load()
    pending.shift()()
    await flush()
    assert.deepEqual(draws, [])
    assert.equal(confirm.loading, false)
    canvas.decode = null
    confirm.onClick()
    const write = await waitForWrite()
    write.success()
    await flush()
    assert.deepEqual(draws, [['C.jpg', 1, 0, 0, 1]])
    assert.deepEqual(results, [{ tempFilePath: write.filePath, width: 2048, height: 2048 }])
})

test('iOS 回读文件尺寸期间卸载，清理文件且不再发起二次压缩', async t => {
    const { load, confirm, waitForWrite, removed, corrections, results, unmount } = await mountCropper(t)
    let info
    globalThis.uni.getImageInfo = request => { info = request }
    load()
    await flush()
    confirm.onClick()
    const write = await waitForWrite()
    write.success()
    await flush()
    await unmount()
    info.success({ width: 2049, height: 2049 })
    await flush()
    assert.equal(corrections.length, 0)
    assert.deepEqual(removed, [write.filePath])
    assert.deepEqual(results, [])
})

test('缩框后立即确认，导出失败回到已归中的同一取景', async t => {
    const errors = []
    const { load, find, confirm, waitForWrite, instance, advance } = await mountCropper(t, {
        onError: message => errors.push(message)
    })
    load()
    await advance(slide.enter)
    const initial = instance.edit.frame
    shrinkFrame(find)
    const selected = instance.edit.frame.width / instance.edit.scale
    confirm.onClick()
    const write = await waitForWrite()
    write.fail()
    await flush()
    assert.deepEqual(errors, ['裁剪导出失败，请重试'])
    assert.deepEqual(instance.edit.frame, initial)
    near(instance.edit.frame.width / instance.edit.scale, selected)
    assert.equal(confirm.loading, false)
})

test('裁剪器退场中换源从当前位移折返，旧图不回调，新图取消只通知一次', async t => {
    const { layer, load, find, advance, frames, confirm, cancel, props, results } = await mountCropper(t)
    load()
    await advance(slide.enter)
    cancel.onClick()
    await flush()
    await advance(slide.leave / 2)
    const offset = layer.style.transform
    props.src = 'B.jpg'
    await flush()
    assert.equal(find('mio-motion-transition-fullscreen'), layer)
    assert.equal(layer.style.transform, offset)
    assert.equal(find('mio-cropper-photo').src, 'B.jpg')
    assert.equal(confirm.disabled, true)
    load()
    await advance(slide.enter)
    assert.equal(confirm.disabled, false)
    assert.match(layer.style.transform, /translate\(0px, 0px\)/)
    cancel.onClick()
    cancel.onClick()
    await flush()
    await advance(slide.leave - 1)
    assert.deepEqual(results, [])
    await advance(1)
    assert.deepEqual(results, [null])
    assert.equal(frames.size, 0)
})

test('裁剪偏好按应用、局部、实例逐级撤销，减动时保留取景和复原', async t => {
    const original = globalThis.uni
    globalThis.uni = { ...original, getWindowInfo: () => ({ windowHeight: 844 }) }
    t.after(() => { globalThis.uni = original })
    const { clock, frames, advance } = frameClock()
    const reduced = ref(false), page = {}
    const cropper = await loadComponent(mioSource('components/mio-image-cropper/mio-image-cropper.uvue'), {
        onResize() {}, onMounted() {}, useMioTheme: () => ({ isDark: false }),
        onPageHide(fn) { page.hide = fn }, onPageShow(fn) { page.show = fn },
        createMotion: () => createMotionEngine({}, undefined, clock), useReducedMotion: () => reduced
    })
    const item = configNode(cropper, { src: 'avatar.jpg', enterAnimation: false })
    const local = ref(), app = ref({ imageCropper: { motion: 'essential', platform: { 'app-ios': { frameRate: 'maximum' } } } })
    mountConfigTree(t, () => h(Provider, { config: local.value }, item.render), app)
    const state = item.state
    state.stage.value = { x: 0, y: 0, width: 400, height: 600 }
    state.imageNodes.value[0].onLoad({ detail: { width: 1200, height: 800 } })
    const prefs = () => [state.resolvedMotion.value, state.frameRate.value]
    assert.deepEqual(prefs(), ['essential', 'maximum'])
    state.rotate()
    assert.equal(state.edit.value.turns, 1)
    assert.match(state.photoStyle.value, /rotate\(90deg\)/)
    assert.doesNotMatch(state.photoStyle.value, /transition-duration:[1-9]/)
    state.flip()
    assert.equal(state.edit.value.flipped, true)
    state.reset()
    assert.equal(state.changed.value, false)
    assert.equal(frames.size, 0)
    local.value = { motion: 'full', imageCropper: { frameRate: 'system' } }
    await nextTick()
    assert.deepEqual(prefs(), ['full', 'system'])
    state.selectRatio('original')
    advance(40)
    assert.equal(frames.size, 1)
    item.props.motion = 'essential'
    item.props.frameRate = 'maximum'
    await nextTick()
    assert.deepEqual(prefs(), ['essential', 'maximum'])
    assert.equal(frames.size, 0)
    assert.equal(state.edit.value.ratio, 'original')
    delete item.props.motion
    delete item.props.frameRate
    await nextTick()
    assert.deepEqual(prefs(), ['full', 'system'])
    assert.equal(frames.size, 0)
    state.rotate()
    reduced.value = true
    await nextTick()
    assert.match(state.photoStyle.value, /rotate\(90deg\)/)
    reduced.value = false
    await nextTick()
    assert.equal(frames.size, 0)
    local.value = undefined
    await nextTick()
    assert.deepEqual(prefs(), ['essential', 'maximum'])
    app.value = undefined
    await nextTick()
    assert.deepEqual(prefs(), [undefined, undefined])
    assert.equal(item.props.enterAnimation, false)
    assert.deepEqual(item.events, [])
})

test('裁剪中途切减动或离页，归中不中断取景，恢复时没有旧的等待和帧', async t => {
    const { props, page, load, find, tool, frames, advance, reset, results, cancel } = await mountCropper(t, { motion: 'essential' })
    assert.equal(frames.size, 0)
    load()
    await flush()
    assert.equal(find('mio-tabs').motion, 'essential')
    tool(0)
    await flush()
    assert.ok(reset())
    assert.equal(frames.size, 0)
    props.motion = 'full'
    await flush()
    assert.equal(find('mio-tabs').motion, 'full')
    shrinkFrame(find, -1)
    props.motion = 'essential'
    await flush()
    props.motion = 'full'
    await flush()
    t.mock.timers.tick(300)
    assert.equal(frames.size, 0)
    tool(1)
    t.mock.timers.tick(BACKDROP_FADE_MS)
    await advance(45)
    assert.ok(frames.size)
    page.hide()
    await flush()
    page.show()
    await flush()
    assert.equal(frames.size, 0)
    props.motion = 'essential'
    await flush()
    cancel.onClick()
    await flush()
    assert.deepEqual(results, [null])
    assert.equal(frames.size, 0)
})

test('裁剪读图失败可原地重试，同路径重开后旧节点的成功与失败均无效', async t => {
    const errors = []
    const { props, find, load, confirm, frames, unmount } = await mountCropper(t, {
        motion: 'essential', onError: value => errors.push(value)
    })
    const old = find('mio-cropper-photo')
    props.src = 'B.jpg'
    await flush()
    const second = find('mio-cropper-photo')
    props.src = 'A.jpg'
    await flush()
    old.onLoad({ detail: { width: 1200, height: 100 } })
    second.onError()
    await flush()
    assert.equal(confirm.disabled, true)
    assert.deepEqual(errors, [])
    const failed = find('mio-cropper-photo')
    failed.onError()
    failed.onError()
    await flush()
    assert.equal(confirm.disabled, true)
    assert.deepEqual(errors, ['图片加载失败'])
    find('mio-button', find('mio-cropper-retry')).onClick()
    await flush()
    assert.notEqual(failed, find('mio-cropper-photo'))
    load()
    failed.onError()
    await flush()
    assert.equal(find('mio-cropper-retry'), null)
    assert.equal(confirm.disabled, false)
    props.src = 'C.jpg'
    await flush()
    const late = find('mio-cropper-photo')
    await unmount()
    late.onError()
    assert.deepEqual(errors, ['图片加载失败'])
    assert.equal(frames.size, 0)
})

test('裁剪导出失败清理未写完的文件并保留编辑结果，重试只通知一次', async t => {
    const errors = []
    const { load, tool, confirm, draws, results, waitForWrite, advance, removed } = await mountCropper(t, {
        initialRatio: 'original', outputSize: 600, onError: value => errors.push(value)
    })
    load()
    await advance(slide.enter)
    tool(0)
    confirm.onClick()
    const first = await waitForWrite()
    first.fail()
    await flush()
    assert.deepEqual(errors, ['裁剪导出失败，请重试'])
    assert.deepEqual(removed, [first.filePath])
    assert.deepEqual(results, [])
    assert.equal(confirm.loading, false)
    confirm.onClick()
    const second = await waitForWrite()
    assert.deepEqual(draws, [['A.jpg', 0, 1, -1, 0], ['A.jpg', 0, 1, -1, 0]])
    second.success()
    await flush()
    await advance(slide.leave)
    assert.deepEqual(results, [{ tempFilePath: second.filePath, width: 400, height: 600 }])
})

test('iOS 三倍屏仅在文件尺寸偏离时校正，确认和文件一致后才交付', async t => {
    const canvas = { dpr: 3, width: 513, height: 342, files: { '/fixed.jpg': { width: 512, height: 341 } } }
    const { load, confirm, results, waitForWrite, removed, corrections } = await mountCropper(t, {
        motion: 'essential', initialRatio: 'original', outputSize: 512, quality: 0
    }, canvas)
    load()
    await flush()
    confirm.onClick()
    const write = await waitForWrite()
    write.success()
    await flush()
    assert.equal(confirm.loading, true)
    assert.equal(corrections.length, 1)
    const { src, compressedWidth, compressedHeight, quality, success } = corrections[0]
    assert.deepEqual([src, compressedWidth, compressedHeight, quality], [write.filePath, 512, 341, 0])
    success({ tempFilePath: '/fixed.jpg' })
    await flush()
    assert.deepEqual(results, [{ tempFilePath: '/fixed.jpg', width: 512, height: 341 }])
    assert.deepEqual(removed, [write.filePath])
})

test('iOS 以文件为准，校正失败不伪报目标尺寸，重试后若换图则释放旧文件', async t => {
    const errors = [], canvas = { dpr: 3, width: 513, height: 513, files: {} }
    const { props, load, confirm, results, waitForWrite, removed, corrections } = await mountCropper(t, {
        motion: 'essential', outputSize: 513, onError: message => errors.push(message)
    }, canvas)
    load()
    await flush()
    for (const run of [0, 1]) {
        confirm.onClick()
        const write = await waitForWrite()
        canvas.files[write.filePath] = { width: 511, height: 511 }
        write.success()
        await flush()
        assert.equal(corrections.length, 1)
        const fixed = '/corrected-' + run + '.jpg'
        if (run === 0) canvas.files[fixed] = { width: 512, height: 512 }
        else {
            props.src = 'B.jpg'
            await flush()
            load()
        }
        corrections.shift().success({ tempFilePath: fixed })
        await flush()
        assert.deepEqual(removed.splice(0).sort(), [write.filePath, fixed].sort())
        assert.deepEqual(errors, ['裁剪导出失败，请重试'])
        assert.deepEqual(results, [])
        assert.equal(confirm.loading, false)
        assert.equal(confirm.disabled, false)
    }
})

test('iOS 校正中卸载清理中间文件和成品，不再交付结果', async t => {
    const canvas = { dpr: 3, width: 513, height: 513, files: { '/done.png': { width: 512, height: 512 } } }
    const { load, confirm, unmount, results, waitForWrite, removed, corrections } = await mountCropper(t, {
        motion: 'essential', outputSize: 512
    }, canvas)
    load()
    await flush()
    confirm.onClick()
    const write = await waitForWrite()
    write.success()
    await flush()
    await unmount()
    corrections[0].success({ tempFilePath: '/done.png' })
    await flush()
    assert.deepEqual(removed, [write.filePath, '/done.png'])
    assert.deepEqual(results, [])
})

test('原始像素导出以裁剪区域为准，尺寸已符合时不二次处理', async t => {
    const { load, confirm, results, waitForWrite, removed, corrections } =
        await mountCropper(t, { motion: 'essential', outputSize: 0 })
    load()
    await flush()
    confirm.onClick()
    const write = await waitForWrite()
    write.success()
    await flush()
    assert.deepEqual(results, [{ tempFilePath: write.filePath, width: 800, height: 800 }])
    assert.deepEqual(removed, [])
    assert.deepEqual(corrections, [])
})
