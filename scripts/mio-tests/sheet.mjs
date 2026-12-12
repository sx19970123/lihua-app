import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, nextTick, ref } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const core = mioSource('components/mio-sheet/core/')
const { createSheetMotion } = await import(new URL('sheet-motion.ts', core))
const { createSheetGesture } = await import(new URL('sheet-gesture.ts', core))
const noop = () => {}
const touch = screenY => ({ changedTouches: [{ identifier: 1, screenY, screenX: 80 }], touches: [], preventDefault: noop })

// 只替代平台、几何和初始挂载，入口的 props、watch、手势和动画使用正式实现。
async function sheet(t, peek = false) {
    let now = 1000
    const frames = new Set()
    t.mock.method(Date, 'now', () => now)
    for (const [key, value] of Object.entries({
        requestAnimationFrame: callback => { frames.add(callback); return callback },
        cancelAnimationFrame: callback => frames.delete(callback)
    })) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key)
        globalThis[key] = value
        t.after(() => {
            if (previous) Object.defineProperty(globalThis, key, previous)
            else delete globalThis[key]
        })
    }
    const finish = () => {
        for (let i = 0; i < 40 && frames.size; i++) {
            now += 16
            const callbacks = [...frames]
            frames.clear()
            callbacks.forEach(callback => callback())
        }
        assert.equal(frames.size, 0)
    }
    const result = await mount(t, 'sheet', { visible: !peek, mode: peek ? 'peek' : 'drawer', overlay: false }, {
        useFormFactor: noop, useBackManager: noop, watchSheetWindow: () => noop,
        createSheetControls: () => ({}), createSheetSurface: () => ({}),
        createSheetVisibility: () => ({ mount: noop, dispose: noop }),
        createSheetContext(props, emit) {
            const ctx = {
                props, emit, mode: 'none', dragTouchId: null, visibilityRevision: 0,
                phase: peek ? 'closed' : 'open', opened: ref(!peek), shown: ref(true),
                sheetY: peek ? 400 : 0, closedH: peek ? 40 : 0, panelH: ref(peek ? 440 : 400),
                peek: ref(peek), form: ref({ peek }), preparingPeek: ref(false), peekShadowVisible: ref(true),
                showHandle: ref(peek), showHeader: ref(!peek), maskEl: ref(null),
                canDrag: computed(() => props.closable && props.draggable),
                stack: null, stackCovered: ref(false), stackTouchBlocked: ref(false), stackTop: ref(null),
                stackScale: ref(1), stackScaleY: ref(1), stackOffset: ref(0),
                lift: ref(0), liftLimit: ref(0), liftOffset: ref(0), autoFit: ref(false),
                panelTop: ref(100), win: ref(null), layout: { yClosed: () => 400, refresh: noop },
                platform: { move: noop, rest: noop }, corner: { clear: noop },
                content: { dispose: noop, fitLayout: noop }
            }
            ctx.motion = createSheetMotion(ctx)
            ctx.gesture = createSheetGesture(ctx)
            return ctx
        }
    })
    return { ...result, finish }
}

for (const prop of ['closable', 'draggable']) {
    test('Sheet 拖动途中取消 ' + prop + ' 后松手，回到展开位且不发关闭事件', async t => {
        const { props, state, events, finish } = await sheet(t)
        state.onHeaderTouchStart()
        state.onTouchStart(touch(100))
        state.onTouchMove(touch(150))
        assert.equal(state.ctx.phase, 'drag')
        props[prop] = false
        await nextTick()
        assert.equal(state.ctx.dragTouchId, null)
        state.onTouchMove(touch(500))
        state.onTouchEnd(touch(500))
        finish()
        assert.equal(state.ctx.phase, 'open')
        assert.equal(state.ctx.sheetY, 0)
        assert.deepEqual(events, [])
    })
}

test('Peek 上拖时收到外部打开指令，原触点取消不会撤销打开', async t => {
    const { props, state, events, finish } = await sheet(t, true)
    state.onHeaderTouchStart()
    state.onTouchStart(touch(100))
    state.onTouchMove(touch(85))
    assert.equal(state.ctx.phase, 'drag')
    props.visible = true
    await nextTick()
    state.onTouchCancel()
    finish()
    assert.equal(state.ctx.phase, 'open')
    assert.equal(state.ctx.opened.value, true)
    assert.deepEqual(events, [['open']])
})

test('已展开的 Sheet 动态添加遮罩，挂载当帧写满进度', async t => {
    const { state, props } = await sheet(t)
    const progress = []
    props.overlay = true
    await nextTick()
    state.maskEl.value = { setProgress: value => progress.push(value) }
    await nextTick()
    assert.deepEqual(progress, [1])
})
