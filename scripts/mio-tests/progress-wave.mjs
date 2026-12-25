import assert from 'node:assert/strict'
import test from 'node:test'
import { crc32, inflateSync } from 'node:zlib'
import { nextTick } from 'vue'
import { mioSource, mount, preprocess } from './runtime.mjs'

const wave = 'components/mio-progress/parts/progress-wave.uvue'
const plane = 'components/mio-progress/parts/progress-plane.uvue'
const { wavePlan } = await import(mioSource('components/mio-progress/core/fog.ts'))
const { waveFrames } = await import(mioSource('components/mio-progress/core/trajectory.ts'))
const { mistTexture } = await import(mioSource('components/mio-progress/core/platform/texture.ts'))
const input = { kind: 'prepare', full: true, active: true, color: '#457ad8', length: 300, portion: 1, strength: .43 }

test('准备双雾相隔半周期，进行脉冲长尾延后，完整收尾放慢，基础各阶段只有一层', () => {
    const prepare = wavePlan('prepare', true)
    assert.equal(prepare.duration, 2400)
    assert.deepEqual(prepare.planes.map(p => p.delay), [0, 90, -1200, -1110])
    assert.deepEqual(prepare.planes.map(p => p.flip), [false, false, true, true])
    for (const [kind, duration, lag] of [['pulse', 1650, 90], ['finish', 1900, 100]]) {
        const plan = wavePlan(kind, true)
        assert.equal(plan.duration, duration)
        assert.deepEqual(plan.planes.map(p => [p.name, p.delay]), [['head', 0], ['tail', lag]])
    }
    for (const kind of ['prepare', 'pulse', 'finish']) {
        assert.deepEqual(wavePlan(kind, false).planes, [{ name: 'light', delay: 0, flip: false }])
        const frames = waveFrames(kind, 200)
        assert.equal(frames[0].x, -200)
        assert.equal(frames[0].opacity, 0)
        assert.equal(frames.at(-1).opacity, 0)
        assert.ok(frames.every((p, i) => !i || p.x >= frames[i - 1].x))
        assert.equal(frames.at(-1).x, kind === 'finish' ? 92 : 170)
    }
})

test('Progress 的动效只由 Motion 播放，组件不维护关键帧副本或帧调度', () => {
    for (const platform of [['APP', 'APP-IOS'], ['WEB'], ['MP-WEIXIN']]) {
        const flags = new Set(platform)
        const sources = [wave, plane, 'components/mio-progress/mio-progress.uvue',
            'components/mio-progress/core/interaction.ts', 'shared/mio/progress/value.ts']
            .map(file => preprocess(mioSource(file), flags)).join('\n')
        assert.doesNotMatch(sources, /@keyframes|animation[-A-Z]|transition[-:]|requestAnimationFrame|motion\/core\/clock|clock\.subscribe/)
        assert.match(sources, /createNumberFollower/)
        assert.match(sources, /createNumberTrack/)
        assert.match(sources, /fx\.keyframes/)
    }
})

// 使用正式 Motion 执行层，只替换宿主提供的元素和底层时钟。
function motionNode() {
    const style = {}, animations = [], writes = []
    const node = {
        style: {
            getPropertyValue: key => style[key] ?? '',
            setProperty(key, value) { style[key] = value; writes.push([key, value]) }
        },
        animate(frames, options) {
            const handle = { frames, options, cancel() { this.stopped = true } }
            animations.push(handle)
            return handle
        }
    }
    return { node, style, animations, writes }
}

// 335px 轨道迁移前的浏览器采样。位移以各自绘制层的实际宽度归一化。
test('Motion 在不支持原生播放的环境中保留准备雾、脉冲和慢雾的实际轨迹', async t => {
    const flags = new Set(['WEB'])
    const { createMotion } = await import(mioSource('shared/mio/motion/index.ts', flags))
    const fx = createMotion({ driver: 'script' })
    t.after(() => fx.dispose())
    for (const [kind, samples] of [
        ['prepare', [[288, -84, .58], [690, -64.9482, .663352], [1900, 77.15782, .107427]]],
        ['pulse', [[288, -79.38932, .600172], [931, 5.1849, .970184], [1240, 68.7277, .222908]]],
        ['finish', [[288, -75.68826, .551619], [931, -8.8718, .898718], [1240, 14.14035, .720044]]]
    ]) {
        const { duration } = wavePlan(kind, true)
        const { node, style } = motionNode()
        const job = fx.keyframes(node, waveFrames(kind, 100), {
            duration, translateUnit: '%', ease: 'linear', repeat: -1
        })
        job.pause()
        for (const [ms, x, opacity] of samples) {
            job.seek(ms)
            const position = parseFloat(style.transform.split('(')[1])
            assert.ok(Math.abs(position - x) < .001, kind + ' ' + ms + 'ms 位移 ' + position)
            assert.ok(Math.abs(Number(style.opacity) - opacity) < .00001, kind + ' ' + ms + 'ms 透明度 ' + style.opacity)
        }
    }
})

for (const target of ['WEB', 'MP-WEIXIN']) {
    const flags = new Set([target])
    test(target + ' 渐变纹理随主题切换，宽度、色彩和强度变化保留同一个 Motion 播放', async t => {
        t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
        t.mock.method(performance, 'now', () => Date.now())
        const { state, props } = await mount(t, wave, { ...input }, {}, {}, flags)
        const planes = state.planes.value
        assert.equal(planes.length, 4)
        assert.equal(planes[3].delay, -1110)
        assert.doesNotMatch(preprocess(mioSource(plane), flags), /mistTexture|<image/)
        const { node, animations, writes } = motionNode()
        const { state: fog, props: part, unmount } = await mount(t, plane,
            { ...input, ...planes[3], duration: 2400, length: 0, active: false }, {}, {}, flags)
        fog.element.value = node
        await nextTick()
        assert.equal(writes.length, 0)
        assert.equal((fog.pixels.value.backgroundImage.match(/radial-gradient/g) ?? []).length, 3)
        assert.match(fog.pixels.value.backgroundImage, /rgba\(69, 122, 216,/)
        part.active = true
        await nextTick()
        const job = fog.playback
        assert.equal(job.path, target === 'WEB' ? 'web' : 'weixin')
        assert.equal(job.time, 1110)
        t.mock.timers.tick(45)
        const count = writes.length
        Object.assign(props, { strength: .6, length: 380 })
        Object.assign(part, { color: '#ffffff', length: 380 })
        await nextTick()
        assert.equal(state.planes.value, planes)
        assert.equal(state.waveStyle.value.opacity, .6)
        assert.equal(fog.playback, job)
        assert.equal(writes.length, count)
        assert.match(fog.pixels.value.backgroundImage, /255, 255, 255/)
        part.active = false
        await nextTick()
        assert.equal(job.state, 'paused')
        t.mock.timers.tick(300)
        assert.equal(job.time, 1155)
        part.active = true
        await nextTick()
        assert.equal(fog.playback, job)
        assert.equal(job.state, 'running')
        assert.equal(job.path, target === 'WEB' ? 'web' : 'weixin')
        if (target === 'WEB') {
            assert.equal(animations.length, 2)
            assert.equal(animations[0].options.delay, -1110)
            assert.equal(animations[1].options.delay, -1155)
        }
        unmount()
        assert.equal(job.state, 'cancelled')
        const stopped = writes.length
        t.mock.timers.tick(5000)
        assert.equal(writes.length, stopped)
        assert.ok(animations.every(a => a.stopped))
        const head = await mount(t, plane, { ...input, ...planes[0], duration: 2400 }, {}, {}, flags)
        assert.equal((head.state.pixels.value.backgroundImage.match(/radial-gradient/g) ?? []).length, 4)
        props.full = false
        await nextTick()
        assert.equal(state.planes.value.length, 1)
        const light = await mount(t, plane, { ...input, ...state.planes.value[0], duration: 2400 }, {}, {}, flags)
        assert.match(light.state.pixels.value.backgroundImage, /^linear-gradient/)
    })
}

// 解码索引 PNG，验证实际传入原生 image 的颜色和透明度，不只检查 URL 前缀。
function decode(url) {
    const bytes = Buffer.from(url.split(',')[1], 'base64')
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    const chunks = {}
    for (let cursor = 8; cursor < bytes.length;) {
        const size = bytes.readUInt32BE(cursor)
        const end = cursor + 8 + size
        const type = bytes.toString('ascii', cursor + 4, cursor + 8)
        chunks[type] = bytes.subarray(cursor + 8, end)
        assert.equal(crc32(bytes.subarray(cursor + 4, end)), bytes.readUInt32BE(end))
        cursor = end + 4
    }
    assert.deepEqual(Object.keys(chunks), ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'])
    const width = chunks.IHDR.readUInt32BE(0), height = chunks.IHDR.readUInt32BE(4)
    const pixels = inflateSync(chunks.IDAT)
    assert.equal(pixels.length, (width + 1) * height)
    const alpha = (x, y) => chunks.tRNS[pixels[y * (width + 1) + x + 1]]
    return { width, height, pixels, alpha, palette: chunks.PLTE }
}

test('原生前雾有柔和的非平直边缘，尾部更长，变更颜色复用相同像素', () => {
    const head = decode(mistTexture('#123abc', 'head'))
    const tail = decode(mistTexture('#123abc', 'tail'))
    const white = decode(mistTexture('#ffffff', 'head'))
    assert.deepEqual(white.pixels, head.pixels)
    assert.deepEqual([...head.palette.subarray(0, 3)], [18, 58, 188])
    assert.deepEqual([...white.palette.subarray(-3)], [255, 255, 255])
    assert.notDeepEqual(tail.pixels, head.pixels)
    for (let y = 0; y < head.height; y++) {
        assert.equal(head.alpha(0, y), 0)
        assert.ok(head.alpha(head.width - 1, y) < 8)
    }
    assert.ok(head.alpha(82, 9) > head.alpha(82, 0) + 50)
    assert.ok(tail.alpha(24, 12) > head.alpha(24, 12))
    for (let i = 0; i < 14; i++) mistTexture('#12345' + i.toString(16), 'head')
    assert.deepEqual(decode(mistTexture('#123abc', 'head')).pixels, head.pixels)
})

test('App 只缩放原图的外框，细粗切换和连续改值不重建云雾计划', async t => {
    const { props, state } = await mount(t, wave, { ...input, kind: 'pulse', portion: .2 })
    const planes = state.planes.value
    for (let value = 21; value <= 100; value++) {
        Object.assign(props, { portion: value / 100, strength: .65 })
        await nextTick()
        assert.equal(state.planes.value, planes)
        assert.equal(state.waveStyle.value.width, '300px')
        assert.equal(state.waveStyle.value.transform, 'scaleX(' + value / 100 + ')')
    }
    props.full = false
    await nextTick()
    assert.equal(state.planes.value.length, 1)
})

test('原生云雾离屏暂停再续播，换宽保留位置，移除时停止旧播放', async t => {
    const jobs = []
    let disposed = false
    const fx = {
        keyframes(node, frames, options) {
            const job = { node, frames, options, time: -options.startDelay, state: 'running',
                pause() { this.state = 'paused' }, resume() { this.state = 'running' },
                cancel() { this.state = 'cancelled' } }
            jobs.push(job)
            return job
        },
        dispose() { disposed = true; for (const job of jobs) job.cancel() }
    }
    const { state, props, unmount } = await mount(t, plane, {
        ...input, name: 'tail', delay: -1110, duration: 2400, length: 0
    }, { createMotion: () => fx })
    state.element.value = {}
    await nextTick()
    assert.equal(jobs.length, 0)
    props.length = 300
    await nextTick()
    const [first] = jobs
    assert.equal(first.time, 1110)
    assert.equal(first.options.repeat, -1)
    first.time = 1450
    props.active = false
    await nextTick()
    assert.equal(first.state, 'paused')
    props.active = true
    await nextTick()
    assert.equal(first.state, 'running')
    const image = state.source.value
    props.color = '#554499'
    await nextTick()
    assert.notEqual(state.source.value, image)
    assert.equal(jobs.length, 1)
    props.length = 400
    await nextTick()
    assert.equal(first.state, 'cancelled')
    assert.equal(jobs[1].time, 1450)
    assert.equal(jobs[1].frames[0].x, -400)
    state.failed.value = true
    assert.equal(state.source.value, '')
    assert.match(state.pixels.value.backgroundImage, /^linear-gradient/)
    unmount()
    assert.equal(jobs[1].state, 'cancelled')
    assert.equal(disposed, true)
})

test('原生基础档不请求雾图，只生成一条线性渐变', async t => {
    const { state } = await mount(t, plane, { ...input, name: 'light', duration: 2400, delay: 0 },
        { mistTexture: assert.fail, createMotion: () => ({ dispose() {} }) })
    assert.equal(state.source.value, '')
    assert.match(state.pixels.value.backgroundImage, /^linear-gradient/)
})
