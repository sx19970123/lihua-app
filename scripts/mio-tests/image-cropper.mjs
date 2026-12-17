import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, reactive } from 'vue'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { transitionDurations, transitionStrategies } = await import(mioSource('components/mio-motion-transition/presets.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/engine.ts'))
const { createCropContext } = await import(mioSource('components/mio-image-cropper/crop-context.ts'))
const { createCropMotion, BACKDROP_FADE_MS } = await import(mioSource('components/mio-image-cropper/core/crop-motion.ts'))
const { 'slide-bottom': slide, fade } = transitionDurations
const square = { id: 'square', aspect: 1 }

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
    const draws = [], writes = [], results = []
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
                    drawImage(image) { draws.push([image.path, this.angle]) }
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
            this.stageNode.getBoundingClientRectAsync = async () => ({ left: 0, top: 70, width: 390, height: 640 })
            this.canvasNode.getBoundingClientRectAsync = async () => ({})
        }
        return { render: () => h(cropper, props) }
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
        ...host, props, draws, waitForWrite, results, load, layer: find('mio-motion-transition-fullscreen'),
        cancel: button('action-leading'), confirm: button('action-trailing'), reset: () => button('reset')
    }
}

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
