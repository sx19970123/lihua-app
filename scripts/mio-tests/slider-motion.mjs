import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { mioSource, mount } from './runtime.mjs'

const { createValueLayout, sliderShape, valueInk } = await import(mioSource('components/mio-slider/core/layout.ts'))

// 每帧 16ms，定时器和显示刷新共用同一个时钟。
async function fixture(t, props = {}, length = 300, targets) {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1000 })
    const { state, events, props: input } = await mount(t, 'slider', { haptic: false, ...props },
        { onPageHide() {}, onPageShow() {} }, {}, targets)
    for (const [name, fn] of Object.entries({
        requestAnimationFrame: callback => setTimeout(() => callback(Date.now()), 16),
        cancelAnimationFrame: id => clearTimeout(id)
    })) {
        const old = Object.getOwnPropertyDescriptor(globalThis, name)
        globalThis[name] = fn
        t.after(() => {
            if (old) Object.defineProperty(globalThis, name, old)
            else delete globalThis[name]
        })
    }
    state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0, width: props.vertical ? 4 : length, height: props.vertical ? length : 4 }) }
    await flush()

    // 逐帧推进，避免一次跳到终点漏掉中途反向或越界。
    function frames(count, check) {
        for (let i = 0; i < count; i++) {
            t.mock.timers.tick(16)
            check?.()
        }
    }
    // 同一触点从按下持续到抬起，最后一帧坐标不额外提供速度。
    function touch(x, ended = false, cross = 2) {
        const p = { clientX: props.vertical ? cross : x, clientY: props.vertical ? x : cross, identifier: -1 }
        return { touches: ended ? [] : [p], changedTouches: [p], preventDefault() {} }
    }
    async function start(x) { state.touchStart(touch(x)); await flush() }
    function move(x) { frames(1); state.touchMove(touch(x)) }
    async function end(x) { state.touchEnd(touch(x, true), false); await flush() }
    // 以 1.5px/ms 连续甩动四帧，可在松手前停留。
    async function fling(holdFrames = 0) {
        await start(0)
        for (const x of [24, 48, 72, 96]) move(x)
        frames(holdFrames)
        await end(96)
    }
    async function settle(check) { frames(96, check); await flush() }
    const emitted = name => events.filter(([event]) => event === name).map(([, value]) => value)
    return { state, input, frames, touch, start, move, end, fling, settle, emitted, events }
}

const harmony = new Set(['APP', 'APP-HARMONY'])

for (const [name, turn, pause, up, direction] of [
    ['松手时的小幅回偏不反转惯性', false, 6, 21, 1],
    ['拖动中折返立即反向', true, 6, 21, -1],
    ['快速移动后松手回偏 9px 在两倍起拖距离内', false, 16, 15, 1],
    ['抬手折返 12px 超过容差仍取新方向', false, 40, 12, -1],
    ['停住后小幅回偏不重启惯性', false, 120, 21, 0]
]) {
    test('Android 渐变滑块' + name, async t => {
        const { start, move, end, settle, state, emitted } = await fixture(t, {
            color: 'linear-gradient(to right, blue, purple)'
        }, 300, new Set(['APP', 'APP-ANDROID']))
        assert.equal(state.viewActive.value, false)
        await start(0)
        move(24)
        if (turn) move(up)
        t.mock.timers.tick(pause)
        await end(up)
        await settle()
        const value = state.values.value[0]
        assert.equal(Math.sign(value - up / 3), direction)
        assert.deepEqual(emitted('change'), [value])
    })
}

test('鸿蒙区间预排读数，按住和收起期间保留字位，紧接着按另一颗不会清掉新读数', async t => {
    const { state, frames, start, end, events } = await fixture(t, { mode: 'range', modelValue: [25, 75] }, 300, harmony)
    await start(75)
    const keys = () => state.readouts.value.map(item => [item.side, item.glyphs.length])
    const initial = keys()
    assert.equal(initial.length, 1)
    assert.equal(state.readouts.value[0].text, '25')
    assert.equal(state.readoutOpacity.value, 0)
    assert.equal(state.meterStyle.value.height, '4px')
    frames(12, () => assert.deepEqual(keys(), initial))
    assert.equal(state.meterStyle.value.height, '28px')
    await end(75)
    frames(12, () => assert.deepEqual(keys(), initial))
    assert.equal(state.meterStyle.value.height, '4px')
    assert.equal(state.readoutOpacity.value, 0)
    await start(225)
    frames(12)
    assert.equal(state.readouts.value[0].text, '75')
    assert.equal(state.meterStyle.value.height, '28px')
    await end(225)
    frames(12)
    await flush()
    frames(1)
    assert.deepEqual(state.readouts.value, [])
    assert.deepEqual(events, [])
})

for (const right of [true, false]) {
    test('鸿蒙区间' + (right ? '右端 99 → 100' : '左端换边并经过 10 → 9') + '，收展与越界回弹保持同一批读数节点', async t => {
        const { state, input, start, move, end, frames, emitted } = await fixture(t, {
            mode: 'range', modelValue: [25, 75], thumbShape: 'circle'
        }, 300, harmony)
        const rows = () => state.readoutRows.value
        const keys = () => rows().map(row => [row.key, row.glyphs.length])
        const texts = () => rows().map(row => row.glyphs.map(g => g.char).join('')).filter(Boolean)
        assert.deepEqual(rows(), [])
        await start(right ? 225 : 75)
        const initial = keys()
        assert.deepEqual(initial, [[0, 3], [1, 3]])
        const widths = []
        function sample() {
            assert.deepEqual(keys(), initial)
            widths.push(state.shape.value.breadth)
            assert.deepEqual(texts(), state.readouts.value.map(r => r.text))
        }
        for (const x of right ? [252, 276, 297, 315, 335] : [45, 33, 30, 27, 0, -35]) {
            move(x)
            input.modelValue = emitted('update:modelValue').at(-1)
            await flush()
            sample()
        }
        frames(12, sample)
        assert.deepEqual(texts(), [right ? '100' : '0'])
        assert.ok(new Set(widths).size > 5)
        const { start: head, end: tail, long } = state.shape.value
        const extra = Math.abs(state.extension.value)
        assert.ok(extra > 0)
        assert.ok(Math.abs((right ? tail : head) - extra - long / 2 - 2) < 1e-6)
        await end(right ? 335 : -35)
        assert.deepEqual(emitted('change'), [right ? [25, 100] : [0, 75]])
        widths.length = 0
        frames(32, sample)
        assert.ok(widths.filter(w => w > 5 && w < 26).length >= 6)
        assert.equal(widths.at(-1), 4)
        await flush()
        frames(1)
        assert.deepEqual(rows(), [])
    })
}

test('鸿蒙区间从 100 向左起拖，穿过另一颗再折返，两端的读数共用原节点', async t => {
    const { state, start, move, end, input, frames, emitted, settle } = await fixture(t, {
        mode: 'range', modelValue: [25, 100], thumbShape: 'circle'
    }, 300, harmony)
    await start(300)
    const seen = new Set()
    for (const x of [294, 255, 145, 75, 15, -40, 150, 285, 340]) {
        move(x)
        input.modelValue = emitted('update:modelValue').at(-1)
        await flush()
        const sample = () => {
            const rows = state.readoutRows.value
            assert.deepEqual(rows.map(row => [row.key, row.glyphs.length]), [[0, 3], [1, 3]])
            assert.equal(rows[0].glyphs.map(g => g.char).join(''), String(state.values.value[1]))
            seen.add(state.readouts.value[0].side)
        }
        sample()
        if (x === -40 || x === 340) {
            frames(18, sample)
            assert.equal(state.active.value, 1)
        }
    }
    assert.ok(seen.has('start') && seen.has('end'))
    await end(340)
    await settle()
    frames(1)
    assert.deepEqual(state.readoutRows.value, [])
    assert.deepEqual(emitted('change'), [])
})

test('鸿蒙区间从满量程往回拖，读数从中间移向端点时复用原字位', async t => {
    const { state, start, move, end, frames, settle } = await fixture(t, {
        mode: 'range', modelValue: [0, 100], thumbShape: 'circle'
    }, 300, harmony)
    const sample = () => {
        const rows = state.readoutRows.value
        assert.deepEqual(rows.map(row => [row.key, row.glyphs.length]), [[0, 3], [1, 3]])
        assert.deepEqual(rows.map(row => row.glyphs.map(g => g.char).join('')).filter(Boolean),
            [String(state.values.value[1])])
    }
    await start(300)
    assert.equal(state.readouts.value[0].side, 'middle')
    sample()
    for (const x of [294, 275, 240, 213, 183]) {
        move(x)
        await flush()
        sample()
    }
    frames(18, sample)
    assert.equal(state.readouts.value[0].side, 'end')
    await end(183)
    await settle()
    frames(1)
    assert.deepEqual(state.readoutRows.value, [])
})

test('鸿蒙自定义读数暂时为空或由单个字位变为多字位时不增删节点，不保留旧字', async t => {
    const { state, start, move, end, frames, settle } = await fixture(t, {
        motionDriver: 'script', valueFormatter: value => value === 0 ? '' : value === 100 ? '任意长文案保留一个文字节点' : value + '%'
    }, 300, harmony)
    await start(0)
    for (const x of [0, 60, 294, 300, 27, 0]) {
        move(x)
        frames(12)
        const rows = state.readoutRows.value
        assert.deepEqual(rows.map(row => row.glyphs.length), [16, 16])
        assert.deepEqual(rows.map(row => row.glyphs.map(g => g.char).join('')).filter(Boolean),
            state.readouts.value.map(item => item.text))
        if (!x) assert.ok(rows.every(row => row.style.opacity === 0))
    }
    await end(0)
    await settle()
    frames(1)
    assert.deepEqual(state.readoutRows.value, [])
})

test('鸿蒙零进度色条保持透明，关闭读数不排字，竖向切换规格只在空闲时重建轨道', async t => {
    const { state, input, start, frames, end, settle } = await fixture(t, {
        modelValue: 0, showValue: false, valueFormatter: () => assert.fail('不应排字'), vertical: true, motionDriver: 'script'
    }, 300, harmony)
    const key = state.trackKey.value
    assert.equal(state.fillStyle.value.opacity, 0)
    await start(300)
    frames(12)
    assert.equal(state.meterStyle.value.width, '28px')
    assert.equal(state.fillStyle.value.opacity, 0)
    assert.deepEqual(state.readouts.value, [])
    assert.deepEqual(state.readoutRows.value, [])
    input.size = 'small'
    assert.equal(state.trackKey.value, key)
    await end(300)
    frames(20)
    await flush()
    assert.notEqual(state.trackKey.value, key)
    assert.equal(state.meterStyle.value.width, '3px')
    await start(300)
    frames(12)
    assert.equal(state.meterStyle.value.width, '24px')
    await end(300)
    await settle()
    assert.equal(state.meterStyle.value.width, '3px')
    assert.equal(state.moving.value, false)
})

for (const vertical of [false, true]) {
    test((vertical ? '竖轨横滑' : '横轨下滑') + '让出滚动，起拖前取消也按正常松手的曲线收起', async t => {
        const { state, frames, touch, start, events } = await fixture(t, { vertical, modelValue: 50 })
        async function release(kind) {
            await start(150)
            frames(12)
            if (kind === 'scroll') {
                state.touchMove({ ...touch(150, false, 32), preventDefault: () => assert.fail('不应拦截滚动') })
            } else state.touchEnd(touch(150, true), kind === 'cancel')
            assert.equal(state.active.value, null)
            const curve = [state.shape.value.breadth]
            const sample = () => curve.push(state.shape.value.breadth)
            frames(2, sample)
            // 页面接管后补发的结束事件不能中断收起，也不能按末帧坐标选值。
            if (kind !== 'end') {
                state.touchEnd(touch(220, true), false)
                state.touchEnd(touch(220, true), true)
            }
            frames(12, sample)
            await flush()
            assert.equal(state.focus.value, null)
            assert.deepEqual(state.values.value, [50])
            return curve
        }
        const normal = await release('end')
        assert.equal(normal[0], 28)
        assert.ok(normal.some(width => width > 4 && width < 28))
        assert.equal(normal.at(-1), 4)
        assert.deepEqual(await release('scroll'), normal)
        assert.deepEqual(await release('cancel'), normal)
        assert.deepEqual(events, [])
    })
}

test('音量滑块漏收松手后，新单指可在当前值继续拖动并正常收起', async t => {
    const { state, frames, start, move, input, settle, emitted } = await fixture(t, { modelValue: 60 })
    await start(180)
    frames(12)
    move(210)
    input.modelValue = 70
    await flush()
    frames(60)
    assert.equal(state.press.value, 1)
    assert.equal(state.dragging.value, true)

    // 上一轮没有收到结束或取消。下一轮是新的单指手势，不能等旧触点松开。
    const point = x => ({ identifier: 8, clientX: x, clientY: 2 })
    const touch = x => ({ changedTouches: [point(x)], touches: [point(x)], preventDefault() {} })
    state.touchStart(touch(210))
    await flush()
    assert.deepEqual(emitted('drag-end'), [70])
    assert.deepEqual(emitted('change'), [70])
    frames(1)
    state.touchMove(touch(150))
    assert.equal(state.values.value[0], 50)
    input.modelValue = 50
    await flush()
    frames(12)
    state.touchEnd({ ...touch(150), touches: [] }, false)
    await settle()
    assert.deepEqual(emitted('drag-start'), [60, 70])
    assert.deepEqual(emitted('drag-end'), [70, 50])
    assert.deepEqual(emitted('change'), [70, 50])
    assert.equal(state.press.value, 0)
    assert.equal(state.focus.value, null)
})

test('漏收松手且系统复用触点编号，重新按下从新的按压位置起拖', async t => {
    const { start, frames, move, state, end, settle, emitted } = await fixture(t)
    await start(0)
    frames(12)
    await start(15)
    move(45)
    assert.deepEqual(state.values.value, [10])
    frames(10)
    await end(45)
    await settle()
    assert.equal(state.press.value, 0)
    assert.deepEqual(emitted('change'), [10])
})

test('滑块在所有手指离开时即使结束事件的编号不符也能复原', async t => {
    const { state, start, frames, move, settle, emitted } = await fixture(t)
    for (const cancelled of [true, false]) {
        await start(0)
        frames(12)
        move(60)
        frames(12)
        state.touchEnd({ changedTouches: [{ identifier: 8, clientX: 200, clientY: 0 }], touches: [] }, cancelled)
        await settle()
        assert.equal(state.active.value, null)
        assert.equal(state.press.value, 0)
        assert.deepEqual(state.values.value, [cancelled ? 0 : 20])
    }
    assert.deepEqual(emitted('change'), [20])
})

test('滑行中再次按下就松手，量测没有返回也能收起，过期结果不会重新选值', async t => {
    const { state, start, frames, end, fling, settle, emitted } = await fixture(t)
    await fling()
    frames(6)
    assert.equal(state.press.value, 1)
    const delayed = Promise.withResolvers()
    state.rail.value.getBoundingClientRectAsync = () => delayed.promise
    await start(270)
    await end(270)
    await settle()
    assert.equal(state.press.value, 0)
    assert.equal(state.focus.value, null)
    const before = state.values.value[0]
    delayed.resolve({ left: 0, top: 0, width: 300, height: 4 })
    await flush()
    assert.deepEqual(state.values.value, [before])
    assert.deepEqual(emitted('change'), [before])
})

test('按下时的旧量测迟到，拖动仍按收窄后的轨道计算', async t => {
    const { state, input, start, move, frames, end, settle, emitted } = await fixture(t, { modelValue: 50 })
    const old = Promise.withResolvers()
    state.rail.value.getBoundingClientRectAsync = () => old.promise
    await start(150)
    // 轨道中心不动，行程由 300px 收窄到 150px。
    state.rail.value.getBoundingClientRectAsync = async () => ({ left: 75, top: 0, width: 150, height: 4 })
    input.rootStyle = { width: '50%' }
    await flush()
    assert.equal(state.length.value, 150)
    old.resolve({ left: 0, top: 0, width: 300, height: 4 })
    await flush()
    move(180)
    assert.deepEqual(emitted('update:modelValue'), [70])
    input.modelValue = 70
    frames(6)
    await end(180)
    await settle()
    assert.deepEqual(emitted('change'), [70])
})

test('滑块持续按压后越过端点，拉伸有阻力，松手单向复原且数值不越界', async t => {
    const { state, frames, start, move, end, settle, emitted } = await fixture(t)
    await start(0)
    frames(12)
    assert.ok(state.press.value > 0 && state.press.value <= 1)
    move(-30)
    const near = -state.stretch.value
    move(-90)
    const far = -state.stretch.value
    assert.ok(near > 0 && near < 30 && far > near && far < near * 3)
    // 拉住后停顿，测量静止释放，避免混入甩动的初速度。
    frames(12)
    await end(-90)
    assert.ok(state.stretch.value < 0)
    let previous = -far
    await settle(() => {
        assert.ok(state.stretch.value >= previous && state.stretch.value <= 0)
        previous = state.stretch.value
        assert.equal(state.values.value[0], 0)
    })
    assert.equal(state.stretch.value, 0)
    assert.equal(state.press.value, 0)
    assert.deepEqual(emitted('update:modelValue'), [])
    assert.deepEqual(emitted('change'), [])
})

test('滑块甩动松手即结束拖动，惯性期间按步长实时更新，停稳只提交一次', async t => {
    const { state, fling, settle, emitted } = await fixture(t, { step: 2 })
    await fling()
    assert.deepEqual(emitted('drag-end'), [32])
    assert.deepEqual(emitted('change'), [])
    const count = emitted('update:modelValue').length
    await settle()
    const updates = emitted('update:modelValue').slice(count)
    assert.ok(updates.length > 1)
    updates.forEach((v, i) => assert.ok(v > (updates[i - 1] ?? 32) && v <= 100 && v % 2 === 0))
    assert.equal(state.values.value[0], updates.at(-1))
    assert.deepEqual(emitted('drag-end'), [32])
    assert.deepEqual(emitted('change'), [updates.at(-1)])
})

for (const [delay, min, max] of [[0, 48, 50], [1, 34, 36], [6, 21, 21]]) {
    test(`以 1px/ms 拖动后隔 ${delay} 帧松手，惯性随停留时间减弱`, async t => {
        const { start, move, frames, end, settle, emitted } = await fixture(t)
        await start(0)
        for (const x of [16, 32, 48, 64]) move(x)
        frames(delay)
        await end(64)
        await settle()
        assert.deepEqual(emitted('drag-end'), [21])
        const changes = emitted('change')
        assert.equal(changes.length, 1)
        assert.ok(changes[0] >= min && changes[0] <= max)
    })
}

for (const missing of [false, true]) {
    test(`松手${missing ? '缺少末帧触点' : '带有末帧触点'}，量测晚到 96ms 不影响惯性`, async t => {
        const { state, start, move, frames, end, settle, emitted } = await fixture(t)
        const delayed = Promise.withResolvers()
        state.rail.value.getBoundingClientRectAsync = () => delayed.promise
        await start(0)
        for (const x of [16, 32, 48, 64]) move(x)
        if (missing) state.touchEnd({ touches: [], changedTouches: [] }, false)
        else await end(64)
        frames(6)
        delayed.resolve({ left: 0, top: 0, width: 300, height: 4 })
        await flush()
        await settle()
        assert.deepEqual(emitted('drag-end'), [21])
        const changes = emitted('change')
        assert.equal(changes.length, 1)
        assert.ok(changes[0] >= 48 && changes[0] <= 50)
    })
}

test('快甩后 4ms 内回拉 6px 松手，不沿原方向继续滑行', async t => {
    const { start, move, end, settle, emitted } = await fixture(t)
    await start(0)
    for (const x of [24, 48, 72, 96]) move(x)
    t.mock.timers.tick(4)
    await end(90)
    await settle()
    assert.deepEqual(emitted('drag-end'), [30])
    assert.deepEqual(emitted('change'), [30])
})

test('松手前多收到一帧不足 1px 的抖动，惯性仍按最后的有效移动计算', async t => {
    const { state, touch, start, move, end, settle, emitted } = await fixture(t)
    await start(0)
    for (const x of [24, 48, 72, 96]) move(x)
    t.mock.timers.tick(8)
    state.touchMove(touch(95.99))
    await end(95.99)
    await settle()
    assert.deepEqual(emitted('drag-end'), [32])
    assert.ok(emitted('change')[0] > 70)
})

test('轻甩达到 0.13px/ms 也能顺势滑入相邻刻度', async t => {
    const { start, move, end, settle, emitted } = await fixture(t)
    await start(0)
    for (let i = 1; i <= 12; i++) move(i * 2.08)
    await end(24.96)
    await settle()
    assert.deepEqual(emitted('drag-end'), [8])
    assert.deepEqual(emitted('change'), [9])
})

test('慢拖接近下一刻度的取值边界，立即松手也不会滑过界', async t => {
    const { start, move, end, settle, emitted } = await fixture(t)
    await start(0)
    // 每步 3px。第 8 格和第 9 格的分界在 25.5px，停在分界前 0.06px。
    for (let i = 1; i <= 24; i++) move(i * 1.06)
    const updates = emitted('update:modelValue')
    await end(25.44)
    await settle()
    assert.deepEqual(emitted('update:modelValue'), updates)
    assert.deepEqual(emitted('change'), [8])
})

test('滑块惯性期间重新按住把手，旧动画不再更新数值', async t => {
    const { state, start, frames, end, fling, settle, emitted } = await fixture(t)
    await fling()
    frames(2)
    const x = state.ratios.value[0] * state.length.value
    assert.ok(x > 96 && x < 300)
    await start(x)
    const held = emitted('update:modelValue')
    frames(24)
    assert.equal(state.active.value, 0)
    await end(x)
    await settle()
    assert.deepEqual(emitted('update:modelValue'), held)
})

test('音量示例开关轨内数值能恢复百分比格式，始终保留端点拉伸和松手惯性', async t => {
    const { state, input, start, move, end, frames, settle } = await fixture(t, {
        modelValue: 60, valueFormatter: v => v + '%'
    })
    for (const enabled of [true, false, true]) {
        input.showValue = enabled
        await flush()
        await start(180)
        frames(12)
        assert.equal(state.readouts.value[0]?.text, enabled ? '60%' : undefined)
        move(360)
        assert.ok(state.stretch.value > 0)
        state.cancel()
        await flush()

        await start(180)
        move(156)
        move(132)
        await end(132)
        frames(4)
        assert.ok(state.values.value[0] < 44)
        // 父级保留 60，确保下一轮在同一把手位置验证。
        await settle()
        assert.deepEqual(state.values.value, [60])
    }
})

test('快速拖动后停稳再松手，提交停留值且不再滑行', async t => {
    const { fling, settle, emitted } = await fixture(t)
    await fling(6)
    const updates = emitted('update:modelValue')
    await settle()
    assert.deepEqual(emitted('update:modelValue'), updates)
    assert.deepEqual(emitted('drag-end'), [32])
    assert.deepEqual(emitted('change'), [32])
})

test('倍速滑块快速甩动时惯性最多多走一档', async t => {
    const { fling, settle, emitted } = await fixture(t, { min: 0.5, max: 2, step: 0.25 })
    await fling()
    assert.deepEqual(emitted('drag-end'), [1])
    await settle()
    const changes = emitted('change')
    assert.equal(changes.length, 1)
    assert.ok(changes[0] === 1 || changes[0] === 1.25)
})

test('快速撞到上限时立即向内拖，手指无需先消耗不可见的越界距离', async t => {
    const { start, move, end, frames, state } = await fixture(t, {}, 160)
    await start(0)
    move(60)
    move(120)
    await end(120)
    frames(3)
    assert.equal(state.values.value[0], 100)
    const extra = state.stretch.value
    assert.ok(extra > 8 && extra <= state.limit.value)
    await start(160 + extra)
    move(30)
    assert.equal(state.stretch.value, 0)
    assert.ok(Math.abs(state.points.value[0] - 30) < 0.001)
})

test('拉伸后折返，在轨道外或恰好到端点时松手均不会反向滑行', async t => {
    const { state, start, move, end, settle, emitted } = await fixture(t)
    for (const extra of [30, 0]) {
        await start(0)
        for (const x of [150, 330, 390, 300 + extra]) move(x)
        await end(300 + extra)
        await settle(() => assert.equal(state.values.value[0], 100))
        await start(300)
        for (const x of [150, -30, -90, -extra]) move(x)
        await end(-extra)
        await settle(() => assert.equal(state.values.value[0], 0))
    }
    assert.deepEqual(emitted('change'), [100, 0, 100, 0])
})

test('惯性期间禁用，父级未接受的候选值和在途动画一起撤销', async t => {
    const { input, state, frames, fling, settle, emitted } = await fixture(t, { modelValue: 0 })
    await fling()
    frames(3)
    assert.ok(state.values.value[0] > 32)
    input.disabled = true
    await flush()
    input.disabled = false
    await settle()
    assert.equal(state.values.value[0], 0)
    assert.equal(state.press.value, 0)
    assert.deepEqual(emitted('change'), [])
})

test('按压展开后把手与轨道同心，拉伸时两端和两侧都保留 2px', () => {
    for (const [thumb, normal] of [[20, 3], [24, 4], [28, 5]]) {
        for (const circle of [false, true]) for (const track of [normal, 44]) {
            for (const stretch of [-24, -11, 0, 11, 24]) {
                const { short, long, breadth, start, end } = sliderShape(thumb, circle, track, 1, stretch, 24)
                // 把手中心随受力端外移，计算间隙时扣除该端的额外行程。
                const gaps = [(breadth - short) / 2, start + Math.min(0, stretch) - long / 2,
                    end - Math.max(0, stretch) - long / 2]
                assert.ok(long >= short && gaps.every(gap => Math.abs(gap - 2) < 1e-6),
                    JSON.stringify({ thumb, circle, track, stretch, long, short, gaps }))
            }
        }
    }
})

for (const [name, props, origin] of [['横向', {}, 0], ['反向', { reverse: true }, 300], ['竖向', { vertical: true }, 300]]) {
    test(name + '进度包住把手，前 8% 按连续行程淡入，白色把手保持不透明', async t => {
        const { state, start, frames, move, end, settle } = await fixture(t, { ...props, step: 10 })
        const { vertical } = props
        const size = vertical ? 'height' : 'width'
        const cross = vertical ? 'width' : 'height'
        await start(origin)
        frames(12)
        assert.equal(state.meterStyle.value[cross], '28px')
        assert.equal(state.thumbStyle.value[size], '36px')
        assert.equal(state.thumbStyle.value[cross], '24px')
        // 步长为 10，拖至 4% 时模型仍为 0，进度应已半透明。
        for (const [distance, opacity] of [[0, 0], [12, 0.5], [24, 1], [300, 1]]) {
            move(origin ? 300 - distance : distance)
            const fill = state.fillStyle.value
            const actual = fill ? fill.opacity ?? 1 : 0
            assert.ok(Math.abs(actual - opacity) < 1e-6, `${distance}px 处透明度为 ${actual}，预期 ${opacity}`)
            assert.equal(state.thumbStyle.value.backgroundColor, '#ffffff')
            assert.equal(state.thumbStyle.value.opacity ?? 1, 1)
            if (!distance) continue
            // 两端各补 20px，整条胶囊只平移剩余行程，前缘始终在把手外侧 2px。
            assert.equal(fill[size], '100%')
            const offset = origin ? 300 - distance : distance - 300
            assert.equal(fill.transform, `translate${vertical ? 'Y' : 'X'}(${offset}px)`)
        }
        move(150)
        frames(6)
        await end(150)
        await settle()
        assert.equal(state.meterStyle.value[cross], '4px')
        assert.equal(state.fillStyle.value[size], '50%')
    })
}

for (const vertical of [false, true]) {
    test('Android ' + (vertical ? '竖向' : '横向') + '松手收起到静止时把手与色条保持同一定位方式', async t => {
        const { state, input, start, frames, move, end, settle, emitted } = await fixture(t,
            { vertical, modelValue: 50 }, 300, new Set(['APP', 'APP-ANDROID']))
        await start(150)
        move(75)
        input.modelValue = vertical ? 75 : 25
        await flush()
        frames(12)
        const axis = vertical ? 'top' : 'left'
        const size = vertical ? 'height' : 'width'
        const handle = state.thumbs.value[0].style
        const fillStart = state.fillStyle.value[axis]
        await end(75)
        // 布局和平移可能分帧生效。固定布局原点，色条的位移只随两端圆头收缩。
        await settle(() => {
            assert.deepEqual(state.thumbs.value[0].style, handle)
            const fill = state.fillStyle.value
            assert.equal(fill[axis], fillStart)
            assert.equal(fill[size], '100%')
            const caps = state.shape.value.start + state.shape.value.end
            const offset = parseFloat(fill.transform.split('(')[1])
            assert.ok(Math.abs(offset - (vertical ? 75 : 75 + caps)) < 1e-6)
        })
        assert.equal(state.moving.value, false)
        assert.deepEqual(emitted('change'), [input.modelValue])
        // 静止时改变行程，仍按同一比例对齐把手和色条。
        state.rail.value = { getBoundingClientRectAsync: async () => ({
            left: 0, top: 0, width: vertical ? 4 : 200, height: vertical ? 200 : 4
        }) }
        await flush()
        const thumb = state.thumbs.value[0].style
        assert.equal(thumb[axis], '0%')
        assert.equal(thumb.transform, vertical ? 'translate(-22px, 28px)' : 'translate(28px, -22px)')
        assert.equal(state.fillStyle.value[axis], vertical ? '0%' : '-100%')
        assert.equal(state.fillStyle.value.transform, vertical ? 'translateY(50px)' : 'translateX(50px)')
    })
}

test('Android 区间点选到静止，两侧留白和把手位置一起更新', async t => {
    const { state, start, end, settle, emitted } = await fixture(t,
        { mode: 'range' }, 300, new Set(['APP', 'APP-ANDROID']))
    await start(120)
    await end(120)
    assert.equal(state.moving.value, true)
    await settle(() => {
        const [left, right] = state.thumbs.value.map(thumb => thumb.style.left)
        assert.equal(state.fillStyle.value.left, left)
        assert.equal(right, '300px')
        assert.equal(state.fillStyle.value.right, '0px')
    })
    assert.equal(state.moving.value, false)
    assert.equal(state.fillStyle.value.left, '120px')
    assert.deepEqual(emitted('change'), [[40, 100]])
})

for (const vertical of [false, true]) {
    test('Android ' + (vertical ? '纵向' : '横向') + '区间拖动、交叉和越界时，固定端不依赖活动端的宽高或平移', async t => {
        const { state, input, start, move, end, frames, emitted, settle } = await fixture(t, {
            mode: 'range', vertical, reverse: vertical, modelValue: [25, 75], thumbShape: 'circle'
        }, 300, new Set(['APP', 'APP-ANDROID']))
        const [head, tail, size] = vertical ? ['top', 'bottom', 'height'] : ['left', 'right', 'width']
        const offsets = state.thumbs.value.map(thumb => thumb.style.transform)
        const check = () => {
            const fill = state.fillStyle.value
            const thumbs = state.thumbs.value.map(thumb => thumb.style)
            assert.deepEqual(thumbs.map(style => style.transform), offsets)
            assert.equal(thumbs[1][head], '225px')
            assert.equal(fill.transform, undefined)
            assert.equal(fill[size], undefined)
            const [low, high] = thumbs.map(style => parseFloat(style[head])).sort((a, b) => a - b)
            const { start, end, long } = state.shape.value
            const inset = long / 2 + 2
            assert.ok(Math.abs(low - (parseFloat(fill[head]) - start) - inset) < 1e-6)
            assert.ok(Math.abs(300 + end - parseFloat(fill[tail]) - high - inset) < 1e-6)
        }
        await start(75)
        frames(12)
        for (const x of [107.5, 184, 225, 260, 335, 141, -30]) {
            move(x)
            input.modelValue = emitted('update:modelValue').at(-1)
            await flush()
            check()
            if (x === 225) assert.equal(state.fillStyle.value.opacity, 0)
        }
        await end(-30)
        await settle()
        assert.deepEqual(emitted('change'), [[0, 75]])
    })
}

test('双把手跨过重合点时按区间长度淡入，两侧各留 20px 包住把手', async t => {
    const { state, start, frames, move } = await fixture(t, { mode: 'range', modelValue: [50, 50] })
    await start(150)
    frames(12)
    for (const x of [162, 150, 138]) {
        move(x)
        const fill = state.fillStyle.value
        if (x === 150) assert.ok(fill == null || fill.opacity === 0)
        else {
            assert.ok(Math.abs(fill.opacity - 0.5) < 1e-6)
            assert.ok(fill.width.endsWith('px') && Math.abs(parseFloat(fill.width) - 52) < 1e-6)
            assert.equal(fill.transform, `translateX(${Math.min(x, 150)}px)`)
        }
    }
})

const gradient = 'linear-gradient(to right, blue, purple)'
for (const vertical of [false, true]) {
    test('iOS ' + (vertical ? '竖向' : '横向') + '渐变按下和收起时原图尺寸稳定，缩放后始终覆盖进度', async t => {
        const length = 300.375
        const { state, start, frames, end, settle } = await fixture(t, {
            vertical, color: gradient, trackSize: 8, trackColor: '#D9D4F8', modelValue: 69
        }, length)
        const { width, height, backgroundImage } = state.gradientStyle.value
        const origin = state.points.value[0]
        const idle = state.fillStyle.value
        const check = () => {
            const paint = state.gradientStyle.value
            assert.deepEqual([paint.width, paint.height, paint.backgroundImage], [width, height, backgroundImage])
            const [, x, y] = paint.transform.match(/^scale\(([^,]+),\s*([^)]+)\)$/)
            const w = parseFloat(width) * Number(x)
            const h = parseFloat(height) * Number(y)
            const meter = state.meterStyle.value
            const fill = state.fillStyle.value
            const from = vertical ? 'top' : 'left'
            const to = vertical ? 'bottom' : 'right'
            const painted = length - parseFloat(meter[from]) - parseFloat(meter[to]) - parseFloat(fill[from]) - parseFloat(fill[to])
            assert.ok(Math.abs((vertical ? h : w) - painted - 1) < 1e-6)
            const breadth = parseFloat(meter[vertical ? 'width' : 'height'])
            const crossStart = parseFloat(fill[vertical ? 'left' : 'top'])
            const crossEnd = parseFloat(fill[vertical ? 'right' : 'bottom'])
            assert.ok(crossStart <= -0.5 && crossEnd <= -0.5)
            assert.ok((vertical ? w : h) >= breadth - crossStart - crossEnd + 0.99)
            assert.equal(fill.opacity, 1)
            // 只在未选侧和内圆头背后绘制浅底，分数像素取整也无法在进度中间露出底轨。
            assert.equal(meter.backgroundColor, 'transparent')
            const [tail] = state.trackTails.value
            assert.equal(state.trackTails.value.length, 1)
            assert.equal(tail.side, vertical ? 'start' : 'end')
            assert.equal(tail.style[vertical ? from : to], '0px')
            assert.equal(tail.style.backgroundColor, state.colors.value.track)
            const overlap = parseFloat(tail.style[vertical ? 'height' : 'width']) - length * 0.31
            assert.ok(overlap >= breadth / 2 && overlap <= breadth / 2 + 1)
        }
        check()
        await start(origin)
        assert.deepEqual(state.fillStyle.value, idle)
        frames(12, check)
        await end(origin)
        frames(3, check)
        await start(origin)
        frames(8, check)
        await end(origin)
        await settle(check)
        assert.deepEqual(state.fillStyle.value, idle)
    })
}

test('iOS 渐变从零起拖时已有透明色层，收起后仍保留', async t => {
    const { state, start, frames, end, settle } = await fixture(t, { color: gradient })
    assert.equal(state.fillStyle.value.opacity, 0)
    const idle = state.gradientStyle.value
    await start(0)
    frames(12, () => assert.equal(state.fillStyle.value.opacity, 0))
    await end(0)
    await settle()
    assert.equal(state.fillStyle.value.opacity, 0)
    assert.deepEqual(state.gradientStyle.value, idle)
})

for (const vertical of [false, true]) for (const reverse of [false, true]) {
    const name = (vertical ? '竖向' : '横向') + (reverse ? '反向' : '')
    test(name + '渐变在满格拉伸和收起期间紧贴轨道，数值提前取整时仍保留未选段', async t => {
        const length = 300.375
        const { state, start, frames, move, end, settle } = await fixture(t, {
            vertical, reverse, color: gradient, trackColor: '#D9D4F8', trackSize: 8, step: 10
        }, length)
        const flipped = vertical !== reverse
        const pos = ratio => (flipped ? 1 - ratio : ratio) * length
        const [from, to] = vertical ? ['top', 'bottom'] : ['left', 'right']
        const [anchor, free] = flipped ? [to, from] : [from, to]
        await start(pos(0))
        frames(12)
        move(pos(0.5))
        const half = state.fillStyle.value
        assert.equal(half[anchor], '0px')
        assert.equal(parseFloat(half[free]), length / 2)
        assert.equal(half.borderTopLeftRadius, flipped ? '14px' : '0px')
        assert.equal(half.borderBottomRightRadius, flipped ? '0px' : '14px')
        assert.equal(half.backgroundColor, undefined)
        move(pos(0.98))
        assert.equal(state.values.value[0], 100)
        assert.equal(state.meterStyle.value.backgroundColor, 'transparent')
        assert.deepEqual(state.trackTails.value.map(item => item.side), [flipped ? 'start' : 'end'])
        assert.ok(parseFloat(state.fillStyle.value[free]) > 0)

        function covered() {
            const fill = state.fillStyle.value
            for (const edge of [from, to]) assert.equal(parseFloat(fill[edge]), 0)
            assert.deepEqual(state.trackTails.value, [])
            for (const corner of ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'])
                assert.equal(fill['border' + corner + 'Radius'], '0px')
            assert.equal(state.meterStyle.value.backgroundColor, 'transparent')
            assert.equal(fill.opacity, 1)
        }
        for (const ratio of [1, 1.01, 1.1, 1.25, 1.05]) {
            move(pos(ratio))
            covered()
        }
        assert.ok(Math.abs(state.stretch.value) > 0)
        await end(pos(1.05))
        await settle(covered)
        assert.equal(state.press.value, 0)
    })
}

test('渐变区间交叉后保留两侧圆头，到边只保留内侧圆头', async t => {
    const { state, start, frames, move } = await fixture(t, { mode: 'range', modelValue: [25, 50], color: gradient })
    await start(150)
    frames(12)
    move(30)
    const inner = state.fillStyle.value
    assert.equal(inner.left, '30px')
    assert.equal(inner.right, '225px')
    assert.equal(inner.borderTopLeftRadius, '14px')
    assert.equal(inner.borderTopRightRadius, '14px')
    assert.deepEqual(state.trackTails.value.map(item => item.side), ['start', 'end'])
    move(-35)
    const edge = state.fillStyle.value
    assert.equal(edge.left, '0px')
    assert.equal(edge.right, '225px')
    assert.equal(edge.borderBottomLeftRadius, '0px')
    assert.equal(parseFloat(edge.borderBottomRightRadius), state.shape.value.breadth / 2)
    assert.equal(state.meterStyle.value.backgroundColor, 'transparent')
    assert.deepEqual(state.trackTails.value.map(item => item.side), ['end'])
    move(68)
    assert.ok(state.fillStyle.value.opacity > 0 && state.fillStyle.value.opacity < 1)
    assert.equal(state.meterStyle.value.backgroundColor, state.colors.value.track)
    assert.deepEqual(state.trackTails.value, [])
})

test('轨道逐渐展开和收起，松手收起稍慢，原地按压不提交数值', async t => {
    const { state, start, frames, end, events } = await fixture(t, { modelValue: 69 })
    await start(207)
    frames(9)
    assert.ok(state.press.value < 1 && state.press.value > 0.95)
    frames(1)
    assert.equal(state.press.value, 1)
    await end(207)
    frames(11)
    assert.ok(state.press.value > 0 && state.press.value < 0.05)
    frames(1)
    assert.equal(state.press.value, 0)
    assert.deepEqual(events, [])
})

test('把手插槽从按下就能跟随形变，松手渐隐时另一颗把手保持静止', async t => {
    const { state, start, frames, end, events } = await fixture(t, {
        modelValue: [20, 80], mode: 'range', thumbColor: '#336699'
    })
    const progress = () => state.thumbs.value.map(thumb => thumb.press)
    assert.deepEqual(progress(), [0, 0])
    assert.equal(state.thumbStyle.value.backgroundColor, '#336699')
    await start(240)
    frames(5)
    assert.ok(state.press.value > 0 && state.press.value < 1)
    assert.deepEqual(progress(), [0, state.press.value])
    assert.equal(state.thumbs.value[1].dragging, false)
    frames(5)
    assert.deepEqual(progress(), [0, 1])
    await end(240)
    frames(5)
    assert.ok(state.press.value > 0 && state.press.value < 1)
    assert.deepEqual(progress(), [0, state.press.value])
    frames(7)
    assert.deepEqual(progress(), [0, 0])
    assert.deepEqual(events, [])
})

test('按下只展开可见轨道和把手，分隔缝变成圆点，格式化数值自动让开把手', async t => {
    const { state, start, frames, move, end, settle, input } = await fixture(t, {
        modelValue: 50, step: 10, showStops: true, valueFormatter: v => v + '%'
    })
    const original = state.railStyle.value
    assert.equal(state.thumbStyle.value.height, '24px')
    assert.deepEqual(state.readouts.value, [])
    assert.equal(state.stops.value[0].style.borderRadius, '0px')
    await start(150)
    frames(12)
    assert.equal(state.railStyle.value, original)
    assert.equal(state.points.value[0], 150)
    assert.equal(state.meterStyle.value.height, '28px')
    assert.equal(state.thumbStyle.value.height, '24px')
    assert.equal(state.thumbStyle.value.width, '36px')
    assert.equal(state.stops.value[0].style.borderRadius, '2px')
    assert.equal(state.readouts.value[0].text, '50%')
    assert.ok(state.readouts.value[0].at < 100)
    await flush()
    move(-45)
    await flush()
    frames(12)
    assert.ok(state.readouts.value[0].at > 200)
    assert.equal(state.readouts.value[0].text, '0%')
    assert.ok(parseFloat(state.meterStyle.value.height) < 28)
    assert.ok(parseFloat(state.thumbStyle.value.height) < 24)
    assert.equal(state.meterStyle.value.right, '-20px')
    input.modelValue = 0
    input.showValue = false
    await flush()
    assert.deepEqual(state.readouts.value, [])
    await end(-45)
    await settle()
    assert.equal(state.meterStyle.value.height, '4px')
})

test('轨内数字同步穿越两端，未到六成前停下会定格，折返时原路返回', async t => {
    const { state, start, frames, move } = await fixture(t, {
        modelValue: 60, step: 5, showStops: true, valueFormatter: v => v + '%'
    })
    const stop = value => state.stops.value.find(item => item.value === value).style.opacity
    const labels = () => state.readouts.value
    await start(180)
    frames(12)
    await flush()
    assert.deepEqual(labels().map(item => item.side), ['start'])
    assert.equal(stop(5), 0)
    assert.ok(stop(95) > 0)
    move(42)
    const partial = labels()
    assert.equal(partial.length, 2)
    move(31)
    const [a, b] = labels()
    assert.equal(a.text, '10%')
    assert.equal(a.text, b.text)
    assert.ok(a.at < partial[0].at && b.at < partial[1].at)
    assert.equal(b.at - a.at, 340)
    assert.equal(a.glyphs[0].style.color, valueInk(state.colors.value.onFill, 1).color)
    assert.notEqual(b.glyphs[0].style.color, b.glyphs[2].style.color)
    assert.equal(b.glyphs[2].style.color, valueInk(state.colors.value.onTrack, 1).color)
    for (const item of [a, b]) assert.equal(item.style.opacity, 1)
    frames(20)
    assert.deepEqual(labels(), [a, b])
    move(42)
    assert.deepEqual(labels(), partial)
    move(90)
    assert.deepEqual(labels().map(item => item.side), ['start'])
    assert.equal(labels()[0].style.opacity, 1)
    move(0)
    assert.deepEqual(labels().map(item => item.side), ['end'])
    assert.equal(stop(95), 0)
    assert.ok(stop(5) > 0)
    move(150)
    assert.equal(labels()[0].side, 'end')
    move(269)
    assert.deepEqual(labels().map(item => item.at), [a.at, b.at])
    move(300)
    assert.deepEqual(labels().map(item => item.side), ['start'])
    move(150)
    assert.equal(labels()[0].side, 'start')
})

test('两端数字在管口逐渐虚化和恢复，折返时沿原曲线变化，重新归位后清除阴影', async t => {
    const { state, start, frames, move } = await fixture(t, { modelValue: 60, valueFormatter: () => '88%' })
    await start(180)
    frames(12)
    await flush()
    const labels = () => state.readouts.value
    const radius = item => {
        const { textShadow } = item.glyphs[1].style
        return textShadow === 'none' ? 0 : parseFloat(textShadow.split(' ')[2])
    }
    const clear = color => {
        assert.equal(labels().length, 1)
        assert.equal(labels()[0].glyphs[0].style.textShadow, 'none')
        assert.equal(labels()[0].glyphs[0].style.color, color)
    }
    clear(state.colors.value.onFill)
    const sample = x => {
        move(x)
        assert.equal(labels().length, 2)
        return labels().map(radius)
    }
    const early = sample(47)
    assert.equal(early[1], 5)
    const first = sample(35)
    const middle = sample(31)
    const last = sample(27)
    assert.ok(early[0] < first[0] && first[0] < middle[0] && middle[0] <= last[0])
    assert.ok(early[1] >= first[1] && first[1] >= middle[1] && middle[1] > last[1])
    frames(12)
    assert.deepEqual(labels().map(radius), last)
    assert.deepEqual(sample(31), middle)
    assert.deepEqual(sample(35), first)
    assert.deepEqual(sample(47), early)
    move(75)
    clear(state.colors.value.onFill)
    sample(27)
    move(0)
    clear(state.colors.value.onTrack)
    assert.deepEqual(sample(265), last)
    move(300)
    clear(state.colors.value.onFill)
})

test('穿越途中关闭轨内数值或取消手势时两端同时清空，重新按下选择可用端', async t => {
    const { state, start, frames, move, input } = await fixture(t, {
        modelValue: 60, valueFormatter: v => v + '%'
    })
    await start(180)
    frames(12)
    await flush()
    move(35)
    assert.equal(state.readouts.value.length, 2)
    input.showValue = false
    await flush()
    assert.deepEqual(state.readouts.value, [])
    input.showValue = true
    await flush()
    assert.deepEqual(state.readouts.value.map(item => item.side), ['end'])
    move(265)
    assert.equal(state.readouts.value.length, 2)
    state.cancel()
    await flush()
    frames(12)
    assert.deepEqual(state.readouts.value, [])
    await start(180)
    frames(12)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['start'])
})

test('小数步长穿越时从 0.75× 切到 0.5×，两端数字保持同向位移', async t => {
    const { state, start, frames, move } = await fixture(t, {
        min: 0.5, max: 2, step: 0.25, modelValue: 1.25, valueFormatter: v => v + '×'
    }, 280)
    await start(140)
    frames(12)
    await flush()
    move(24)
    const before = state.readouts.value
    move(23)
    const after = state.readouts.value
    assert.equal(before.length, 2)
    assert.equal(after.length, 2)
    for (const [i, item] of after.entries()) {
        assert.equal(before[i].text, '0.75×')
        assert.equal(item.text, '0.5×')
        assert.ok(item.at < before[i].at)
        assert.equal(item.span, before[i].span)
    }
})

test('小数滑过整数和负号时，轨道两端的数值不会因为位数变化反向跳动', async t => {
    const { state, start, frames, move, input } = await fixture(t, { modelValue: 60, step: 0.1 })
    for (const [min, step, positions] of [
        [0, 0.1, [30.3, 30, 29.7]], [-10, 0.1, [30.3, 30, 29.7]],
        [0, 0.15, [31.95, 31.5, 31.05, 30.6]]
    ]) {
        input.min = min
        input.max = min + 100
        input.step = step
        await flush()
        await start(state.points.value[0])
        frames(12)
        await flush()
        let previous
        for (const x of positions) {
            move(x)
            const labels = state.readouts.value
            assert.equal(labels.length, 2)
            for (const [i, label] of labels.entries()) {
                if (!previous) continue
                assert.equal(label.span, previous[i].span)
                assert.ok(label.at < previous[i].at)
            }
            previous = labels
        }
        state.cancel()
        await flush()
    }
})

test('中段半像素跟手，回传同一档位只移动把手和填充，跨档才更新读数与刻度', async t => {
    const { state, start, frames, move, input, emitted } = await fixture(t, {
        modelValue: 50, motionDriver: 'script', step: 10, showStops: true
    })
    await start(150)
    frames(12)
    await flush()
    let rows = state.readoutRows.value, stops = state.stops.value, fill = state.fillStyle.value
    for (let i = 0; i < 120; i++) {
        const x = 158 + i / 2
        move(x)
        input.modelValue = state.values.value[0]
        await flush()
        assert.ok(Math.abs(state.points.value[0] - x) < 1e-6)
        assert.notEqual(state.fillStyle.value, fill)
        const changed = rows[0].text !== String(input.modelValue)
        assert.equal(state.readoutRows.value !== rows, changed)
        assert.equal(state.stops.value !== stops, changed)
        rows = state.readoutRows.value
        stops = state.stops.value
        fill = state.fillStyle.value
    }
    assert.deepEqual(emitted('update:modelValue'), [60, 70])
})

test('跨档后文案不变复用字位，换文案和进入边缘仍立即更新', async t => {
    const { state, start, frames, move, input } = await fixture(t, {
        modelValue: 50, motionDriver: 'script', valueFormatter: () => '静音'
    })
    await start(150)
    frames(12)
    await flush()
    const rows = state.readoutRows.value
    move(120)
    assert.equal(state.values.value[0], 40)
    assert.equal(state.readoutRows.value, rows)
    input.valueFormatter = () => '耳机'
    await flush()
    assert.equal(state.readoutRows.value[0].text, '耳机')
    const x = state.placement.value.travel - 8
    move(x)
    assert.equal(state.readoutRows.value.length, 2)
    const pushed = state.readoutRows.value[0].at
    move(x - 0.5)
    assert.ok(state.readoutRows.value[0].at < pushed)
})

test('拖过单个刻度时标记同步高亮，复用定位和其余刻度样式，关闭后移除', async t => {
    const { state, start, frames, move, input } = await fixture(t, {
        modelValue: 50, showStops: true, step: 2, showValue: false,
        marks: [{ value: 50 }, { value: 52 }, { value: 54 }]
    })
    await start(150)
    frames(12)
    const original = state.stops.value
    const marks = state.marks.value, field = state.fieldStyle.value
    assert.equal(original.length, 49)
    assert.deepEqual(marks.map(mark => mark.active), [true, false, false])
    move(156)
    assert.deepEqual(state.marks.value.map(mark => mark.active), [true, true, false])
    assert.equal(state.fieldStyle.value, field)
    for (const [i, mark] of state.marks.value.entries()) assert.equal(mark.style, marks[i].style)
    for (const [i, item] of state.stops.value.entries()) {
        if (item.value === 52) assert.notEqual(item.style.opacity, original[i].style.opacity)
        else assert.equal(item.style, original[i].style)
    }
    input.showStops = false
    input.marks = [{ value: 120 }]
    await flush()
    assert.deepEqual(state.stops.value, [])
    assert.deepEqual(state.marks.value, [])
    assert.equal(state.fieldStyle.value.marginBottom, '0px')
})

test('另一端空闲时区间也可穿越，另一端被占用时退到两把手之间', async t => {
    const { state, start, frames, move, input } = await fixture(t, { mode: 'range', modelValue: [40, 75] })
    await start(120)
    frames(12)
    await flush()
    move(24)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['start', 'end'])
    move(0)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['end'])
    state.cancel()
    await flush()
    input.modelValue = [40, 100]
    await flush()
    await start(120)
    frames(12)
    await flush()
    move(24)
    await flush()
    frames(12)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['middle'])
    assert.equal(state.readouts.value[0].at, 162)
    assert.equal(state.readouts.value[0].glyphs[0].style.textShadow, 'none')
})

test('双把手间的数值跟随中点平移，只有移向端部才淡出', async t => {
    const { state, start, frames, move } = await fixture(t, { mode: 'range', modelValue: [0, 100] })
    await start(0)
    frames(12)
    await flush()
    move(18)
    await flush()
    frames(3)
    assert.equal(state.readouts.value[0].at, 159)
    assert.equal(state.valueOpacity.value, 1)
    move(80)
    await flush()
    frames(2)
    assert.equal(state.readouts.value[0].at, 190)
    assert.ok(state.valueOpacity.value < 1)
    frames(10)
    assert.ok(state.readouts.value[0].at < 50)
    assert.equal(state.valueOpacity.value, 1)
})

test('竖向反转滑块按住时圆形变扁，数值在轨内，拖向底端时只向下延伸', async t => {
    const { state, start, frames, move } = await fixture(t, {
        vertical: true, reverse: true, thumbShape: 'circle', size: 'small'
    }, 124)
    await start(0)
    frames(12, () => {
        const label = state.readouts.value[0]
        if (!label) return
        const cross = label.style.transform === 'rotate(0deg)' ? label.style.width : label.style.height
        assert.ok(parseFloat(cross) <= state.shape.value.breadth)
    })
    assert.equal(state.thumbStyle.value.height, '26px')
    assert.equal(parseFloat(state.meterStyle.value.width) - parseFloat(state.thumbStyle.value.width), 4)
    assert.ok(state.readouts.value[0].at > 62)
    const top = state.meterStyle.value.top
    await flush()
    move(104)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['start', 'end'])
    const [topPart, bottomPart] = state.readouts.value
    assert.equal(bottomPart.at - topPart.at, 154)
    assert.equal(topPart.style.transform, 'rotate(-90deg)')
    const scales = item => item.glyphs.map(g => Number(g.style.transform.slice(6, -1).split(',')[1]))
    // 旋转 -90° 后右端朝上，上方管口压缩后一个字，下方管口压缩前一个字。
    assert.ok(scales(topPart)[0] > scales(topPart)[1])
    assert.ok(scales(bottomPart)[0] < scales(bottomPart)[1])
    for (const item of [topPart, bottomPart]) assert.notEqual(item.glyphs[0].style.textShadow, 'none')
    move(168)
    await flush()
    frames(12)
    assert.deepEqual(state.readouts.value.map(item => item.side), ['start'])
    assert.ok(state.stretch.value > 0)
    assert.equal(state.meterStyle.value.top, top)
    assert.equal(state.readouts.value[0].text, '100')
    assert.ok(state.readouts.value[0].at < 62)
})

test('双把手甩动交叉时只操作原来那一颗，两端被占用时数值显示在区间里', async t => {
    const { state, start, input, move, end, frames, emitted } = await fixture(t, { mode: 'range', modelValue: [0, 100] })
    await start(0)
    frames(10)
    assert.equal(state.readouts.value[0].text, '0')
    assert.equal(state.readouts.value[0].at, 150)
    assert.equal(state.fillStyle.value.width, '340px')
    assert.equal(state.fillStyle.value.transform, 'translateX(0px)')
    await end(0)
    frames(12)
    input.modelValue = [0, 40]
    await flush()
    await start(0)
    for (const x of [24, 48, 72, 96]) {
        move(x)
        input.modelValue = emitted('update:modelValue').at(-1)
        await flush()
    }
    await end(96)
    for (let i = 0; i < 45; i++) {
        frames(1)
        input.modelValue = emitted('update:modelValue').at(-1)
        await flush()
        assert.equal(state.values.value[1], 40)
    }
    const [a, b] = emitted('change')[0]
    assert.deepEqual(emitted('change'), [[a, b]])
    assert.ok(a === 40 && b > 40)
    assert.deepEqual(state.values.value, [b, a])
})

test('快甩到端点后轨道继续卸力，数值只到达一次最大值，复原全程不往回走', async t => {
    const { state, start, move, end, settle, emitted } = await fixture(t)
    await start(0)
    for (const x of [46, 92, 138, 184]) move(x)
    await end(184)
    let touched = false, peak = 0
    await settle(() => {
        if (state.values.value[0] === 100) touched = true
        if (touched) assert.equal(state.values.value[0], 100)
        assert.ok(state.stretch.value >= 0)
        peak = Math.max(peak, state.stretch.value)
    })
    assert.ok(peak > 0 && peak <= state.limit.value)
    assert.equal(state.stretch.value, 0)
    assert.equal(state.press.value, 0)
    assert.equal(emitted('update:modelValue').filter(v => v === 100).length, 1)
    assert.deepEqual(emitted('change'), [100])
})

for (const [name, x, delay, direction] of [
    ['抬手轻微回移保留甩动方向', 97.4, 1, 1],
    ['停住后抬手轻微回移不重启惯性', 97.4, 7, 0],
    ['松手时真正反向甩动仍可向回滑行', 81, 1, -1]
]) {
    test(name, async t => {
        const { state, start, move, frames, end, settle, emitted } = await fixture(t)
        await start(0)
        // 97.6 与 97.4 分别落在两格，最后 0.2px 应影响取值，但不应反转惯性。
        for (const point of [24, 48, 72, 97.6]) move(point)
        frames(delay)
        await end(x)
        const released = Math.round(x / 3)
        assert.deepEqual(emitted('drag-end'), [released])
        await settle()
        assert.equal(Math.sign(state.values.value[0] - released), direction)
    })
}

test('重新抓住拉伸中的把手能接管形变，切换只读时中止松手后的卸力', async t => {
    const { state, start, frames, move, end, input, settle, emitted } = await fixture(t)
    await start(0)
    frames(12)
    move(-90)
    await end(-90)
    frames(2)
    const edge = state.stretch.value
    assert.ok(edge < 0)
    await start(edge)
    assert.equal(state.stretch.value, edge)
    move(-100)
    assert.ok(state.stretch.value < edge)
    move(60)
    assert.equal(state.stretch.value, 0)
    assert.equal(state.values.value[0], 20)

    move(360)
    await end(360)
    frames(2)
    assert.ok(state.stretch.value > 0)
    input.readonly = true
    await flush()
    assert.equal(state.stretch.value, 0)
    await settle(() => assert.equal(state.stretch.value, 0))
    assert.equal(state.press.value, 0)
    assert.deepEqual(emitted('change'), [100])
})

test('在轨道内滑行时隐藏数值不打断惯性和最终提交', async t => {
    const { state, input, fling, frames, settle, emitted } = await fixture(t)
    await fling()
    frames(2)
    const before = state.values.value[0]
    assert.ok(state.readouts.value.length > 0)
    input.showValue = false
    await flush()
    assert.deepEqual(state.readouts.value, [])
    await settle()
    assert.ok(state.values.value[0] > before)
    assert.deepEqual(emitted('change'), [state.values.value[0]])
})

test('松手后关闭刻度切回跟手视图，滑行继续且只提交一次', async t => {
    const { state, input, fling, frames, settle, emitted } = await fixture(t, { showStops: true })
    await fling()
    frames(2)
    const before = state.values.value[0]
    assert.equal(state.viewActive.value, false)
    input.showStops = false
    await flush()
    assert.equal(state.viewActive.value, true)
    await settle()
    assert.ok(state.values.value[0] > before)
    assert.deepEqual(emitted('change'), [state.values.value[0]])
})

test('数字穿越到六成后双向自动滑完，吸附后回到中间不会跳回', async t => {
    const { state, start, frames, move, emitted } = await fixture(t, { modelValue: 60, valueFormatter: v => v + '%' })
    await start(180)
    frames(12)
    for (const fromLeft of [true, false]) {
        const x = distance => fromLeft ? distance : 300 - distance
        const destination = fromLeft ? 'end' : 'start'
        const incoming = () => state.readouts.value.find(item => item.side === destination)
        move(x(26.7))
        const before = state.readouts.value
        frames(8)
        assert.deepEqual(state.readouts.value, before)
        assert.equal(before.length, 2)
        move(x(31))
        assert.ok(x(incoming().at) > x(before.find(item => item.side === destination).at))
        // 百分比文字连同间距共 55px。26.6px 处恰好推出 33px。
        move(x(26.6))
        const here = incoming().at
        const count = emitted('update:modelValue').length
        frames(4)
        assert.ok(x(incoming().at) < x(here))
        assert.equal(state.readouts.value.length, 2)
        frames(1)
        assert.deepEqual(state.readouts.value.map(item => item.side), [destination])
        assert.equal(incoming().glyphs[0].style.textShadow, 'none')
        assert.equal(emitted('update:modelValue').length, count)
        move(150)
        assert.equal(state.readouts.value[0].side, destination)
    }
})

test('快速反向、关闭显示与取消手势都会中断数字吸附', async t => {
    const { state, input, start, frames, move } = await fixture(t, { modelValue: 60, valueFormatter: v => v + '%' })
    await start(180)
    frames(12)
    move(26)
    frames(1)
    move(269)
    const halfway = state.readouts.value
    assert.equal(halfway.length, 2)
    frames(8)
    assert.deepEqual(state.readouts.value, halfway)
    move(274)
    frames(1)
    input.showValue = false
    await flush()
    assert.deepEqual(state.readouts.value, [])
    input.showValue = true
    await flush()
    assert.deepEqual(state.readouts.value.map(item => item.side), ['start'])
    move(26)
    frames(1)
    state.cancel()
    frames(8)
    assert.deepEqual(state.readouts.value, [])
})

test('数字越靠近管口越小，另一端镜像恢复，自定义组合字符保留整串', async t => {
    const { state, start, move, frames, input } = await fixture(t, { modelValue: 60, valueFormatter: v => v + '%' })
    const heights = item => item.glyphs.map(g => Number(g.style.transform.slice(6, -1).split(',')[1]))
    await start(180)
    frames(12)
    assert.deepEqual(heights(state.readouts.value[0]), [1, 1, 1])
    move(31)
    const [left, right] = state.readouts.value.map(heights)
    assert.equal(left.length, 3)
    const edge = state.readouts.value[0].glyphs[0].style.transform
    assert.equal(edge, 'scale(0.74, 0.36)')
    assert.ok(left[0] < left[2] && left[2] <= 1)
    // 百分号比数字宽，两端以各自字心为准。
    assert.equal(right[2], left[0])
    assert.ok(right[0] > right[1] && right[1] > right[2])
    move(150)
    assert.deepEqual(heights(state.readouts.value[0]), [1, 1, 1])
    input.valueFormatter = v => '🎵' + v
    await flush()
    move(31)
    for (const item of state.readouts.value) assert.deepEqual(item.glyphs.map(g => g.char), [item.text])
})

test('点选轨道时进度和把手一起滑动，全程只提交一次目标刻度', async t => {
    const { state, start, end, frames, events } = await fixture(t, { step: 10 })
    await start(233)
    await end(233)
    assert.deepEqual(events, [['update:modelValue', 80], ['change', 80]])
    assert.equal(state.points.value[0], 0)
    let last = 0
    frames(15, () => {
        const x = state.points.value[0]
        assert.ok(x >= last && x <= 240)
        if (!last) assert.ok(x > 0 && x < 240)
        if (x < 240) {
            const offset = parseFloat(state.fillStyle.value.transform.split('(')[1])
            assert.ok(Math.abs(x - 300 - offset) < 1e-6)
        }
        assert.equal(state.press.value, 0)
        assert.deepEqual(state.readouts.value, [])
        last = x
    })
    assert.equal(last, 240)
    assert.equal(state.moving.value, false)
    assert.equal(events.length, 2)
})

test('连点反向时从上一帧改向，按住移动中的把手可接着拖动', async t => {
    const { state, start, end, frames, move, emitted, settle } = await fixture(t)
    await start(300)
    await end(300)
    frames(4)
    const first = state.points.value[0]
    assert.ok(first > 90 && first < 300)
    await start(30)
    await end(30)
    assert.equal(state.points.value[0], first)
    frames(2)
    const caught = state.points.value[0]
    assert.ok(caught > 30 && caught < first)
    await start(caught)
    frames(12)
    assert.equal(state.points.value[0], caught)
    move(caught + 30)
    assert.ok(Math.abs(state.points.value[0] - caught - 30) < 1e-6)
    frames(6)
    await end(caught + 30)
    await settle()
    assert.deepEqual(emitted('change'), [100, 10, Math.round((caught + 30) / 3)])
    assert.equal(emitted('drag-start').length, 1)
    assert.equal(state.moving.value, false)
})

test('按住点选途中的把手直接松开，继续原来的目标，不提交中途值', async t => {
    const { state, start, end, frames, settle, events } = await fixture(t, { vertical: true, reverse: false })
    await start(60)
    await end(60)
    frames(3)
    const grabbed = state.points.value[0]
    assert.ok(grabbed > 60 && grabbed < 300)
    await start(grabbed)
    frames(12)
    await end(grabbed)
    assert.equal(state.points.value[0], grabbed)
    await settle()
    assert.ok(Math.abs(state.points.value[0] - 60) < 1e-6)
    assert.deepEqual(events, [['update:modelValue', 80], ['change', 80]])
})

test('双把手可分别点选滑动，父级接管时撤销所有未结束的移动', async t => {
    const { state, input, start, end, frames, settle } = await fixture(t, { mode: 'range' })
    await start(90)
    await end(90)
    frames(2)
    const a = state.points.value[0]
    await start(210)
    await end(210)
    frames(1)
    const [left, right] = state.points.value
    assert.ok(left > a && left < 90 && right > 210 && right < 300)
    input.modelValue = [10, 90]
    await flush()
    await settle(() => assert.deepEqual(state.points.value, [30, 270]))
    assert.equal(state.moving.value, false)
})

test('音量从 100% 滑到 65% 再到个位，百分号始终有独立的完整字框', async t => {
    const { state, start, frames, move } = await fixture(t, { modelValue: 100, valueFormatter: v => v + '%' })
    await start(300)
    frames(12)
    for (const value of [100, 65, 9, 80, 100]) {
        move(value * 3)
        frames(6)
        const label = state.readouts.value[0]
        assert.equal(label.text, value + '%')
        assert.equal(label.span, 39)
        assert.equal(label.glyphs.at(-1).char, '%')
        const unit = label.glyphs.at(-1).style
        const width = parseFloat(unit.width)
        assert.ok(width >= 13 + 2 * 5)
        assert.equal(unit.width, label.glyphs[0].style.width)
        const center = parseFloat(unit.left) + width / 2
        assert.ok(center + 13 / 2 <= label.span)
        assert.equal(label.ellipsis, false)
    }
})

test('长文案只有进入端部的字缩小和柔化，远处百分比保持清晰，折返逐字复原', async t => {
    const { state, start, frames, move } = await fixture(t, {
        modelValue: 60, valueFormatter: v => '耳机媒体音量 ' + v + '%'
    }, 360)
    await start(216)
    frames(12)
    const glyphs = () => state.readouts.value[0].glyphs
    const clear = g => {
        assert.equal(g.style.transform, 'scale(1, 1)')
        assert.equal(g.style.textShadow, 'none')
        assert.equal(g.style.color, state.colors.value.onFill)
    }
    glyphs().forEach(clear)
    const { span, cells } = state.label.value
    const edge = span + 16 - 2 - ((span + 16) / 2 + cells[0].offset) / 1.25
    move(edge)
    const first = glyphs()
    assert.equal(first.length, 9)
    assert.notEqual(first[0].style.textShadow, 'none')
    const heights = first.slice(0, 4).map(g => Number(g.style.transform.slice(6, -1).split(',')[1]))
    assert.deepEqual(heights.map(h => Math.round(h * 100)), [36, 53, 83, 100])
    for (const g of first.slice(2)) assert.equal(g.style.textShadow, 'none')
    first.slice(3).forEach(clear)
    move(108)
    assert.notEqual(glyphs()[2].style.textShadow, 'none')
    glyphs().slice(5).forEach(clear)
    move(edge)
    assert.deepEqual(glyphs(), first)
    move(216)
    glyphs().forEach(clear)
})

test('长文案先缩小，再保留完整百分比，拖动与加宽后保持原格式化逻辑', async t => {
    const { state, input, start, frames, move, emitted } = await fixture(t, {
        modelValue: 65, valueFormatter: v => '耳机媒体音量 ' + v + '%'
    }, 276)
    await start(179.4)
    frames(12)
    const label = () => state.readouts.value[0]
    assert.equal(label().text, '耳机媒体音量 65%')
    assert.equal(label().small, true)
    const resize = async width => {
        state.rail.value.getBoundingClientRectAsync = async () => ({ left: 0, top: 0, width, height: 4 })
        input.rootStyle = { width: width + 'px' }
        await flush()
    }
    await resize(180)
    assert.equal(label().text, '65%')
    assert.equal(label().ellipsis, false)
    assert.deepEqual(emitted('update:modelValue'), [])
    move(90)
    assert.equal(label().text, '50%')
    await resize(360)
    assert.equal(label().text, '耳机媒体音量 50%')
    assert.equal(label().small, false)
    assert.deepEqual(emitted('update:modelValue'), [50])
})

test('窄轨道复用相同宽度的省略文字和去掉预留位的数值，空间改变仍正确排版', () => {
    const description = createValueLayout('耳机媒体音量调节', false, 24, 3, 100)
    const full = description(60)
    assert.equal(full.ellipsis, true)
    assert.equal(description(70), full)
    assert.equal(description(30).width, 30)
    assert.deepEqual(description(60), full)
    const number = createValueLayout('音量 6%', false, 24, 3, 100)
    const tight = number(26)
    assert.equal(tight.text, '6%')
    assert.equal(number(28), tight)
    assert.equal(number(16), null)
    assert.ok(number(60).width > tight.width)
})

test('区间超长说明单行省略，剩余空间不足时不显示残缺数字', async t => {
    const { state, input, start, frames } = await fixture(t, {
        mode: 'range', modelValue: [25, 75], valueFormatter: () => '这是很长的自定义说明文字和组合字符🎵'
    }, 240)
    await start(60)
    frames(12)
    const label = () => state.readouts.value[0]
    assert.equal(label().ellipsis, true)
    assert.equal(label().glyphs.length, 1)
    assert.ok(label().span <= state.bounds.value.capacity)
    input.valueFormatter = () => '当前设备温度 -12.5°C（测量结果）'
    await flush()
    assert.equal(label().text, '-12.5°C')
    assert.equal(label().ellipsis, false)
    input.valueFormatter = () => '12345678901234567890'
    await flush()
    assert.deepEqual(state.readouts.value, [])
    assert.deepEqual(state.values.value, [25, 75])
})

for (const vertical of [false, true]) {
    for (const reverse of [false, true]) {
        test(`${vertical ? '竖向' : '横向'}${reverse ? '反向' : '正向'}区间越界时整体平移四分之一，受力端保留全部位移`, async t => {
            const { state, frames, start, move, end, settle, events } = await fixture(t, {
                vertical, reverse, mode: 'range', modelValue: [0, 100], showStops: true, marks: [{ value: 50 }]
            })
            const sign = vertical !== reverse ? 1 : -1
            const origin = sign > 0 ? 300 : 0
            const translate = px => `translate${vertical ? 'Y' : 'X'}(${px}px)`
            await start(origin)
            frames(12)
            const cap = state.shape.value.start
            move(origin + sign * 100)
            frames(12)
            const total = state.stretch.value
            assert.ok(sign * total > 0)
            assert.equal(state.surfaceStyle.value.transform, translate(total / 4))
            assert.equal(state.points.value[1], 300 - origin)
            assert.ok(Math.abs(state.points.value[0] + total / 4 - origin - total) < 1e-8)
            assert.ok(Math.abs(state.shape.value.start + state.shape.value.end - 2 * cap - Math.abs(total) * 0.75) < 1e-8)
            assert.deepEqual(state.values.value, [0, 100])
            await end(origin + sign * 100)
            await settle(() => assert.equal(state.surfaceStyle.value.transform, translate(state.stretch.value / 4)))
            assert.equal(state.surfaceStyle.value.transform, translate(0))
            assert.deepEqual(events, [['drag-start', [0, 100]], ['drag-end', [0, 100]]])
        })
    }
}

test('回弹中按平移后的另一颗把手外沿接管，不能误判为点击轨道', async t => {
    const { state, frames, start, move, end } = await fixture(t, { mode: 'range', modelValue: [0, 100] })
    await start(0)
    frames(12)
    move(-120)
    frames(12)
    await end(-120)
    frames(1)
    assert.ok(state.shift.value < -1)
    await start(300 + state.shift.value - 21)
    assert.equal(state.active.value, 1)
    assert.equal(state.stretch.value, 0)
    assert.deepEqual(state.values.value, [0, 100])
})
