import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mount } from './runtime.mjs'

async function fixture(t, targets) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const page = {}
    const app = await mount(t, 'progress', { value: 0, thick: true }, {
        useMioTheme: () => ({ isDark: false }),
        onPageHide(fn) { page.hide = fn },
        onPageShow(fn) { page.show = fn }
    }, {}, targets)
    return { ...app, page, tick: ms => t.mock.timers.tick(ms),
        async set(value, phase = 'running') { Object.assign(app.props, { value, phase }); await nextTick() } }
}

test('单次满程更新保留 220ms 缓出，半程时间走过四分之三', async t => {
    const { state, set, tick } = await fixture(t)
    await set(100)
    tick(110)
    assert.equal(state.fill.value, 75)
    tick(110)
    assert.equal(state.fill.value, 100)
})

test('进度每 8ms 更新一次，小程序每帧跟进最新值，停止更新后准确落位', async t => {
    const { state, set, tick } = await fixture(t, new Set(['MP-WEIXIN']))
    let frame = 0
    for (let value = 1; value <= 90; value++) {
        await set(value)
        assert.equal(state.text.value, value + '%')
        tick(8)
        if (value % 2 === 0) {
            assert.ok(state.fill.value > frame && state.fill.value < value)
            frame = state.fill.value
        }
    }
    assert.ok(frame > 80)
    tick(224)
    assert.equal(state.layers.value[1].style.width, '90%')
    await set(0)
    tick(16)
    assert.ok(state.fill.value < 90 && state.fill.value > 0)
    tick(224)
    assert.equal(state.fill.value, 0)
})

function frameQueue(t) {
    const { requestAnimationFrame, cancelAnimationFrame } = globalThis
    const frames = new Set()
    globalThis.requestAnimationFrame = fn => { frames.add(fn); return fn }
    globalThis.cancelAnimationFrame = fn => frames.delete(fn)
    t.after(() => Object.assign(globalThis, { requestAnimationFrame, cancelAnimationFrame }))
    function draw() {
        assert.equal(frames.size, 1)
        const [fn] = frames
        frames.clear()
        fn()
    }
    return { frames, draw }
}

test('Web 每次绘制前恰好收到新进度时仍逐帧推进，中途改向不再追旧值', async t => {
    const { state, set, tick } = await fixture(t, new Set(['WEB']))
    const { frames, draw } = frameQueue(t)
    await set(5)
    for (let value = 10; value <= 100; value += 5) {
        tick(16)
        const previous = state.fill.value
        await set(value)
        assert.equal(state.fill.value, previous)
        draw()
        assert.ok(state.fill.value > previous && state.fill.value < value)
    }
    const peak = state.fill.value
    tick(16)
    await set(12)
    draw()
    assert.ok(state.fill.value < peak && state.fill.value > 12)
    tick(224)
    draw()
    assert.equal(state.fill.value, 12)
    assert.equal(frames.size, 0)
})

// 模拟实际刷新间隔，允许毫秒时间戳在 16/17ms 或 8/9ms 之间交替。
async function upload(t, hz) {
    const { state, set, tick } = await fixture(t)
    const { frames, draw } = frameQueue(t)
    let now = 0, frame = 1
    function advance(target, ms, { drawAtEnd = true } = {}) {
        const end = now + ms
        const steps = []
        while (now < end) {
            const next = Math.round(frame * 1000 / hz)
            const previous = state.fill.value
            tick(Math.min(next, end) - now)
            now = Math.min(next, end)
            if (next <= end) frame++
            else if (!drawAtEnd) break
            if (frames.size) draw()
            const fill = state.fill.value
            assert.ok(fill >= Math.min(previous, target) && fill <= Math.max(previous, target))
            steps.push(fill - previous)
        }
        return steps
    }
    return { state, set, advance }
}

// 197ms 上报会不断跨过不同的帧边界。上报和绘制各走自己的时钟，避免额外插帧。
for (const interval of [100, 200, 197]) for (const hz of [60, 120]) {
    test(`上传每 ${interval}ms 增加 ${interval / 50}%，${hz}Hz 连续推进时不会周期性接近停顿`, async t => {
        const { state, set, advance } = await upload(t, hz)
        const steps = []
        let target = 0
        for (let elapsed = 0; elapsed < 3000; elapsed += interval) {
            target = (elapsed + interval) / 50
            await set(target)
            const deltas = advance(target, interval, { drawAtEnd: false })
            if (elapsed >= 1000) steps.push(...deltas)
        }
        // 跳过启动的一秒，稳态两秒内跟上约 40 个百分点，允许帧间隔波动。
        const distance = steps.reduce((sum, step) => sum + step, 0)
        assert.ok(Math.abs(distance - 40) < 4)
        const slow = Math.min(...steps)
        const fast = Math.max(...steps)
        assert.ok(slow > 0 && fast < 2 * slow, `逐帧位移 ${slow} 至 ${fast}`)
        // 停止上报后，最迟在最后一笔进度的 220ms 处落位。
        advance(target, 220 - interval)
        assert.equal(state.fill.value, target)
    })
}

test('快速推进时一帧内连续收到两次回退，下一帧就向最新目标移动', async t => {
    const { state, set, tick } = await fixture(t)
    const { draw } = frameQueue(t)
    await set(100)
    tick(80)
    draw()
    const peak = state.fill.value
    tick(8)
    await set(peak - 3)
    tick(4)
    await set(peak - 5)
    tick(4)
    draw()
    const fill = state.fill.value
    assert.ok(fill < peak && fill >= peak - 5, `回退前 ${peak}，下一帧 ${fill}`)
})

test('上报间隔有波动时始终追向真实进度，目标突然靠近时减速停稳', async t => {
    const { state, set, advance } = await upload(t, 60)
    for (const [target, delay] of [[2, 92], [4, 108], [6, 97], [8, 115], [82, 80]]) {
        await set(target)
        const steps = advance(target, delay)
        assert.ok(steps.every(step => step > 0))
    }
    // 任务校正了进度，剩余行程比上一帧的位移还短。
    const near = state.fill.value + .1
    await set(near)
    const steps = advance(near, 220)
    assert.equal(state.fill.value, near)
    assert.ok(steps[0] > 0 && steps[0] < .1)
    assert.equal(steps.at(-1), 0)
})

test('连续上报中途回退立即改向，失败和下一轮任务不继承旧速度', async t => {
    const { state, set, advance } = await upload(t, 60)
    for (let target = 2; target <= 32; target += 2) {
        await set(target)
        advance(target, 100)
    }
    const peak = state.fill.value
    await set(20)
    const retreat = advance(20, 50)
    assert.ok(retreat[0] < 0 && state.fill.value < peak)
    await set(18)
    advance(18, 50)
    await set(18, 'failed')
    assert.equal(state.fill.value, 18)
    advance(18, 240)
    await set(0, 'preparing')
    assert.equal(state.fill.value, 0)
    await set(0)
    await set(100)
    advance(100, 110)
    assert.equal(state.fill.value, 75)
    advance(100, 110)
    assert.equal(state.fill.value, 100)
})

test('进度改值期间切阶段和离页直接落位，恢复可再次跟踪，卸载停止更新', async t => {
    const { state, page, set, tick, unmount } = await fixture(t)
    await set(60)
    tick(8)
    await set(90)
    tick(8)
    assert.ok(state.fill.value > 0 && state.fill.value < 90)
    await set(90, 'finishing')
    assert.equal(state.fill.value, 100)
    tick(240)
    assert.equal(state.fill.value, 100)
    await set(20)
    assert.equal(state.fill.value, 20)
    await set(70)
    tick(16)
    assert.ok(state.fill.value > 20 && state.fill.value < 70)
    page.hide()
    await nextTick()
    assert.equal(state.fill.value, 70)
    await set(80)
    tick(240)
    assert.equal(state.fill.value, 80)
    page.show()
    await nextTick()
    await set(100)
    tick(16)
    const frame = state.fill.value
    assert.ok(frame > 80 && frame < 100)
    unmount()
    tick(240)
    assert.equal(state.fill.value, frame)
})
