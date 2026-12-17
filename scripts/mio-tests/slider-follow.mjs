import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, watch } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const web = new Set(['WEB'])
const { attachFollow: pointer } = await import(mioSource('shared/mio/motion/follow.ts', web))
const { attachFollow: script } = await import(mioSource('shared/mio/motion/follow.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/bridge.ts'))

function node() {
    const listeners = {}, writes = []
    const style = {
        getPropertyValue: key => style[key] ?? '', getPropertyPriority: () => '',
        setProperty(key, value) { style[key] = value; writes.push(value) }
    }
    return {
        style, listeners, writes,
        get px() { return parseFloat(style.transform.split('(')[1]) },
        addEventListener(key, fn) { listeners[key] = fn },
        removeEventListener(key, fn) { assert.equal(listeners[key], fn); delete listeners[key] }
    }
}

async function fixture(t, mode, props = {}) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const vertical = !!props.vertical
    let hide
    const area = node(), win = node(), thumb = node(), fill = node(), messages = []
    const box = { left: 0, top: 0, width: vertical ? 44 : 344, height: vertical ? 344 : 44 }
    let reads = 0
    const document = Object.assign(node(), { defaultView: win })
    area.ownerDocument = document
    win.PointerEvent = class {}
    area.setPointerCapture = id => { area.capture = id }
    area.releasePointerCapture = () => { area.capture = null }
    area.hasPointerCapture = id => area.capture === id
    area.getBoundingClientRect = () => { reads++; return box }
    area.getBoundingClientRectAsync = async () => area.getBoundingClientRect()
    // 挂载真实控件，事件替身只代替平台输入，不改数轴、读数、形变和提交。
    const control = await mount(t, 'slider', { modelValue: 60, haptic: false, ...props }, {
        onPageHide(fn) { hide = fn }
    })
    const { state, events } = control
    state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 22, top: 22,
        width: vertical ? 4 : box.width - 44, height: vertical ? box.height - 44 : 4 }) }
    await flush()
    assert.equal(state.viewActive.value, true)
    const driver = (mode === 'web' ? pointer : script)(area, thumb, fill, state.viewPlan.value, message => {
        messages.push(message)
        state.onViewSample(message)
    })
    assert.equal(driver.path, mode)
    const off = watch(state.viewPlan, plan => assert.equal(driver.sync(plan), true), { flush: 'post' })
    t.after(() => { off(); driver.dispose() })
    async function send(kind, main, cross = 0, id = 1) {
        const p = { identifier: id, clientX: 22 + (vertical ? cross : main), clientY: 22 + (vertical ? main : cross) }
        if (mode === 'web') {
            const phase = { start: 'down', end: 'up' }[kind] ?? kind
            area.listeners['pointer' + phase]({ ...p, pointerId: id, button: 0, isPrimary: true,
                cancelable: true, preventDefault() {} })
        } else {
            area.listeners['touch' + kind]({ touches: ['end', 'cancel'].includes(kind) ? [] : [p],
                changedTouches: [p], preventDefault() {} })
        }
        await nextTick()
    }
    async function frames(n) {
        for (let i = 0; i < n; i++) { t.mock.timers.tick(16); await nextTick() }
    }
    return { ...control, area, thumb, fill, box, win, hide, send, frames, messages, driver, off, reads: () => reads,
        emitted: name => events.filter(e => e[0] === name).map(e => e[1]) }
}

for (const mode of ['web', 'script']) {
    test(mode + ' 正式音量 120 次半像素运动只有 20 次跨档，连续位置和填充保持同步', async t => {
        const f = await fixture(t, mode)
        await f.send('start', 180)
        await f.frames(12)
        assert.equal(f.state.readouts.value[0].text, '60')
        await f.send('move', 174)
        f.props.modelValue = 58
        await nextTick()
        const count = f.messages.length
        const plan = f.state.viewPlan.value
        for (let i = 1; i <= 120; i++) {
            const x = 174 - Math.min(i, 120 - i) / 2
            await f.send('move', x)
            f.props.modelValue = f.state.values.value[0]
            await nextTick()
            assert.equal(f.thumb.px, x)
            assert.equal(f.fill.px, x - 300)
            assert.equal(f.state.viewPlan.value, plan)
        }
        assert.equal(f.reads(), 1)
        assert.equal(f.messages.length - count, 20)
        assert.equal(f.emitted('update:modelValue').length, 21)
        assert.equal(f.state.readouts.value[0].text, '58')
        await f.send('end', 174)
        await f.frames(40)
        assert.deepEqual([f.emitted('drag-start'), f.emitted('drag-end'), f.emitted('change')], [[60], [58], [58]])
        assert.equal(f.state.press.value, 0)
        f.off()
        f.driver.dispose()
        assert.deepEqual([f.area.listeners, f.win.listeners], [{}, {}])
    })

    test(mode + ' 空轨点选、途中抓取、垂直让位和外部写回均由同一组件确认', async t => {
        const f = await fixture(t, mode)
        await f.send('start', 180)
        await f.send('move', 184, 18)
        await f.send('end', 192, 18)
        await f.frames(20)
        assert.deepEqual(f.events, [])
        await f.send('start', 60)
        const tap = f.send('end', 60)
        f.props.modelValue = 20
        await tap
        await f.frames(3)
        const point = f.thumb.px
        assert.ok(point > 60 && point < 180)
        await f.send('start', point + 8)
        await f.send('move', point + 20)
        assert.ok(Math.abs(f.thumb.px - point - 12) < 1e-6)
        f.props.modelValue = 75
        await f.frames(1)
        await f.send('move', 250)
        await f.send('end', 250)
        await f.frames(24)
        assert.equal(f.thumb.px, 225)
        assert.deepEqual(f.emitted('change'), [20])
        assert.equal(f.state.dragging.value, false)
    })

    test(mode + ' 越界折返后系统取消和页面隐藏恢复初值，不补发选择', async t => {
        const f = await fixture(t, mode)
        for (const action of ['cancel', 'hide']) {
            await f.send('start', 180)
            await f.send('move', 350)
            assert.equal(f.thumb.px, 300)
            assert.equal(f.fill.px, 0)
            assert.ok(f.state.stretch.value > 0)
            await f.send('move', 261)
            assert.equal(f.state.stretch.value, 0)
            if (action === 'cancel') await f.send('cancel', 261)
            else f.hide()
            await f.frames(30)
            assert.equal(f.thumb.px, 180)
            assert.equal(f.fill.px, -120)
            assert.equal(f.state.press.value, 0)
        }
        assert.deepEqual(f.emitted('change'), [])
        assert.deepEqual(f.emitted('drag-end'), [60, 60])
        await f.send('start', 180, 0, 2)
        await f.send('move', 168, 0, 2)
        await f.send('end', 195, 0, 1)
        assert.equal(f.state.dragging.value, true)
        assert.equal(f.thumb.px, 168)
        await f.send('cancel', 168, 0, 2)
        await f.frames(20)
        assert.equal(f.thumb.px, 180)
        assert.deepEqual(f.emitted('change'), [])
    })

    test(mode + ' 纵向、反向、粗档和同档松手，回位完成前重抓不中断连续位置', async t => {
        const f = await fixture(t, mode, { step: 10, vertical: true })
        assert.equal(f.thumb.px, 120)
        await f.send('start', 120)
        await f.frames(10)
        await f.send('move', 131)
        assert.equal(f.thumb.px, 131)
        assert.equal(f.fill.px, 131)
        assert.deepEqual(f.emitted('update:modelValue'), [])
        await f.send('end', 131)
        await f.frames(2)
        const x = f.thumb.px
        assert.ok(x > 120 && x < 131)
        await f.send('start', x)
        await f.send('move', x + 9)
        assert.ok(Math.abs(f.thumb.px - x - 9) < 1e-8)
        await f.send('cancel', x + 9)
        await f.frames(30)
        assert.equal(f.thumb.px, 120)
        assert.deepEqual(f.emitted('change'), [])
    })

    test(mode + ' 拖动中收窄并移动控件，抓取偏移随新原点修正', async t => {
        const f = await fixture(t, mode, { modelValue: 0 })
        await f.send('start', 10)
        await f.send('move', 50)
        assert.equal(f.thumb.px, 40)
        Object.assign(f.box, { width: 144, left: 20 })
        f.props.rootStyle = { width: '50%' }
        await flush()
        await f.send('move', 90)
        assert.equal(f.thumb.px, 60)
        assert.equal(f.fill.px, -40)
        f.props.modelValue = 60
        await f.send('end', 90)
        await f.frames(25)
        assert.deepEqual(f.emitted('change'), [60])
    })
}

test('iOS 跟手桥接清除暂存节点，过滤旧轮次及卸载后的迟到消息', () => {
    const area = node(), thumb = node(), fill = node(), plan = { revision: 3 }
    const samples = [], prepared = [], stopped = []
    let accepted = false, callback, id
    const bridge = createBridge({
        listenMotionScenes(fn) { callback = fn },
        prepareMotionNode(key, item) { prepared.push(item); return true },
        attachMotionFollow(key, host, data) {
            assert.equal(host, area)
            assert.deepEqual(JSON.parse(data), plan)
            id = key
            return accepted
        },
        syncMotionFollow(key, data) { return key === id && JSON.parse(data).revision === 4 },
        stopMotion(key) { stopped.push(key) }
    })
    const attach = () => bridge.attachFollow(area, thumb, fill, plan, sample => samples.push(sample))
    assert.equal(attach(), null)
    assert.deepEqual(prepared, [thumb, fill])
    assert.deepEqual(stopped, [id])
    const previous = id
    accepted = true
    const driver = attach()
    const sample = { revision: 3, phase: 'move', position: 25, raw: 25, length: 100, speed: .5, age: 0 }
    callback(previous, '{}')
    callback(id, JSON.stringify(sample))
    assert.equal(driver.sync({ revision: 4 }), true)
    callback(id, JSON.stringify({ ...sample, phase: 'release' }))
    callback(id, JSON.stringify({ ...sample, revision: 4, length: 0 }))
    driver.dispose()
    callback(id, JSON.stringify({ ...sample, revision: 4, phase: 'release' }))
    assert.deepEqual(samples, [sample, { revision: 4, phase: 'unavailable' }])
    assert.deepEqual(stopped, [previous, id])
    assert.equal(createBridge({}).attachFollow(area, thumb, fill, plan, () => {}), null)
})
