import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { nextTick, reactive } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { darkPalette, lightPalette, resolveColors } = await import(mioSource('utils/mio/components/color.ts'))

// 保留负数触点标识，松手帧仅在 changedTouches 里携带坐标。
function touch(dx = 0, dy = 0, ended = false) {
    const point = { identifier: -1, screenX: 50 + dx, screenY: 100 + dy }
    return { touches: ended ? [] : [point], changedTouches: [point] }
}

// 记录页面可观察的事件和触感，父级回写由用例显式驱动。
async function setup(t, values = {}, targets) {
    const theme = reactive({ isDark: false })
    const pulses = []
    let hide
    const { state, props, events, unmount } = await mount(t, 'reaction', values, {
        useMioTheme: () => theme,
        haptic: type => pulses.push(type),
        onPageHide(fn) { hide = fn }, onPageShow() {},
    }, {}, targets)
    const start = () => state.touchStart(touch())
    const end = (cancelled = false) => state.touchEnd(touch(0, 0, true), cancelled)
    return {
        ...state, events, unmount, theme, pulses, hide, start, end,
        tap() { start(); end() },
        async set(values) { Object.assign(props, values); await nextTick() },
    }
}

test('Reaction 不传模型时默认未点赞，按下不提交，松手只切换一次', async t => {
    const { active, outline, filled, motion, start, end, events, pulses } = await setup(t)
    assert.deepEqual([active.value, outline.value, filled.value], [false, 'heart', 'heart-filled'])
    assert.equal(motion.value, null)
    start()
    assert.equal(motion.value.kind, 'press')
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
    end()
    end()
    assert.equal(active.value, true)
    assert.equal(motion.value.kind, 'like')
    assert.ok(motion.value.particles > 0)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
    assert.deepEqual(pulses, ['light'])
})

test('Reaction 快速连续点按依次点赞、取消、再点赞，每次接管前一次动效', async t => {
    const { active, motion, tap, events, pulses } = await setup(t)
    const ids = new Set()
    for (const [kind, value] of [['like', true], ['unlike', false], ['like', true]]) {
        tap()
        assert.equal(active.value, value)
        assert.equal(motion.value.kind, kind)
        assert.equal(motion.value.particles > 0, value)
        assert.deepEqual(events.splice(0), [['update:modelValue', value], ['change', value]])
        ids.add(motion.value.id)
    }
    assert.equal(ids.size, 3)
    assert.deepEqual(pulses, ['light', 'light', 'light'])
})

test('Reaction 取消立即提交，实心保持到回弹，连点、离页及关闭动画都清理旧填色', async t => {
    const { tap, hide, set, events, active, showFill, motion, onRebound } = await setup(t)
    tap()
    tap()
    const old = motion.value.id
    assert.equal(active.value, false)
    assert.equal(showFill.value, true)
    assert.deepEqual(events.slice(-2), [['update:modelValue', false], ['change', false]])
    tap()
    tap()
    onRebound(old)
    assert.equal(showFill.value, true)
    onRebound(motion.value.id)
    assert.equal(showFill.value, false)
    assert.equal(events.length, 8)
    await set({ type: 'favorite' })
    tap()
    tap()
    assert.equal(showFill.value, true)
    hide()
    assert.equal(showFill.value, false)
    await set({ animated: false })
    tap()
    assert.equal(showFill.value, true)
    tap()
    assert.equal(showFill.value, false)
})

test('Reaction 受控收藏由父级确定显示状态，同值回写保留当前动效，失败回退静默复位', async t => {
    const { active, filled, outline, tap, set, events, pulses, motion } = await setup(t, { type: 'favorite', modelValue: true })
    assert.deepEqual([active.value, outline.value, filled.value], [true, 'star', 'star-filled'])
    tap()
    assert.equal(active.value, true)
    const removal = motion.value
    assert.deepEqual([removal.kind, removal.particles], ['unfavorite', 0])
    await set({ modelValue: false })
    assert.equal(active.value, false)
    assert.equal(motion.value, removal)
    tap()
    const addition = motion.value
    assert.equal(addition.kind, 'favorite')
    assert.ok(addition.particles > 0)
    await set({ modelValue: true })
    assert.equal(active.value, true)
    assert.equal(motion.value, addition)
    await set({ modelValue: false })
    assert.equal(active.value, false)
    assert.equal(motion.value, null)
    assert.deepEqual(events, [['update:modelValue', false], ['change', false], ['update:modelValue', true], ['change', true]])
    assert.deepEqual(pulses, ['light', 'light'])
})

test('Reaction 禁用和只读都会打断按压并拒绝新操作，恢复后忽略迟到的松手', async t => {
    const { start, end, set, tap, active, motion, events, pulses } = await setup(t)
    for (const key of ['disabled', 'readonly']) {
        start()
        await set({ [key]: true })
        end()
        tap()
        assert.equal(motion.value, null)
        start()
        await set({ [key]: false })
        end()
        assert.equal(active.value, false)
        assert.deepEqual(events, [])
        assert.deepEqual(pulses, [])
    }
    tap()
    assert.equal(active.value, true)
})

test('Reaction 按压中父级接管、切换类型或离页时恢复静止，松手不提交', async t => {
    const { active, start, end, hide, set, motion, events, pulses } = await setup(t, { modelValue: false })
    start()
    await set({ modelValue: true })
    end()
    assert.equal(active.value, true)
    assert.equal(motion.value, null)
    start()
    await set({ type: 'favorite' })
    end()
    assert.equal(motion.value, null)
    start()
    hide()
    end()
    assert.equal(motion.value, null)
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
})

test('Reaction 次指加入和松开不抢主指，主指容差内轻移仍可提交', async t => {
    const { start, touchStart, touchEnd, motion, events } = await setup(t)
    const [primary] = touch().touches
    const other = { identifier: 2, screenX: 150, screenY: 200 }
    start()
    const press = motion.value
    touchStart({ touches: [primary, other], changedTouches: [other] })
    touchEnd({ touches: [primary], changedTouches: [other] }, false)
    assert.equal(motion.value, press)
    assert.deepEqual(events, [])
    touchEnd(touch(5, -5, true), false)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
})

test('Reaction 触摸允许轻移 8px，松手帧才发生的偏移也只切换一次', async t => {
    const { start, touchMove, touchEnd, events, pulses } = await setup(t)
    start()
    touchMove(touch(0, 6))
    touchEnd(touch(0, 8, true), false)
    start()
    touchEnd(touch(-8, 0, true), false)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true], ['update:modelValue', false], ['change', false]])
    assert.deepEqual(pulses, ['light', 'light'])
})

test('Reaction 滚动后折返、末帧才拖远和系统取消都只回弹，不提交也不震动', async t => {
    const { start, touchMove, touchEnd, end, motion, events, pulses } = await setup(t)
    start()
    touchMove(touch(0, 9))
    end()
    assert.equal(motion.value.kind, 'release')
    start()
    touchEnd(touch(-9, 0, true), false)
    assert.equal(motion.value.kind, 'release')
    start()
    end(true)
    assert.equal(motion.value.kind, 'release')
    assert.deepEqual(events, [])
    assert.deepEqual(pulses, [])
})

test('Reaction 只有视口坐标时仍能分辨轻点与滚动', async t => {
    const { touchStart, touchMove, touchEnd, events } = await setup(t, {}, new Set(['MP-WEIXIN']))
    const point = (clientY, ended = false) => {
        const finger = { identifier: 0, clientX: 45, clientY }
        return { touches: ended ? [] : [finger], changedTouches: [finger] }
    }
    touchStart(point(200))
    touchMove(point(85))
    touchEnd(point(200, true), false)
    touchStart(point(200))
    touchEnd(point(85, true), false)
    assert.deepEqual(events, [])
    touchStart(point(200))
    touchEnd(point(207, true), false)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
})

test('Reaction 粒子、动效和触感可独立关闭，仍然正常提交', async t => {
    const { tap, start, end, motion, set, events, pulses } = await setup(t, { burst: false })
    tap()
    assert.deepEqual([motion.value.kind, motion.value.particles], ['like', 0])
    await set({ animated: false })
    assert.equal(motion.value, null)
    start()
    assert.equal(motion.value, null)
    end()
    assert.equal(motion.value, null)
    await set({ animated: true, burst: true, haptic: false })
    tap()
    assert.ok(motion.value.particles > 0)
    assert.deepEqual(pulses, ['light', 'light'])
    assert.deepEqual(events.filter(([name]) => name === 'change'), [['change', true], ['change', false], ['change', true]])
})

test('Reaction 明暗主题下支持语义色、预设与 HEX，非法值回退默认色，只读保色，禁用置灰', async t => {
    const { theme, set, activeColor, emptyColor } = await setup(t)
    for (const [isDark, palette] of [[false, lightPalette], [true, darkPalette]]) {
        theme.isDark = isDark
        await set({ type: 'like', disabled: false, readonly: false, color: undefined })
        assert.equal(activeColor.value, palette.danger)
        assert.equal(emptyColor.value, palette.placeholderColor)
        await set({ type: 'favorite', color: 'invalid' })
        assert.equal(activeColor.value, resolveColors('gold', isDark).base)
        for (const color of ['primary', 'purple', '#3af', '#C1408B']) {
            await set({ color, readonly: true })
            assert.equal(activeColor.value, resolveColors(color, isDark).base)
            assert.equal(emptyColor.value, palette.placeholderColor)
        }
        await set({ disabled: true })
        assert.equal(activeColor.value, palette.disabledColor)
        assert.equal(emptyColor.value, palette.disabledBorderColor)
    }
})

test('Reaction 尺寸档决定最小触区，自定义图标尺寸只接受正有限值', async t => {
    const { diameter, hitStyle, set } = await setup(t)
    for (const [size, icon, side] of [['default', 26, '44px'], ['small', 20, '32px'], ['large', 34, '52px']]) {
        await set({ size })
        assert.equal(diameter.value, icon)
        assert.deepEqual(hitStyle.value, { minWidth: side, minHeight: side })
    }
    await set({ iconSize: 24 })
    assert.equal(diameter.value, 24)
    assert.equal(hitStyle.value.minWidth, '52px')
    for (const iconSize of [0, -1, NaN, Infinity]) {
        await set({ iconSize })
        assert.equal(diameter.value, 34)
    }
})

test('Reaction 示例由页面回退失败的收藏，忽略旧失败并在离页时清理请求', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { state, unmount } = await mount(t, 'pages/component/reaction.uvue')
    // 模拟 v-model 先更新，再把 change 事件交给页面。
    function bookmark(value, fail = false) {
        state.bookmarked.value = value
        state.failNext.value = fail
        state.saveBookmark(value)
    }
    bookmark(true, true)
    assert.equal(state.bookmarked.value, true)
    t.mock.timers.tick(1200)
    assert.equal(state.bookmarked.value, false)
    assert.equal(state.failed.value, true)
    bookmark(true)
    t.mock.timers.tick(400)
    assert.equal(state.failed.value, false)
    bookmark(false, true)
    bookmark(true)
    t.mock.timers.tick(1200)
    assert.equal(state.failed.value, false)
    assert.equal(state.bookmarked.value, true)
    bookmark(false, true)
    unmount()
    t.mock.timers.tick(1200)
    assert.equal(state.bookmarked.value, false)
    assert.equal(state.failed.value, false)
})

test('Reaction Web 松手时拦住文案缩短后的合成点击，滚动和系统取消仍交给浏览器', async t => {
    const { start, touchEnd, events } = await setup(t, {}, new Set(['WEB']))
    let prevented = 0
    const end = { ...touch(0, 0, true), cancelable: true, preventDefault() { prevented++ } }
    start()
    touchEnd(end, false)
    assert.equal(prevented, 1)
    start()
    touchEnd({ ...end, ...touch(0, 30, true), cancelable: false }, false)
    start()
    touchEnd(end, true)
    assert.equal(prevented, 1)
    assert.deepEqual(events, [['update:modelValue', true], ['change', true]])
})

test('Reaction Web 忽略触摸合成的鼠标点击，松手、拖远、失焦和卸载都回收窗口监听', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 1000 })
    const previous = globalThis.window
    const host = globalThis.window = new EventTarget()
    t.after(() => {
        if (previous === undefined) delete globalThis.window
        else globalThis.window = previous
    })
    const { captureMouse, mouseDown, unmount, events, tap } = await setup(t, {}, new Set(['WEB']))
    const left = { clientX: 20, clientY: 80, button: 0 }
    // 模拟鼠标移出图标后由窗口接收事件。
    function dispatch(name, overrides = {}) {
        host.dispatchEvent(Object.assign(new Event(name), left, overrides))
    }
    // 防止后续任意位置的松手再次触发切换。
    function checkReleased() {
        for (const name of ['mouseup', 'mousemove', 'blur']) assert.equal(getEventListeners(host, name).length, 0)
    }
    mouseDown({ ...left, button: 2 })
    checkReleased()
    const captured = []
    const pointer = { ...left, pointerId: 3, currentTarget: { setPointerCapture(id) { captured.push(id) } } }
    captureMouse({ ...pointer, pointerType: 'touch' })
    tap()
    mouseDown(left)
    dispatch('mouseup')
    assert.deepEqual(events.splice(0), [['update:modelValue', true], ['change', true]])
    // 真实鼠标紧接触摸按下，无需等到合成点击的防重窗口结束。
    t.mock.timers.tick(200)
    captureMouse({ ...pointer, pointerType: 'mouse', button: 2 })
    captureMouse({ ...pointer, pointerType: 'mouse' })
    assert.deepEqual(captured, [3])
    mouseDown(left)
    dispatch('mouseup')
    assert.deepEqual(events.splice(0), [['update:modelValue', false], ['change', false]])
    checkReleased()
    mouseDown(left)
    dispatch('mousemove', { clientX: 26 })
    checkReleased()
    mouseDown(left)
    dispatch('mouseup', { clientY: 86 })
    checkReleased()
    mouseDown(left)
    dispatch('blur')
    checkReleased()
    mouseDown(left)
    unmount()
    checkReleased()
    dispatch('mouseup')
    assert.deepEqual(events, [])
})
