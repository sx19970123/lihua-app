import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, reactive, ref } from 'vue'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { transitionDurations, transitionStrategies } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createCropContext } = await import(mioSource('components/mio-image-cropper/crop-context.ts'))
const { cover, midpoint } = await import(mioSource('components/mio-image-cropper/core/geometry.ts'))
const { createCropMotion, BACKDROP_FADE_MS } = await import(mioSource('components/mio-image-cropper/core/crop-motion.ts'))
const { 'slide-bottom': slide, fade } = transitionDurations
const square = { id: 'square', aspect: 1 }

for (const platform of ['APP-HARMONY', 'APP-ANDROID']) {
    test(platform + ' 裁剪旋转后水平翻转，导出矩阵保留偏移且不回写像素', async t => {
        const { exportImage } = await import(mioSource('components/mio-image-cropper/core/export-image.ts', new Set(['APP', platform])))
        const original = globalThis.uni
        t.after(() => { globalThis.uni = original })
        const transforms = []
        const drawing = {
            canvas: { width: 400, height: 300 },
            setTransform(...matrix) { transforms.push(matrix.map(n => n === 0 ? 0 : n)) },
            fillRect() {},
            drawImage(image, ...bounds) { assert.deepEqual(bounds, [-72, -72, 144, 144]) }
        }
        const context = {
            getContext: () => drawing,
            createImage: () => ({ set src(value) { this.onload() } }),
            toDataURL: () => 'data:image/jpeg;base64,AA=='
        }
        globalThis.uni = {
            env: { CACHE_PATH: '/cache' },
            createCanvasContextAsync: options => options.success(context),
            getFileSystemManager: () => ({ readFile: options => options.fail(), writeFile: options => options.success() })
        }
        const result = await exportImage({}, '/static/logo.png', { width: 72, height: 72 }, {
            frame: { x: 10, y: 20, width: 100, height: 75 },
            center: { x: 60, y: 55 }, turns: 1, flipped: true, scale: 2
        }, 400, .9)
        assert.deepEqual(transforms, [[1, 0, 0, 1, 0, 0], [0, 4, 4, 0, 200, 140]])
        assert.deepEqual([result.width, result.height], [400, 300])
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

// 保留真实取景、导出和退场流程，只模拟原生节点、画布与异步文件写入。
async function mountCropper(t, options = {}) {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const draws = [], writes = [], results = [], mirrored = []
    const measureStage = t.mock.fn(async () => ({ left: 0, top: 70, width: 390, height: 640 }))
    const open = ref(true)
    const original = globalThis.uni
    t.after(() => { globalThis.uni = original })
    globalThis.uni = {
        ...original, env: { CACHE_PATH: '/cache' },
        getWindowInfo: () => ({ windowHeight: 844, pixelRatio: 2 }),
        getFileSystemManager: () => ({ readFile: request => request.fail(), writeFile: request => writes.push(request) }),
        createCanvasContextAsync({ success }) {
            success({
                createImage: () => ({ set src(value) { this.path = value; this.onload() } }),
                getContext: () => ({
                    canvas: {}, fillRect() {}, scale() {}, translate() {},
                    rotate(angle) { this.angle = angle },
                    drawImage(image) { draws.push([image.path, this.angle]) },
                    getImageData(x, y, width, height) {
                        const data = new Uint8ClampedArray(width * height * 4)
                        data[0] = 255
                        return { width, height, data }
                    },
                    putImageData({ width, height, data }) { mirrored.push([width, height, data[(width - 1) * 4]]) }
                }),
                toDataURL: () => 'data:image/jpeg;base64,QQ=='
            })
        }
    }
    const props = reactive({
        src: 'A.jpg', ...options,
        onCancel: () => results.push(null), onConfirm: value => results.push(value), onError: assert.fail
    })
    const host = await mountMotionView(t, async (transition, createMotion) => {
        transition.mounted = function () {
            this.$el.getBoundingClientRectAsync = async () => ({ height: 844 })
        }
        const cropper = await view('mio-image-cropper/mio-image-cropper', {
            createMotion, onResize() {}, useMioTheme: () => ({ isDark: false })
        }, { 'mio-motion-transition': transition })
        cropper.mounted = function () {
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
        return writes[0]
    }
    return {
        ...host, props, draws, mirrored, waitForWrite, results, load, measureStage, layer: find('mio-motion-transition-fullscreen'),
        tool: index => find('mio-cropper-tools').children.filter(child => child.onTap)[index].onTap(),
        unmount: async () => { open.value = false; await flush() },
        cancel: button('action-leading'), confirm: button('action-trailing'), reset: () => button('reset')
    }
}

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

test('裁剪器翻转中接旋转再立即完成，按点击顺序导出镜像和方向，只通知一次', async t => {
    const { load, advance, frames, tool, confirm, cancel, waitForWrite, draws, mirrored, results } =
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
    assert.deepEqual(draws, [['A.jpg', 3 * Math.PI / 2]])
    assert.deepEqual(mirrored, [[40, 60, 255]])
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
    assert.deepEqual(draws, [['A.jpg', Math.PI / 2]])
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

test('裁剪导出期间换源，旧图写入完成只释放画布，新图仍可编辑', async t => {
    const { load, find, advance, confirm, waitForWrite, props, results } = await mountCropper(t)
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
    assert.equal(find('mio-cropper-photo').src, 'B.jpg')
    assert.equal(confirm.loading, false)
    assert.equal(confirm.disabled, false)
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
