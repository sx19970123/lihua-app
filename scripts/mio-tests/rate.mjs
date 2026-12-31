import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, reactive } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { darkPalette, lightPalette, resolveColors, mix } = await import(mioSource('utils/mio/components/color.ts'))

// 保留负触点编号，抬手后仅 changedTouches 含有末帧。
function touch(x, y = 20, end = false, identifier = -1) {
    const point = { identifier, clientX: x, clientY: y }
    return {
        changedTouches: [point], touches: end ? [] : [point],
        preventDefault() { this.prevented = true }
    }
}

// 默认触区从 0 开始，每格 44px。需要测试异步量测时替换 rail。
async function setup(t, props = {}, targets) {
    const theme = reactive({ isDark: false })
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    let hide
    const { state, events, unmount, props: input } = await mount(t, 'rate', props, {
        onPageHide(fn) { hide = fn }, onPageShow() {}, useMioTheme: () => theme
    }, {}, targets)
    function tap(value) {
        const x = (value - state.scale.value.step / 2) * state.scale.value.cell
        state.touchStart(touch(x), value)
        state.touchEnd(touch(x, 20, true), false)
    }
    return {
        ...state, events, unmount, hide, pulses, theme, tap,
        set: async values => { Object.assign(input, values); await nextTick() },
        start: (value, x) => state.touchStart(touch(x), value),
        move(x, y) {
            const event = touch(x, y)
            state.touchMove(event)
            return !!event.prevented
        },
        end: (x, cancel = false) => state.touchEnd(touch(x, 20, true), cancel)
    }
}

test('Rate 初始点满分，立即确认，只有最后一颗带粒子，降分按倒序收回', async t => {
    const { start, end, tap, score, motions, events, pulses } = await setup(t)
    assert.equal(score.value, 0)
    start(5, 198)
    assert.equal(motions.value[4].kind, 'press')
    assert.deepEqual(events, [])
    end(198)
    assert.equal(score.value, 5)
    assert.deepEqual(events, [['update:modelValue', 5], ['change', 5]])
    assert.deepEqual(pulses, ['light'])
    assert.deepEqual(motions.value.map(m => [m.kind, m.delay, m.particles ?? 0]), [
        ['cross', 0, 0], ['cross', 70, 0], ['cross', 140, 0], ['cross', 210, 0], ['pop', 280, 6]
    ])
    tap(2)
    assert.deepEqual(motions.value.slice(1).map(m => [m.kind, m.delay]), [
        ['settle', undefined], ['fold', 88], ['fold', 44], ['fold', 0]
    ])
    tap(2)
    assert.equal(motions.value[1].kind, 'release')
    assert.equal(events.length, 4)
    assert.equal(pulses.length, 2)
})

test('Rate 分数立即提交，接力从原分逐颗上色，末颗起跳时才填充半星', async t => {
    const { tap, score, color, items, motions, launch, set, events, pulses } = await setup(t, {
        modelValue: 1.5, step: .5, color: ['danger', 'success']
    })
    tap(4.5)
    await set({ modelValue: 4.5 })
    assert.equal(score.value, 4.5)
    const target = color.value
    assert.deepEqual(items.value.map(item => item.fill), [1, 1, 0, 0, 0])
    for (const index of [2, 3, 4]) {
        launch(index, motions.value[index].id)
        assert.deepEqual(items.value.map(item => item.fill), [1, 1, 1, index >= 3 ? 1 : 0, index === 4 ? .5 : 0])
        assert.equal(color.value, target)
    }
    assert.deepEqual(events, [['update:modelValue', 4.5], ['change', 4.5]])
    assert.deepEqual(pulses, ['light'])
})

test('Rate 接力中长按待起跳格不会跳色或卡住，原有动作依次点亮至满分', async t => {
    const { tap, start, end, score, displayScore, motions, launch, events, pulses } = await setup(t)
    tap(5)
    const wave = motions.value.slice()
    assert.equal(displayScore.value, 1)
    launch(1, wave[1].id)
    start(3, 110)
    assert.equal(score.value, 5)
    assert.equal(displayScore.value, 2)
    for (let i = 2; i < 5; i++) {
        assert.equal(motions.value[i], wave[i])
        launch(i, wave[i].id)
        assert.equal(displayScore.value, i + 1)
    }
    assert.deepEqual(events, [['update:modelValue', 5], ['change', 5]])
    assert.deepEqual(pulses, ['light'])
    end(110)
    assert.equal(displayScore.value, 3)
    assert.deepEqual(motions.value.slice(2).map(m => m.kind), ['settle', 'fold', 'fold'])
})

test('Rate 接力时按已亮格立即压下，按待起跳的半星末格保留末颗动作和填充比例', async t => {
    const { tap, start, end, displayScore, motions, launch } = await setup(t, { step: .5 })
    for (const [value, x] of [[1, 33], [4.5, 187], [5, 209]]) {
        tap(.5)
        tap(4.5)
        const wave = motions.value.slice()
        start(value, x)
        assert.equal(displayScore.value, 1)
        if (value === 1) assert.equal(motions.value[0].kind, 'press')
        for (let i = 1; i < 5; i++) {
            assert.equal(motions.value[i], wave[i])
            launch(i, wave[i].id)
        }
        assert.equal(displayScore.value, 4.5)
        end(x)
        assert.equal(displayScore.value, value)
    }
})

test('Rate 接力中实际改分、滑动或离页后，旧动作不能提前点亮下一轮的星', async t => {
    const { tap, start, move, end, hide, displayScore, motions, launch, set } = await setup(t)
    tap(4)
    const old = motions.value.slice()
    start(5, 198)
    assert.equal(motions.value[4].kind, 'press')
    launch(1, old[1].id)
    assert.equal(displayScore.value, 2)
    end(198)
    assert.equal(displayScore.value, 3)
    assert.equal(motions.value[2].delay, 0)
    assert.equal(motions.value[4].delay, 140)
    launch(3, old[3].id)
    assert.equal(displayScore.value, 3)
    const pending = motions.value[4].id
    start(1, 22)
    assert.equal(displayScore.value, 3)
    end(22)
    assert.equal(displayScore.value, 1)
    tap(5)
    launch(4, pending)
    assert.equal(displayScore.value, 2)
    const interrupted = motions.value[4].id
    start(2, 66)
    move(145)
    launch(4, interrupted)
    assert.ok(motions.value.every(m => m.kind === 'glide'))
    assert.equal(displayScore.value, 4)
    end(145)
    for (const cancel of [() => end(110, true), hide, () => move(110, 40)]) {
        tap(1)
        tap(5)
        start(3, 110)
        cancel()
        assert.equal(displayScore.value, 5)
        assert.deepEqual(motions.value, [])
        end(110)
        assert.equal(displayScore.value, 5)
    }
    tap(1)
    tap(5)
    await set({ modelValue: 3 })
    assert.equal(displayScore.value, 3)
    await set({ modelValue: undefined, animated: false })
    tap(5)
    assert.equal(displayScore.value, 5)
})

test('Rate 逐级加分只弹起新增图标，粒子按比例分档，单独关闭动效和轻震', async t => {
    const { tap, motions, pulses, set, score } = await setup(t)
    for (const [index, particles] of [0, 0, 2, 4, 6].entries()) {
        tap(index + 1)
        assert.equal(motions.value.filter(Boolean).length, 1)
        assert.equal(motions.value[index].delay, 0)
        assert.equal(motions.value[index].particles, particles)
    }
    await set({ count: 10, burstThreshold: 0.9, haptic: false })
    tap(8)
    assert.equal(motions.value[7].particles, 0)
    tap(9)
    assert.equal(motions.value[8].particles, 4)
    await set({ burst: false })
    tap(10)
    assert.equal(motions.value[9].particles, 0)
    await set({ animated: false })
    tap(3)
    assert.equal(score.value, 3)
    assert.deepEqual(motions.value, [])
    assert.equal(pulses.length, 5)
})

test('Rate 半星点按可清零，拖回原值仅结束预览，滑动不触发接力', async t => {
    const { tap, start, move, end, ticks, score, motions, events } = await setup(t, { step: 0.5, clearable: true })
    assert.deepEqual(ticks.value, [.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5])
    tap(3.5)
    start(3.5, 143)
    assert.equal(move(198), true)
    assert.equal(score.value, 5)
    end(143)
    assert.equal(score.value, 3.5)
    assert.deepEqual(events.slice(2), [['preview', 5], ['preview', 3.5], ['preview', null]])
    assert.ok(motions.value.every(m => m.kind === 'glide'))
    tap(3.5)
    assert.equal(score.value, 0)
    assert.deepEqual(events.slice(-2), [['update:modelValue', 0], ['change', 0]])
    assert.deepEqual(motions.value.map(m => m.delay), [132, 88, 44, 0])
})

test('Rate 横滑跨格只播一次惯性，半格内不重复，折返反向，末帧越界按端点提交', async t => {
    const { start, move, end, motions, events, pulses, score } = await setup(t, { step: 0.5 })
    start(.5, 11)
    assert.equal(move(15), false)
    assert.equal(move(101), true)
    assert.equal(score.value, 2.5)
    assert.equal(motions.value.length, 3)
    assert.ok(motions.value.every(m => m.kind === 'glide' && m.velocity > 0))
    const first = motions.value[2]
    move(108)
    move(118)
    assert.equal(motions.value[2], first)
    move(67)
    assert.ok(motions.value[1].velocity < 0)
    move(300)
    assert.ok(motions.value[2].id > first.id)
    assert.deepEqual(events, [2.5, 3, 2, 5].map(v => ['preview', v]))
    end(-30)
    end(-30)
    assert.deepEqual(events.slice(4), [['preview', .5], ['update:modelValue', .5], ['change', .5], ['preview', null]])
    assert.equal(pulses.length, 5)
    assert.equal(score.value, .5)
})

test('Rate 微信端允许纵向滚动，副指不接管，取消、离页和禁用都恢复原值', async t => {
    const { start, move, end, touchEnd, score, events, set, hide, tap } = await setup(t, { modelValue: 2 }, new Set(['MP-WEIXIN']))
    start(1, 22)
    assert.equal(move(24, 33), false)
    end(210)
    assert.deepEqual(events, [])
    for (const stop of [() => end(180, true), hide, () => set({ disabled: true })]) {
        start(1, 22)
        move(180)
        touchEnd({ ...touch(176, 20, true, 3), touches: touch(180).touches }, false)
        assert.equal(score.value, 5)
        await stop()
        end(180)
        assert.equal(score.value, 2)
    }
    tap(4)
    await set({ disabled: false, readonly: true })
    tap(4)
    await set({ readonly: false, swipeable: false })
    start(1, 22)
    assert.equal(move(180), false)
    end(180)
    assert.deepEqual(events, Array(3).fill([['preview', 5], ['preview', null]]).flat())
    tap(1)
    assert.deepEqual(events.slice(-2), [['update:modelValue', 1], ['change', 1]])
})

test('Rate 半星迟到的量测在停指时纠正预览，松手分值一致，不重复触感或惯性', async t => {
    const { rail, start, move, end, events, motions, pulses, score } = await setup(t, { step: 0.5 })
    const result = Promise.withResolvers()
    rail.value = { getBoundingClientRectAsync: () => result.promise }
    start(1, 43)
    move(50)
    assert.equal(score.value, 1)
    const glide = motions.value[0]
    result.resolve({ left: 0, width: 220, top: 0, height: 44 })
    await flush()
    assert.equal(score.value, 1.5)
    assert.equal(motions.value[0], glide)
    assert.equal(motions.value[1], undefined)
    end(50)
    assert.deepEqual(pulses, ['light'])
    assert.deepEqual(events, [['preview', 1], ['preview', 1.5], ['update:modelValue', 1.5], ['change', 1.5], ['preview', null]])
})

test('Rate 旧量测不影响新手势，外部回写和卸载终止预览并屏蔽晚到的结束事件', async t => {
    const { rail, set, start, move, end, unmount, score, events } = await setup(t, { modelValue: 3 })
    const old = Promise.withResolvers()
    rail.value = { getBoundingClientRectAsync: () => old.promise }
    start(1, 22)
    end(22, true)
    rail.value = null
    start(1, 22)
    move(88)
    old.resolve({ left: 400, width: 220, top: 0, height: 44 })
    await flush()
    assert.equal(score.value, 3)
    move(145)
    assert.equal(score.value, 4)
    await set({ modelValue: 2 })
    end(145)
    assert.equal(score.value, 2)
    start(1, 22)
    move(200)
    unmount()
    end(200)
    assert.deepEqual(events, [3, 4, null, 5, null].map(v => ['preview', v]))
})

test('Rate 受控回写保留本次动画，外部改分静默显示小数，尺寸异常时回落', async t => {
    const { tap, set, motions, events, items, scale, score } = await setup(t, { modelValue: 2 })
    tap(5)
    const last = motions.value[4]
    await set({ modelValue: 5 })
    assert.equal(motions.value[4], last)
    await set({ modelValue: 4.7, readonly: true })
    assert.equal(score.value, 4.7)
    assert.deepEqual(motions.value, [])
    assert.ok(Math.abs(items.value[4].fill - .7) < 1e-9)
    await set({ count: 3, iconSize: 28, gap: 12 })
    assert.equal(score.value, 3)
    assert.equal(scale.value.width, 120)
    await set({ count: -1, iconSize: NaN, modelValue: -1 })
    assert.equal(items.value.length, 5)
    assert.equal(score.value, 0)
    assert.deepEqual(events, [['update:modelValue', 5], ['change', 5]])
})

test('Rate 语义色、预设色和 HEX 混排，半星及横滑实时插值，换主题不重播', async t => {
    const { set, tap, start, move, end, theme, color, motions, events } = await setup(t, {
        step: .5, color: ['danger', '#FA3', 'success']
    })
    const base = name => resolveColors(name, theme.isDark).base
    tap(.5)
    assert.equal(color.value, base('danger'))
    tap(2)
    assert.equal(color.value, mix(base('danger'), base('#FA3'), 50))
    tap(3)
    assert.equal(color.value, base('#FA3'))
    start(3, 121)
    move(143)
    assert.equal(color.value, mix(base('#FA3'), base('success'), 25))
    end(143)
    const last = motions.value[3]
    theme.isDark = true
    await nextTick()
    assert.equal(color.value, mix(base('#FA3'), base('success'), 25))
    assert.equal(motions.value[3], last)
    await set({ color: ['purple', '#abc'], count: 1 })
    assert.equal(color.value, base('#abc'))
    await set({ color: ['purple'] })
    assert.equal(color.value, base('purple'))
    await set({ color: [] })
    assert.equal(color.value, base('gold'))
    await set({ color: 'unknown' })
    assert.equal(color.value, base('gold'))
    assert.equal(events.filter(([key]) => key === 'change').length, 4)
})

test('Rate 禁用保留半星填充，明暗主题都以浅底色区分未选部分', async t => {
    const { theme, items, color, inactiveColor } = await setup(t, { modelValue: 3.5, disabled: true })
    for (const [isDark, palette] of [[false, lightPalette], [true, darkPalette]]) {
        theme.isDark = isDark
        assert.equal(color.value, palette.disabledColor)
        assert.equal(inactiveColor.value, palette.disabledShallowBg)
        assert.equal(items.value[3].fill, .5)
    }
})

test('Rate Web 鼠标移出后可提交，失焦、卸载移除监听，触摸合成事件不重复提交', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 1000 })
    const previous = globalThis.window
    const host = globalThis.window = new EventTarget()
    t.after(() => {
        if (previous === undefined) delete globalThis.window
        else globalThis.window = previous
    })
    const { mouseDown, events, tap, unmount } = await setup(t, { clearable: true }, new Set(['WEB']))
    const left = { clientX: 22, clientY: 20, button: 0 }
    const dispatch = (name, clientX) => host.dispatchEvent(Object.assign(new Event(name), left, { clientX }))
    const listeners = () => ['mousemove', 'mouseup', 'blur'].flatMap(name => getEventListeners(host, name)).length
    mouseDown({ ...left, button: 2 }, 1)
    assert.equal(listeners(), 0)
    mouseDown(left, 1)
    dispatch('mousemove', 78)
    dispatch('blur', 78)
    assert.equal(listeners(), 0)
    assert.deepEqual(events, [['preview', 2], ['preview', null]])
    mouseDown(left, 1)
    dispatch('mouseup', 280)
    assert.deepEqual(events.slice(-3), [['update:modelValue', 5], ['change', 5], ['preview', null]])
    mouseDown(left, 1)
    assert.equal(listeners(), 3)
    tap(1)
    mouseDown(left, 1)
    assert.equal(listeners(), 0)
    t.mock.timers.tick(800)
    mouseDown(left, 1)
    assert.equal(listeners(), 3)
    unmount()
    assert.equal(listeners(), 0)
})
