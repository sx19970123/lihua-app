import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, reactive, ref } from 'vue'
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
    const trigger = scope.run(() => platform.useTooltipTrigger(props, value => events.push(value), shown))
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

test('Tooltip Web 以悬停和焦点的并集控制显隐，Esc 关闭后保留正常的下一轮悬停', t => {
    const f = fixture(t, { trigger: 'hover' }, web)
    f.mouseEnter()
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
