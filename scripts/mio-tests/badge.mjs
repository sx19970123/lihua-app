import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, ref, shallowRef } from 'vue'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const { badgeColors, badgePosition, resolveBadge } = await import(mioSource('components/mio-badge/core/model.ts'))
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const file = mioSource('components/mio-badge/mio-badge.uvue')
const lifecycle = { onPageHide() {}, onPageShow() {} }

test('Badge 数字、字符串、圆点和自定义角标按内容判重，封顶时不再触发数字更新', () => {
    const config = { get: assert.fail }
    const read = (value, max = 99, showZero = false) => resolveBadge({ value, max, showZero }, false, config)
    for (const value of [undefined, null, NaN, Infinity, -1, 0, -0, '', ' \t']) assert.equal(read(value), null)
    assert.equal(read(-1, 99, true), null)
    assert.deepEqual(read(0, 9, true), { kind: 'number', amount: 0, plus: false })
    for (const text of ['0', '003', 'NEW', '  新  ', '1000']) assert.deepEqual(read(text, 0), { kind: 'text', text })
    assert.deepEqual(read(1.5), { kind: 'number', amount: 1.5, plus: false })
    assert.deepEqual(read(9, 9), { kind: 'number', amount: 9, plus: false })
    assert.deepEqual(read(9, 0), { kind: 'number', amount: 0, plus: true })
    assert.deepEqual(read(12, 5.9), { kind: 'number', amount: 5, plus: true })
    const capped = read(100)
    assert.deepEqual(capped, { kind: 'number', amount: 99, plus: true })
    for (const max of [-1, NaN, Infinity, 99]) assert.equal(resolveBadge({ value: 128, max }, false, config, capped), capped)
    assert.deepEqual(resolveBadge({ value: 0, dot: true }, false, config), { kind: 'dot' })
    assert.deepEqual(resolveBadge({ value: 120, dot: true }, true, config), { kind: 'custom' })
})

test('Badge 只在显示数字时读取上限，只有零值才检查 showZero', () => {
    const reads = []
    const config = { get(key) { reads.push(key); return key === 'max' ? 9 : false } }
    const read = (props, slot = false) => resolveBadge(props, slot, config)
    const ignored = { get value() { assert.fail('圆点和自定义角标无需读取 value') } }
    read(ignored, true)
    ignored.dot = true
    read(ignored)
    read({ value: '007' })
    read({ value: -1 })
    read({ value: 0, showZero: false })
    assert.deepEqual(reads, [])
    assert.equal(read({ value: 0 }), null)
    assert.deepEqual(reads, ['showZero'])
    reads.length = 0
    assert.deepEqual(read({ value: 20 }), { kind: 'number', amount: 9, plus: true })
    assert.deepEqual(reads, ['max'])
})

test('Badge 四角与偏移使用同一组屏幕坐标，浅色底自动选深色文字', () => {
    assert.deepEqual(badgePosition(), { right: '-4px', top: '-4px' })
    assert.deepEqual(badgePosition('top-right', [4, -2]), { right: '-8px', top: '-6px' })
    assert.deepEqual(badgePosition('top-left', [4, -2]), { left: '0px', top: '-6px' })
    assert.deepEqual(badgePosition('bottom-left', [4, -2]), { left: '0px', bottom: '-2px' })
    assert.deepEqual(badgePosition('bottom-right', [-6, -6]), { right: '2px', bottom: '2px' })
    assert.deepEqual(badgePosition('top-left', [Infinity, NaN]), { left: '-4px', top: '-4px' })
    for (const dark of [false, true]) {
        assert.deepEqual(badgeColors('', dark), { background: {}, ink: '#ffffff' })
        assert.equal(badgeColors('primary', dark).ink, '#ffffff')
    }
    assert.notEqual(badgeColors('#ffe287', false).ink, '#ffffff')
})

/** 挂载真实模板、Provider 与 CountTo，两个组件共用同一测试时钟。 */
async function preview(t, input = {}, options) {
    const props = reactive(input), config = shallowRef(options)
    const anchor = ref(false), custom = ref(false), mounted = ref(true)
    let badge, digits
    const host = await mountMotionView(t, async (_, createMotion) => {
        const bindings = { ...lifecycle, createMotion }
        const Count = await view('mio-count-to/mio-count-to', bindings)
        const Badge = await view('mio-badge/mio-badge', bindings, {
            'mio-config-provider': Provider,
            'mio-count-to': { ...Count, setup(input, ctx) { return digits = Count.setup(input, ctx) } }
        })
        const Root = { ...Badge, setup(input, ctx) { return badge = Badge.setup(input, ctx) } }
        return { render: () => h(Provider, { config: config.value }, () => mounted.value && h(Root, { ...props }, {
            default: anchor.value ? () => h('anchor') : undefined,
            badge: custom.value ? () => h('custom') : undefined
        })) }
    })
    await nextTick()
    // 首挂和 App 等宽滚动需要先取得本次渲染后的节点。
    async function advance(ms) {
        await nextTick()
        await nextTick()
        await host.advance(ms)
    }
    return { ...host, advance, badge, props, config, anchor, custom, mounted, get digits() { return digits } }
}

test('Badge 首次挂载从小到大并轻微过冲，数字更新只滚动 CountTo，锚点不参与缩放', async t => {
    const p = await preview(t, { value: 9 })
    const mark = p.find('mio-badge-mark')
    const number = p.find('mio-count-to')
    assert.ok(number)
    assert.equal(p.find('mio-badge-border'), null)
    assert.match(mark.style.transform, /scale\(0.4, 0.4\)/)
    assert.equal(mark.style.opacity, '0')
    assert.equal(p.digits.layout.value.glyphs.length, 1)
    await p.advance(160)
    assert.match(mark.style.transform, /scale\(1.06, 1.06\)/)
    await p.advance(120)
    assert.match(mark.style.transform, /scale\(1, 1\)/)
    assert.equal(mark.style.opacity, '1')
    assert.equal(p.frames.size, 0)
    p.anchor.value = true
    p.props.value = 10
    await nextTick()
    assert.ok(p.find('mio-badge-attached'))
    assert.equal(p.find('anchor').style.transform, undefined)
    assert.equal(p.find('mio-count-to'), number)
    await p.advance(64)
    assert.ok(p.frames.size > 0)
    assert.match(mark.style.transform, /scale\(1, 1\)/)
    await p.advance(200)
    assert.equal(p.digits.layout.value.glyphs.map(g => g.char).join(''), '10')
    assert.equal(p.frames.size, 0)
})

test('Badge 99 与 99+ 仅过渡加号，封顶时不重开播放器，反向沿用当前宽度', async t => {
    const p = await preview(t, { value: 99 })
    await p.advance(300)
    const digits = p.digits.layout.value
    p.props.value = 100
    await nextTick()
    await p.advance(48)
    const at = p.badge.plus.value
    assert.ok(at > 0 && at < 1)
    assert.ok(p.find('mio-badge-plus'))
    const current = [...p.frames]
    assert.equal(current.length, 1)
    p.props.value = 128
    await nextTick()
    assert.deepEqual([...p.frames], current)
    p.props.value = 99
    await nextTick()
    assert.equal(p.badge.plus.value, at)
    await p.advance(150)
    assert.equal(p.find('mio-badge-plus'), null)
    p.props.value = 199
    await nextTick()
    await p.advance(160)
    for (let i = 0; i < 100; i++) {
        p.props.value++
        await nextTick()
    }
    assert.equal(p.digits.layout.value, digits)
    assert.equal(p.badge.plus.value, 1)
    assert.equal(p.frames.size, 0)
})

test('Badge 圆点收起数字时保留原节点，反向接续并展示最新数，静止后卸载数字', async t => {
    const p = await preview(t, { value: 39 })
    await p.advance(300)
    const count = p.find('mio-count-to')
    p.props.dot = true
    await nextTick()
    await p.advance(60)
    const pill = p.badge.pill.value
    assert.ok(pill > 0 && pill < 1)
    assert.equal(p.find('mio-count-to'), count)
    Object.assign(p.props, { value: 42, dot: false })
    await nextTick()
    assert.equal(p.badge.pill.value, pill)
    await p.advance(230)
    assert.equal(p.badge.pill.value, 1)
    assert.equal(p.digits.layout.value.glyphs.map(g => g.char).join(''), '42')
    p.props.dot = true
    await nextTick()
    await p.advance(201)
    assert.ok(p.find('mio-badge-dot'))
    assert.equal(p.find('mio-count-to'), null)
    p.props.value = 89
    await nextTick()
    assert.equal(p.frames.size, 0)
    p.props.dot = false
    await nextTick()
    await p.advance(201)
    assert.equal(p.digits.layout.value.glyphs.map(g => g.char).join(''), '89')
    assert.equal(p.frames.size, 0)
})

test('Badge 清零保留末帧后卸载，中途重开沿用原缩放，完成后再出现从小开始', async t => {
    const p = await preview(t, { value: 0 })
    assert.equal(p.frames.size, 0)
    assert.equal(p.find('mio-badge-mark'), null)
    p.props.value = 1
    await nextTick()
    await p.advance(300)
    const mark = p.find('mio-badge-mark')
    p.props.value = 0
    await nextTick()
    await p.advance(60)
    assert.equal(p.badge.content.value.amount, 1)
    const pose = mark.style.transform
    assert.notEqual(pose, undefined)
    assert.ok(Number(mark.style.opacity) > 0 && Number(mark.style.opacity) < 1)
    p.props.value = 8
    await nextTick()
    assert.equal(p.find('mio-badge-mark'), mark)
    assert.equal(mark.style.transform, pose)
    await p.advance(400)
    assert.equal(p.badge.content.value.amount, 8)
    assert.equal(mark.style.opacity, '1')
    p.props.value = 0
    await nextTick()
    await p.advance(150)
    assert.equal(p.find('mio-badge-mark'), null)
    assert.equal(p.frames.size, 0)
    p.props.value = 9
    await nextTick()
    await nextTick()
    assert.match(p.find('mio-badge-mark').style.transform, /scale\(0.4, 0.4\)/)
    p.mounted.value = false
    await nextTick()
    assert.equal(p.frames.size, 0)
})

test('Badge 配置逐层覆盖和撤销保留 0 与 false，兄弟实例独立', async t => {
    const root = reactive({ motion: 'essential', badge: {} })
    const local = ref()
    const Badge = await loadComponent(file, { ...lifecycle, createMotion: assert.fail })
    const a = configNode(Badge, { value: 120 })
    const b = configNode(Badge, { value: 120 })
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: local.value }, a.render), b.render()
    ]), root)
    const read = () => [a, b].map(item => item.state.content.value?.amount)
    const check = async (one, two = 9) => {
        await nextTick()
        assert.deepEqual(read(), [one, two])
        assert.equal(a.state.plus.value, 1)
    }
    await check(99, 99)
    root.badge = { max: 9, showZero: true, bordered: true, platform: { app: { frameRate: 'maximum' } } }
    await check(9)
    local.value = { badge: { max: 5 } }
    await check(5)
    a.props.max = 0
    await check(0)
    a.props.max = undefined
    await check(5)
    local.value = undefined
    await check(9)
    assert.equal(a.state.digitConfig.value.countTo.frameRate, 'maximum')
    Object.assign(a.props, { value: 0, showZero: false, bordered: false })
    await nextTick()
    assert.equal(a.state.content.value, null)
    assert.equal(a.state.bordered.value, false)
    delete a.props.showZero
    delete a.props.bordered
    await nextTick()
    assert.equal(a.state.content.value.amount, 0)
    assert.equal(a.state.bordered.value, true)
    a.props.value = 120
    root.badge = undefined
    await check(99, 99)
    assert.equal(a.state.bordered.value, false)
})

test('Badge 切换自定义插槽、文字与圆点不残留数字或描边，外层样式可独立撤销', async t => {
    const p = await preview(t, { value: 9, dot: true, bordered: true }, { motion: 'essential' })
    assert.ok(p.find('mio-badge-dot'))
    assert.ok(p.find('mio-badge-border'))
    p.custom.value = true
    p.props.rootClass = 'outline'
    p.props.rootStyle = 'padding:12px'
    await nextTick()
    assert.ok(p.find('custom'))
    assert.ok(p.find('outline'))
    assert.equal(p.badge.resolvedRootStyle.value.padding, '12px')
    assert.equal(p.find('mio-badge-border'), null)
    assert.equal(p.find('mio-badge-face'), null)
    p.custom.value = false
    delete p.props.rootStyle
    Object.assign(p.props, { dot: false, value: '007' })
    await nextTick()
    assert.deepEqual(p.badge.resolvedRootStyle.value, {})
    assert.ok(p.find('outline'))
    assert.equal(p.find('custom'), null)
    assert.ok(p.find('mio-badge-text'))
    assert.equal(p.find('mio-count-to'), null)
    assert.equal(p.badge.content.value.text, '007')
    delete p.props.rootClass
    p.props.value = 0
    await nextTick()
    assert.equal(p.find('outline'), null)
    assert.equal(p.find('mio-badge-mark'), null)
    assert.equal(p.frames.size, 0)
})

test('Badge 局部关闭动效时同步停止数字和外壳，恢复时不重播；改值不重建配置', async t => {
    const p = await preview(t, { value: 9 }, { badge: { motion: 'full', frameRate: 'maximum' } })
    const initial = p.badge.digitConfig.value
    await p.advance(45)
    p.props.value = 10
    await p.advance(30)
    assert.ok(p.frames.size >= 2)
    assert.equal(p.badge.digitConfig.value, initial)
    p.config.value = { badge: { motion: 'essential' } }
    await nextTick()
    assert.equal(p.frames.size, 0)
    assert.equal(p.find('mio-badge-mark').style.opacity, '1')
    assert.equal(p.digits.layout.value.glyphs.map(g => g.char).join(''), '10')
    for (const value of [0, 1, 99, 100, 98]) {
        p.props.value = value
        await p.advance(5)
        assert.equal(p.frames.size, 0)
    }
    p.config.value = {}
    await p.advance(30)
    assert.equal(p.frames.size, 0)
    p.props.value = 120
    await p.advance(20)
    assert.ok(p.frames.size > 0)
    p.mounted.value = false
    await nextTick()
    assert.equal(p.frames.size, 0)
})

test('Badge 形态变换中清零沿用当前轮廓，退场时不闪回完整胶囊', async t => {
    const p = await preview(t, { value: 19 })
    await p.advance(300)
    p.props.dot = true
    await p.advance(44)
    const pose = p.badge.faceStyle.value
    assert.ok(pose.maxWidth)
    Object.assign(p.props, { value: 0, dot: false })
    await nextTick()
    assert.deepEqual(p.badge.faceStyle.value, pose)
    await p.advance(150)
    assert.equal(p.frames.size, 0)
    assert.equal(p.find('mio-badge-mark'), null)
})

test('Badge 原生节点不可写时直接展示，关闭后可用新节点重试', async t => {
    const time = frameClock()
    const bad = await mount(t, 'badge', { value: 0 }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    bad.state.mark.value = {}
    bad.props.value = 1
    await nextTick()
    await nextTick()
    assert.equal(bad.state.hiddenStart.value, false)
    assert.equal(bad.state.content.value.amount, 1)
    assert.equal(time.frames.size, 0)
    bad.props.value = 0
    await nextTick()
    assert.equal(bad.state.content.value, null)
    bad.state.mark.value = { style: { setProperty() {} } }
    bad.props.value = 2
    await nextTick()
    await nextTick()
    assert.equal(time.frames.size, 1)
    bad.unmount()
    assert.equal(time.frames.size, 0)
})

test('Badge 同页重挂复用显隐回调，离页期间挂载不入场，返回不补播', async t => {
    const time = frameClock(), hides = [], shows = []
    const Badge = await loadComponent(file, {
        onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) },
        createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    const item = configNode(Badge), visible = ref(true)
    mountConfigTree(t, () => visible.value ? item.render() : null)
    visible.value = false
    await nextTick()
    hides[0]()
    item.props.dot = true
    visible.value = true
    await nextTick()
    item.state.mark.value = { style: { setProperty() {} } }
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [1, 1])
    assert.equal(item.state.content.value.kind, 'dot')
    assert.equal(item.state.hiddenStart.value, false)
    assert.equal(time.frames.size, 0)
    shows[0]()
    await nextTick()
    assert.equal(time.frames.size, 0)
    item.props.dot = false
    await nextTick()
    assert.equal(time.frames.size, 1)
    hides[0]()
    assert.equal(time.frames.size, 0)
    assert.equal(item.state.content.value, null)
})

test('Badge 离屏、后台和卸载释放观察器与播放，过期的可见性通知不打断新动画', async t => {
    const original = { document: globalThis.document, Element: globalThis.Element, IntersectionObserver: globalThis.IntersectionObserver }
    const signals = new Set(), observers = new Set()
    globalThis.Element = class { style = { setProperty(key, value) { this[key] = value } } }
    globalThis.IntersectionObserver = class {
        constructor(notify) { this.notify = notify }
        observe() { observers.add(this) }
        disconnect() { observers.delete(this) }
    }
    globalThis.document = {
        hidden: false,
        addEventListener(_, callback) { signals.add(callback) },
        removeEventListener(_, callback) { signals.delete(callback) }
    }
    t.after(() => {
        for (const [key, value] of Object.entries(original)) {
            if (value === undefined) delete globalThis[key]
            else globalThis[key] = value
        }
    })
    const time = frameClock()
    let hide, show
    const p = await mount(t, 'badge', {}, {
        useMioTheme: () => ({ isDark: false }),
        onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn },
        createMotion: () => createMotionEngine({}, undefined, time.clock)
    }, {}, new Set(['WEB']))
    const idle = () => assert.equal(time.frames.size + observers.size + signals.size, 0)
    p.state.mark.value = new Element()
    p.props.value = 9
    await nextTick()
    await nextTick()
    await nextTick()
    assert.equal(observers.size, 1)
    assert.equal(signals.size, 1)
    const [old] = observers
    old.notify([{ isIntersecting: false }])
    await nextTick()
    idle()
    assert.equal(p.state.mark.value.style.opacity, '1')
    p.props.dot = true
    await nextTick()
    time.advance(30)
    old.notify([{ isIntersecting: false }])
    await nextTick()
    assert.equal(time.frames.size, 1)
    document.hidden = true
    for (const signal of signals) signal()
    await nextTick()
    idle()
    assert.equal(p.state.content.value.kind, 'dot')
    Object.assign(p.props, { dot: false, value: 200 })
    await nextTick()
    assert.equal(p.state.plus.value, 1)
    idle()
    document.hidden = false
    p.props.value = 99
    await nextTick()
    assert.equal(time.frames.size, 1)
    hide()
    await nextTick()
    idle()
    p.props.value = 0
    await nextTick()
    show()
    await nextTick()
    assert.equal(p.state.content.value, null)
    idle()
    p.props.value = 1
    await nextTick()
    await nextTick()
    await nextTick()
    assert.equal(observers.size, 1)
    p.unmount()
    idle()
})

test('Badge 系统减少动态效果同时控制初始显示、显隐和内部数字，恢复时不补播', async t => {
    const previous = globalThis.matchMedia, listeners = new Set()
    const media = {
        matches: true, addEventListener(_, fn) { listeners.add(fn) }, removeEventListener(_, fn) { listeners.delete(fn) }
    }
    globalThis.matchMedia = () => media
    t.after(() => {
        if (previous) globalThis.matchMedia = previous
        else delete globalThis.matchMedia
    })
    const p = await preview(t, { value: 1 }, { badge: { motion: 'full' } })
    assert.equal(p.badge.hiddenStart.value, false)
    assert.equal(p.frames.size, 0)
    p.props.value = 9
    await p.advance(20)
    assert.equal(p.frames.size, 0)
    const change = reduce => {
        media.matches = reduce
        for (const notify of listeners) notify()
    }
    change(false)
    p.props.value = 123
    await p.advance(30)
    assert.ok(p.frames.size >= 2)
    change(true)
    await nextTick()
    assert.equal(p.frames.size, 0)
    assert.equal(p.badge.plus.value, 1)
    assert.equal(p.digits.layout.value.glyphs.map(g => g.char).join(''), '99')
    p.props.value = 0
    await nextTick()
    assert.equal(p.find('mio-badge-mark'), null)
    change(false)
    await p.advance(400)
    assert.equal(p.frames.size, 0)
    p.mounted.value = false
    await nextTick()
    assert.equal(listeners.size, 0)
})

for (const path of ['ios', 'android', 'harmony']) {
    test('Badge ' + path + ' 整段显隐只提交一个节点，改值不重播，反向与卸载后忽略旧回调', async t => {
        const time = frameClock(), plans = [], stopped = [], elements = []
        const bridge = createBridge({
            prepareMotionNode(_, node) { elements.push(node); return true },
            playMotion(id, json, done) { plans.push({ id, ...JSON.parse(json), done }); return true },
            stopMotion(id) { stopped.push(id) }
        }, path)
        const node = { style: { setProperty(key, value) { this[key] = value } } }
        const Badge = await loadComponent(file, { ...lifecycle, createMotion: () => createMotionEngine({}, bridge, time.clock) })
        const p = configNode(Badge, { value: 9 })
        const config = reactive({ frameRate: 'system', badge: { frameRate: 'maximum' } })
        mountConfigTree(t, p.render, config)
        p.state.mark.value = node
        await nextTick()
        assert.equal(plans.length, 1)
        assert.equal(plans[0].preferHighFrameRate, true)
        assert.equal(time.frames.size, 0)
        time.advance(60)
        p.props.value = 10
        delete config.badge.frameRate
        await nextTick()
        assert.equal(plans.length, 1)
        assert.equal(p.state.digitConfig.value.countTo.frameRate, 'system')
        p.props.value = 0
        await nextTick()
        assert.equal(plans[1].preferHighFrameRate, false)
        time.advance(50)
        p.props.value = 12
        await nextTick()
        assert.equal(plans.length, 3)
        assert.deepEqual(stopped, [plans[0].id, plans[1].id])
        assert.deepEqual(elements, [node, node, node])
        plans[0].done('')
        plans[1].done('')
        assert.equal(p.state.content.value.amount, 12)
        plans[2].done('')
        assert.equal(node.style.opacity, '1')
        assert.equal(time.frames.size, 0)
        p.props.value = 0
        await nextTick()
        assert.equal(plans.length, 4)
        // mountConfigTree 的卸载钩子先执行，再模拟迟到的原生通知。
        t.after(() => {
            assert.equal(stopped.at(-1), plans[3].id)
            plans[3].done('')
            assert.equal(p.state.content.value.amount, 12)
            assert.equal(time.frames.size, 0)
        })
    })
}
