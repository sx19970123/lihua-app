import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import { computed, effectScope, reactive, ref } from 'vue'
import { mioSource } from './runtime.mjs'

const source = 'components/mio-tooltip/core/trigger.ts'
const app = await import(mioSource(source))
const web = await import(mioSource(source, new Set(['WEB'])))

// 用真实 Vue 响应式模拟父级回传与量测完成，时钟按每个测试独立推进。
function fixture(t, input = {}, platform = app) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
    const props = reactive(input), events = [], shown = ref(false), scope = effectScope()
    t.after(() => scope.stop())
    if (platform === web) {
        const previous = globalThis.window
        globalThis.window = new EventTarget()
        window.matchMedia = () => ({ matches: false })
        t.after(() => {
            if (previous === undefined) delete globalThis.window
            else globalThis.window = previous
        })
    }
    const trigger = scope.run(() => platform.useTooltipTrigger(props, value => events.push(value), shown,
        computed(() => props.disabled ?? false)))
    return { ...trigger, props, events, shown, dispose: () => scope.stop(), tick: ms => t.mock.timers.tick(ms) }
}

// 使用负触点标识，模拟 App 和小程序返回的坐标。
function touch(x = 0, id = -1) {
    const p = { clientX: x, clientY: 15, identifier: id }
    return { touches: [p], changedTouches: [p] }
}

test('Tooltip 点击显示从量测完成计时，更新内容不重置，快速重开不继承旧计时', t => {
    const { click, wanted, events, props, shown, tick } = fixture(t)
    click()
    tick(3000)
    assert.equal(wanted.value, true)
    shown.value = true
    tick(1000)
    props.content = '更新'
    tick(999)
    assert.equal(wanted.value, true)
    tick(1)
    assert.equal(wanted.value, false)
    shown.value = false
    click()
    shown.value = true
    tick(1500)
    click()
    click()
    tick(500)
    assert.equal(wanted.value, true)
    props.duration = 0
    tick(60000)
    assert.deepEqual(events, [true, false, true, false, true])
    props.duration = 120
    tick(120)
    assert.equal(wanted.value, false)
})

test('Tooltip 受控模式下由父级决定是否接受打开与关闭，不重复请求或回发外部修改', t => {
    const { props, click, shown, wanted, events, tick } = fixture(t, { visible: false })
    click()
    assert.equal(wanted.value, false)
    tick(4000)
    assert.deepEqual(events, [true])
    props.visible = true
    shown.value = true
    tick(3000)
    assert.equal(wanted.value, true)
    tick(3000)
    props.visible = false
    assert.equal(wanted.value, false)
    assert.deepEqual(events, [true, false])
})

test('Tooltip 点击展示中父级接管同一可见值，旧的自动关闭不影响受控提示', t => {
    const f = fixture(t, { duration: 200 })
    f.click()
    f.shown.value = true
    f.tick(150)
    f.props.visible = true
    f.tick(300)
    assert.deepEqual(f.events, [true])
    f.props.visible = false
    f.shown.value = false
    f.props.visible = true
    f.shown.value = true
    f.tick(200)
    assert.deepEqual(f.events, [true, false])
})

test('Tooltip 手动常驻只跟随父级，禁用期间隐藏，恢复后尊重父值', t => {
    const f = fixture(t, { trigger: 'manual', visible: true }, web)
    f.shown.value = true
    f.touchStart(touch())
    f.mouseEnter()
    f.focusIn()
    f.click()
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
    f.tick(3000)
    assert.equal(f.wanted.value, true)
    f.props.disabled = true
    assert.equal(f.wanted.value, false)
    f.props.disabled = false
    assert.equal(f.wanted.value, true)
    f.props.visible = undefined
    assert.equal(f.wanted.value, false)
    assert.deepEqual(f.events, [])
})

test('Tooltip 长按提前松手、滚动、第二指和取消均不显示，确认后仅跟踪首指', t => {
    const f = fixture(t, { trigger: 'longpress' })
    const end = { changedTouches: touch().touches, touches: [] }
    for (const cancel of [
        () => f.touchEnd(end), () => f.touchMove(touch(6)),
        () => f.touchStart({ touches: [...touch().touches, ...touch(1, 2).touches] }),
        () => f.touchCancel({ changedTouches: [], touches: [] }),
        () => { f.props.disabled = true; f.props.disabled = false },
        () => f.reset()
    ]) {
        f.touchStart(touch())
        f.tick(399)
        cancel()
        f.tick(100)
    }
    assert.deepEqual(f.events, [])
    f.touchStart(touch())
    f.touchMove(touch(5))
    f.tick(400)
    f.shown.value = true
    f.touchEnd({ touches: touch().touches, changedTouches: touch(1, 2).touches })
    f.tick(3000)
    assert.equal(f.wanted.value, true)
    f.touchEnd(end)
    f.click()
    f.touchStart(touch())
    f.tick(400)
    f.touchCancel(end)
    assert.deepEqual(f.events, [true, false, true, false])
})

test('Tooltip 快速扫过不触发，停留满 150ms 才打开，重复进入不延后也不重复请求', t => {
    const f = fixture(t, { trigger: 'hover', duration: 50 }, web)
    for (let i = 0; i < 3; i++) {
        f.mouseEnter()
        f.tick(149)
        f.mouseLeave()
    }
    f.mouseEnter()
    f.tick(80)
    f.mouseEnter()
    f.tick(69)
    assert.deepEqual(f.events, [])
    assert.equal(f.wanted.value, false)
    f.tick(1)
    f.shown.value = true
    f.tick(2000)
    assert.deepEqual(f.events, [true])
    f.mouseLeave()
    assert.deepEqual(f.events, [true, false])
})

test('Tooltip 悬停等待中键盘聚焦立即显示，后续由鼠标与焦点共同保持', t => {
    const f = fixture(t, { trigger: 'hover' }, web)
    f.mouseEnter()
    f.tick(40)
    assert.deepEqual(f.events, [])
    f.focusIn()
    assert.deepEqual(f.events, [true])
    f.focusOut()
    f.tick(250)
    assert.deepEqual(f.events, [true])
    f.mouseLeave()
    f.focusIn()
    assert.deepEqual(f.events, [true, false, true])
    f.mouseEnter()
    f.focusOut()
    f.mouseLeave()
    f.tick(300)
    assert.deepEqual(f.events, [true, false, true, false])
})

test('Tooltip 悬停等待时的 Esc、窗口失焦、禁用、切换触发、离页和卸载都取消等待', t => {
    const f = fixture(t, { trigger: 'hover' }, web)
    for (const interrupt of [
        () => window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' })),
        () => window.dispatchEvent(new Event('blur')),
        () => { f.props.disabled = true; f.props.disabled = false },
        () => { f.props.trigger = 'manual'; f.props.trigger = 'hover' },
        () => f.reset(), () => f.dispose()
    ]) {
        f.mouseEnter()
        assert.equal(getEventListeners(window, 'keydown').length, 1)
        assert.equal(getEventListeners(window, 'blur').length, 1)
        f.tick(100)
        interrupt()
        f.tick(500)
        assert.deepEqual(f.events, [])
        assert.equal(getEventListeners(window, 'keydown').length, 0)
        assert.equal(getEventListeners(window, 'blur').length, 0)
        f.mouseLeave()
    }
})

test('Tooltip 悬停等待被触摸接管时沿用点击计时，旧等待和合成事件不会重开', t => {
    const f = fixture(t, { trigger: 'hover', duration: 60 }, web)
    f.mouseEnter()
    f.tick(20)
    f.touchStart(touch())
    f.touchEnd({ touches: [], changedTouches: touch().touches })
    f.focusIn()
    f.mouseEnter()
    f.click()
    assert.deepEqual(f.events, [true])
    f.shown.value = true
    f.tick(60)
    assert.deepEqual(f.events, [true, false])
    f.tick(1000)
    assert.deepEqual(f.events, [true, false])
})

test('Tooltip 悬停已显示时触摸被取消，指针和焦点离开后仍能关闭', t => {
    const f = fixture(t, { trigger: 'hover' }, web)
    f.mouseEnter()
    f.tick(150)
    f.shown.value = true
    f.focusIn()
    f.touchStart(touch())
    f.touchCancel({ changedTouches: touch().touches, touches: [] })
    f.mouseLeave()
    assert.equal(f.wanted.value, true)
    f.focusOut()
    assert.deepEqual(f.events, [true, false])
    f.tick(1000)
    f.mouseEnter()
    f.tick(150)
    f.touchStart(touch())
    f.touchEnd({ changedTouches: touch().touches, touches: [] })
    f.tick(800)
    f.mouseLeave()
    assert.deepEqual(f.events, [true, false, true, false])
})

test('Tooltip 触屏合成的失焦晚于新一轮鼠标移入时，仍按首次移入的时间打开', t => {
    const f = fixture(t, { trigger: 'hover', duration: 80 }, web)
    f.touchStart(touch())
    f.touchEnd({ touches: [], changedTouches: touch().touches })
    f.focusIn()
    f.click()
    f.shown.value = true
    f.tick(810)
    f.shown.value = false
    f.mouseEnter()
    f.tick(55)
    f.focusOut()
    f.tick(94)
    assert.deepEqual(f.events, [true, false])
    f.tick(1)
    assert.deepEqual(f.events, [true, false, true])
    f.mouseLeave()
    assert.equal(f.wanted.value, false)
})

test('Tooltip 受控悬停只在停留后请求，外部先行开关时不再发出过期请求', t => {
    const f = fixture(t, { trigger: 'hover', visible: false }, web)
    f.mouseEnter()
    f.tick(30)
    f.props.visible = true
    f.props.visible = false
    f.tick(200)
    f.mouseLeave()
    assert.deepEqual(f.events, [])
    f.mouseEnter()
    f.tick(150)
    assert.deepEqual(f.events, [true])
    assert.equal(f.wanted.value, false)
    f.mouseLeave()
    assert.deepEqual(f.events, [true])
})

test('Tooltip Web 以悬停和焦点的并集控制显隐，Esc 关闭后保留正常的下一轮悬停', t => {
    const f = fixture(t, { trigger: 'hover' }, web)
    f.mouseEnter()
    f.tick(150)
    f.shown.value = true
    f.focusIn()
    f.click()
    f.mouseLeave()
    f.tick(3000)
    assert.deepEqual(f.events, [true])
    f.focusOut()
    f.focusIn()
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
    f.focusOut()
    f.mouseEnter()
    f.tick(150)
    assert.deepEqual(f.events, [true, false, true, false, true])
})

test('Tooltip Web 触摸的合成悬停与聚焦不会重复打开，触屏回退按点击计时', t => {
    const f = fixture(t, { trigger: 'hover', duration: 100 }, web)
    f.touchStart(touch())
    f.touchEnd({ touches: [], changedTouches: touch().touches })
    f.mouseEnter()
    f.focusIn()
    f.click()
    f.shown.value = true
    f.tick(100)
    assert.deepEqual(f.events, [true, false])
    f.tick(800)
    f.mouseEnter()
    f.tick(300)
    assert.deepEqual(f.events, [true, false, true])
})

test('Tooltip 触摸后延迟到达的失焦事件不取消自动关闭，切回鼠标可再次悬停', t => {
    const f = fixture(t, { trigger: 'hover' }, web)
    f.mouseEnter()
    f.tick(150)
    f.touchStart(touch())
    f.click()
    f.touchStart(touch())
    f.touchEnd({ touches: [], changedTouches: touch().touches })
    f.focusIn()
    f.click()
    f.shown.value = true
    f.tick(900)
    f.focusOut()
    f.tick(1100)
    assert.equal(f.wanted.value, false)
    f.mouseEnter()
    f.tick(3000)
    assert.deepEqual(f.events, [true, false, true, false, true])
})

test('Tooltip Web 鼠标长按移出、失焦和卸载取消窗口监听与等待', t => {
    const f = fixture(t, { trigger: 'longpress' }, web)
    const press = { button: 0, clientX: 0, clientY: 0 }
    f.mouseDown(press)
    window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 6, clientY: 0 }))
    f.tick(400)
    assert.deepEqual(f.events, [])
    f.mouseDown(press)
    f.tick(400)
    window.dispatchEvent(new Event('blur'))
    f.mouseDown(press)
    f.tick(399)
    f.dispose()
    f.tick(1000)
    window.dispatchEvent(new Event('mouseup'))
    assert.deepEqual(f.events, [true, false])
})

test('Tooltip 离开页面、切换触发方式或卸载后不保留点击计时', t => {
    const f = fixture(t)
    f.click()
    f.shown.value = true
    f.reset()
    f.tick(2100)
    assert.equal(f.wanted.value, false)
    f.click()
    f.props.trigger = 'manual'
    assert.equal(f.wanted.value, false)
    f.props.trigger = 'click'
    f.click()
    f.dispose()
    f.tick(2100)
    assert.deepEqual(f.events, [true, true, true])
})
