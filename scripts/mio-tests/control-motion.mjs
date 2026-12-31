import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, ref } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { createNumberTrack } = await import(mioSource('shared/mio/motion/core/number-track.ts'))
const { createNumberFollower } = await import(mioSource('shared/mio/motion/core/number-follower.ts'))
const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))

function timeline(t) {
    const callbacks = new Set()
    let now = 0
    t.mock.method(clock, 'now', () => now)
    t.mock.method(clock, 'subscribe', tick => {
        callbacks.add(tick)
        return () => callbacks.delete(tick)
    })
    return {
        advance(ms, render = true) {
            now += ms
            if (render) for (const tick of [...callbacks]) if (callbacks.has(tick)) tick(now)
        },
        idle() { assert.equal(callbacks.size, 0) }
    }
}

test('Motion 数值追随在一个帧间隔内只登记一次，反向、停止和重置都丢弃旧目标', t => {
    const time = timeline(t)
    const values = []
    const track = createNumberFollower(-50, value => values.push(value), {
        span: 200, minDuration: 90, maxDuration: 220
    })
    for (let value = -49; value <= 150; value++) track.to(value)
    assert.equal(clock.subscribe.mock.callCount(), 1)
    assert.deepEqual(values, [])
    time.advance(48)
    assert.deepEqual(values, [75])
    track.to(0)
    time.advance(16)
    assert.ok(values[1] < 75 && values[1] > 0)
    track.cancel()
    time.idle()
    time.advance(300)
    assert.equal(values.length, 2)
    track.to(80)
    track.set(-50)
    time.idle()
    assert.equal(values.at(-1), -50)
    track.to(150)
    time.advance(220)
    assert.equal(values.at(-1), 150)
    time.idle()
})

test('Motion 追随轨道拒绝非法数值，绘制失败后可重新接管，结束时允许直接派发下一段', t => {
    const time = timeline(t)
    const config = { span: 1, minDuration: 90, maxDuration: 220 }
    assert.throws(() => createNumberFollower(0, () => {}, { ...config, span: 0 }), RangeError)
    const values = []
    const track = createNumberFollower(0, value => {
        values.push(value)
        if (values.length === 1) throw Error('写入失败')
        if (value === 1) track.to(0)
    }, config)
    track.to(1)
    assert.throws(() => track.to(NaN), RangeError)
    assert.throws(() => track.set(Infinity), RangeError)
    assert.throws(() => time.advance(20), /写入失败/)
    time.idle()
    track.set(0)
    track.to(1)
    time.advance(220)
    time.advance(220)
    assert.deepEqual(values.slice(-3), [0, 1, 0])
    time.idle()
})

test('Motion 数值轨道能在两帧间交接，旧任务不再完成，接续任务随时可取消', t => {
    const time = timeline(t)
    const press = createNumberTrack(), glide = createNumberTrack()
    let progress = 0, elapsed = 0
    const done = []
    press.tween(0, 1, 100, v => { progress = v }, 'linear', () => done.push('press'))
    glide.play(40, ms => { elapsed = ms }, () => {
        done.push('glide')
        glide.play(100, ms => { elapsed = ms })
    })
    time.advance(20)
    assert.deepEqual([progress, elapsed], [0.2, 20])
    time.advance(5, false)
    press.capture()
    assert.equal(progress, 0.25)
    time.advance(15)
    time.advance(10)
    assert.equal(elapsed, 10)
    glide.cancel()
    time.advance(500)
    assert.deepEqual([progress, elapsed, done], [0.25, 10, ['glide']])
    time.idle()
})

test('Motion 同步首帧中重启轨道时只保留新的写入和完成回调', t => {
    const time = timeline(t)
    const track = createNumberTrack()
    let value = 0
    track.tween(1, 2, 50, () => {
        track.tween(3, 5, 100, v => { value = v })
    }, 'linear', () => assert.fail('过期任务完成'))
    time.advance(50)
    assert.equal(value, 4)
    time.advance(50)
    assert.equal(value, 5)
    time.idle()
})

test('Motion 数值轨道同步交接只写一次起点，零时长仍直接提交终点', t => {
    const time = timeline(t), track = createNumberTrack(), frames = []
    track.tween(3, 9, 100, v => frames.push(v))
    assert.deepEqual(frames, [3])
    time.advance(50)
    time.advance(50)
    track.tween(9, 5, 0, v => frames.push(v))
    assert.deepEqual(frames, [3, 6, 9, 5])
    time.idle()
})

for (const name of ['switch', 'segmented']) {
    test(name + ' 同值样式不量测，原地修改、撤销和同轮重排只读一次最终布局', async t => {
        const original = uni.createSelectorQuery
        t.after(() => {
            if (original) uni.createSelectorQuery = original
            else delete uni.createSelectorQuery
        })
        const resize = ref(0)
        let reads = 0, width = 300
        function rect() {
            reads++
            return { left: 0, top: 0, width, height: 32 }
        }
        uni.createSelectorQuery = () => ({
            in() { return this }, select() { return this }, boundingClientRect() { return this },
            exec(fn) { fn([rect()]) }
        })
        const segmented = name === 'segmented'
        const { state, props, events } = await mount(t, name, {
            rootStyle: { width: '300px' }, ...(segmented ? { options: ['A', 'B', 'C'] } : {})
        }, { onPageHide() {}, onPageShow() {}, useFormFactor: () => ({ events: resize }) }, {}, new Set(['MP-WEIXIN']))
        const element = segmented ? state.groupEl : state.railElement
        element.value = { getBoundingClientRectAsync: async () => rect() }
        await flush()
        assert.equal(segmented ? state.ctx.segmentLength.value : state.distance.value, segmented ? 100 : 300)
        reads = 0
        for (const style of ['width: 300px', [{ width: '300px' }], { width: '300px' }]) {
            props.rootStyle = style
            await flush()
        }
        assert.equal(reads, 0)
        width = 180
        props.rootStyle.width = '180px'
        await flush()
        assert.equal(reads, 1)
        assert.equal(segmented ? state.ctx.segmentLength.value : state.distance.value, segmented ? 60 : 180)
        props.rootStyle = undefined
        await flush()
        assert.equal(reads, 2)
        width = 240
        props.size = 'large'
        props.rootClass = 'wide'
        props.rootStyle = { width: '240px' }
        if (segmented) {
            props.options.reverse()
            resize.value++
        } else element.value = {}
        await flush()
        assert.equal(reads, 3)
        assert.equal(segmented ? state.ctx.segmentLength.value : state.distance.value, segmented ? 80 : 240)
        if (segmented) assert.equal(state.index.value, 2)
        assert.deepEqual(events, [])
    })
}

test('带内容 Switch 复用 Motion 时钟，锁定和卸载使过期的异步确认失效', async t => {
    const time = timeline(t)
    let approve
    const { state, props, events, unmount } = await mount(t, 'switch', {
        checkedText: '声音', haptic: false, beforeChange: () => new Promise(resolve => { approve = resolve })
    }, { onPageHide() {}, onPageShow() {} })
    assert.equal(state.viewActive.value, false)
    assert.equal(state.motionPath.value, 'script')
    const point = { identifier: 1, clientX: 0, clientY: 0 }
    async function tap() {
        state.touchStart({ touches: [point], changedTouches: [point] })
        state.touchEnd({ touches: [], changedTouches: [point] }, false)
        await nextTick()
        time.advance(80)
        assert.equal(state.busy.value, true)
        assert.equal(state.progress.value, 0)
    }
    await tap()
    props.disabled = true
    await nextTick()
    approve(true)
    await flush()
    assert.deepEqual(events, [])
    props.disabled = false
    await nextTick()
    await tap()
    unmount()
    approve(true)
    await flush()
    time.idle()
    assert.deepEqual(events, [])
})

test('Slider 越界拉伸时，读数居中样式与 Motion 位移分属独立节点', () => {
    const template = readFileSync(mioSource('components/mio-slider/parts/value-pipe.uvue'), 'utf8').split('</template>')[0]
    const views = template.match(/<view\b[^>]*>/g)
    const anchor = views.find(tag => tag.includes('startStyle') && tag.includes('endStyle'))
    const port = views.find(tag => tag.includes('ref="ports"'))
    // 两层都须保留原生节点，否则 Vapor 重排时可能清掉 100% 的内距或把 0% 移出裁切区。
    assert.match(anchor, /:flatten="false"/)
    assert.match(port, /:flatten="false"/)
    assert.doesNotMatch(port, /:style=/)
})

test('正式 Slider、Switch 和共用轨道不再分发旧播放器或原版选择器', () => {
    for (const path of ['components/mio-slider/mio-slider.uvue', 'components/mio-slider/types.ts',
        'components/mio-slider/core/motion.ts', 'components/mio-slider/core/interaction.ts',
        'components/mio-switch/mio-switch.uvue', 'components/mio-switch/core/switch-motion.ts',
        'components/mio-switch/core/switch-gesture.ts', 'shared/mio/track/motion.ts', 'shared/mio/track/readout-motion.ts']) {
        assert.doesNotMatch(readFileSync(mioSource(path), 'utf8'),
            /legacy|createSliderPlayback|createMagneticSliderMotion|createSpringControl|requestAnimationFrame/, path)
    }
})
