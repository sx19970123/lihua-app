import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { frameClock, mountMotionView, view } from './motion-view.mjs'

const core = 'shared/mio/motion/core/clock.ts'
const hooks = { onPageShow() {}, onPageHide() {} }
const names = ['A', 'B', 'C', 'D']

// 只替换 Motion 的时钟，进度计算、动画中断与 Vue 监听沿用组件实现。
async function timeFor(t, targets) {
    const { clock } = await import(mioSource(core, targets))
    const time = frameClock()
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    return time
}

async function steps(t, props = {}, targets) {
    const hidden = ref(false), reduced = ref(false)
    const app = await mount(t, 'steps', { items: [...names], ...props }, {
        ...hooks, useMioTheme: () => ({ isDark: false }),
        // Android 的波纹插件独立测试，步骤条的轻点逻辑使用相同的通用触摸实现。
        ...(targets?.has('APP-ANDROID') ? await import(mioSource('components/mio-steps/core/interaction.ts')) : {}),
        usePageHidden: () => hidden, useReducedMotion: () => reduced
    }, {}, targets)
    return { ...app, hidden, reduced, status: () => app.state.rows.value.map(r => r.status),
        set(values) { Object.assign(app.props, values); return nextTick() } }
}

test('Steps 显式标识严格匹配，空值、缺失、首末与逐项状态分开处理', async t => {
    const { state, props, set, status, events } = await steps(t, {
        items: [{ value: 0 }, { value: '0' }, { value: 3 }, { value: '' }, { value: -1 }], motion: 'essential'
    })
    assert.equal(state.current.value, 0)
    for (const [value, expected] of [['0', 1], [0, 0], [3, 2], ['', 3], [-1, 4], [2, -1], [null, -1], [undefined, 0]]) {
        await set({ current: value })
        assert.equal(state.current.value, expected)
        assert.deepEqual(state.frames.value.map(f => f.line), props.items.map((_, i) => +(i < expected)))
        assert.deepEqual(state.rows.value.map(r => r.isCurrent), props.items.map((_, i) => i === expected))
    }
    await set({ current: -1, status: 'finish', finishIcon: 'check' })
    assert.ok(state.rows.value.every(r => r.status === 'finish' && r.icon === 'check'))
    props.items[1].status = 'error'
    props.items[2].disabled = true
    await set({ current: 3, status: 'error' })
    assert.deepEqual(status(), ['finish', 'error', 'error', 'wait', 'wait'])
    assert.equal(state.rows.value[2].disabled, true)
    await set({ items: [] })
    assert.equal(state.current.value, -1)
    assert.equal(state.frames.value.length, 0)
    await set({ items: [{ value: 3 }] })
    assert.deepEqual(status(), ['error'])
    assert.deepEqual(events, [])
})

test('Steps 受控点选仅通知一次，移动、取消、第二触点、禁用和旧项不能误选', async t => {
    const { state: s, events, props, set } = await steps(t, { items: [{value:'a'}, {value:'b'}] })
    const touch = (x, up = false) => {
        const point = { identifier: -2, clientX: x, clientY: 10 }
        return { touches: up ? [] : [point], changedTouches: [point] }
    }
    const row = () => s.rows.value[1]
    const click = s.click
    click.select(row())
    assert.equal(events.length, 0)
    await set({ clickable: true })
    click.start(touch(0), row())
    click.end(touch(5, true))
    click.select(row())
    assert.deepEqual(events, [['click', { index: 1, value: 'b', item: { value: 'b' } }]])
    assert.equal(s.current.value, 0)
    for (const stop of [() => click.end(touch(6, true)), () => click.cancel(touch(0, true)),
        () => click.move({ ...touch(0), touches: [...touch(0).touches, {identifier: 1}] })]) {
        click.start(touch(0), row())
        stop()
        click.select(row())
    }
    click.start(touch(0), row())
    props.items[1].disabled = true
    await nextTick()
    props.items[1].disabled = false
    await nextTick()
    click.end(touch(1, true))
    click.select(row())
    const stale = row()
    await set({ items: [{value:'a'}, {value:'c'}] })
    click.select(stale)
    await set({ disabled: true })
    click.select(row())
    assert.equal(events.length, 1)
})

test('Steps 重复标识只允许第一项响应，未开始、换源和撤销按有效值定位', async t => {
    const time = await timeFor(t)
    const warn = t.mock.method(console, 'warn', () => {})
    const { state, set, events } = await steps(t, { items: [{ value: 1 }, {}, { value: '1' }], current: 1, clickable: true })
    const rows = state.rows.value
    assert.equal(state.current.value, 0)
    assert.equal(new Set(rows.map(row => row.key)).size, 3)
    assert.equal(warn.mock.calls.filter(call => call.arguments[0].includes('[mio-steps]')).length,
        process.env.NODE_ENV === 'production' ? 0 : 1)
    rows.forEach(row => state.click.select(row))
    assert.deepEqual(events.map(([, event]) => event.value), [1, '1'])
    assert.equal(state.current.value, 0)
    await set({ current: null })
    assert.ok(state.frames.value.every(f => !f.line && !f.fill && !f.ring))
    await set({ current: '1', items: [{ value: 1 }] })
    assert.equal(state.current.value, -1)
    await set({ items: [{ value: 1 }, { value: '1' }] })
    assert.equal(state.frames.value[1].ring, 1)
    assert.equal(time.frames.size, 0)
})

test('Steps 显式 process 等待填充抵达，播放时不重建整组，等宽滚动跟随方向与尺寸', async t => {
    const time = await timeFor(t)
    const items = Array.from({ length: 60 }, (_, i) => String(i))
    const { state, set } = await steps(t, { items, status: 'process', scrollable: true })
    await set({ current: 59 })
    const rows = state.rows.value
    assert.equal(state.offset.value, 59 * 96)
    assert.equal(state.trackStyle.value.width, '5760px')
    assert.equal(rows[59].foreground, state.colors.value.muted)
    assert.deepEqual(rows[59].titleStyle, {})
    const idle = rows[59].titleStyle
    for (let i = 0; i < 46; i++) {
        time.advance(16)
        assert.equal(state.rows.value, rows)
        assert.equal(rows[0].titleStyle, idle)
        assert.ok(rows.filter(row => row.frame.line > 0 && row.frame.line < 1).length <= 1)
    }
    assert.equal(rows[59].foreground, state.colors.value.foreground)
    assert.equal(rows[59].titleStyle.color, state.colors.value.title)
    assert.equal(time.frames.size, 0)
    await set({ size: 'large' })
    assert.equal(state.offset.value, 59 * 112)
    assert.equal(state.trackStyle.value.width, '6720px')
    await set({ direction: 'vertical' })
    assert.equal(state.offset.value, 0)
    assert.deepEqual(state.trackStyle.value, {})
})

test('Steps 经过中间项附近时改向，不补亮中间外环', async t => {
    const time = await timeFor(t)
    const { state, set } = await steps(t)
    await set({ current: 3 })
    time.advance(144)
    assert.ok(state.frames.value[1].line > 0 && state.frames.value[1].line < 0.2)
    assert.equal(state.frames.value[1].ring, 0)
    await set({ current: 0 })
    for (let i = 0; i < 28; i++) {
        time.advance(16)
        assert.equal(state.frames.value[1].ring, 0)
    }
    assert.equal(state.frames.value[0].ring, 1)
    assert.equal(time.frames.size, 0)
})

test('Steps 临近节点时改选，旧外环从当前亮度淡出，新外环从画面接续', async t => {
    const time = await timeFor(t)
    const { state, set } = await steps(t)
    const [, second] = state.frames.value
    await set({ current: 1 })
    time.advance(210)
    assert.equal(second.ring, 0.5)
    await set({ current: 3 })
    assert.equal(second.ring, 0.5)
    for (let i = 0; i < 7; i++) {
        const previous = second.ring
        time.advance(10)
        assert.ok(second.ring <= previous)
    }
    assert.equal(second.ring, 0)
    time.advance(500)
    await set({ current: 0 })
    time.advance(500)
    await set({ current: 3 })
    time.advance(130)
    assert.equal(second.ring, 0)
    await set({ current: 1 })
    assert.equal(second.ring, 0)
    time.advance(8)
    assert.ok(second.ring > 0 && second.ring < 1)
    time.advance(8)
    assert.equal(second.ring, 1)
    assert.equal(time.frames.size, 0)
})

test('Steps 同向改选和折返保持线头位置，整组换色和撤销不重播', async t => {
    const time = await timeFor(t)
    const { state, set } = await steps(t)
    const first = state.frames.value[0]
    const primary = state.colors.value
    await set({ current: 1 })
    time.advance(72)
    const length = first.line
    assert.ok(length > 0 && length < 1)
    await set({ current: 3 })
    assert.equal(first.line, length)
    const [task] = time.frames
    await set({ color: '#ffd43b' })
    assert.notEqual(state.colors.value.accent, primary.accent)
    assert.equal(state.rows.value[0].foreground, '#000000')
    assert.equal(first.line, length)
    await set({ color: undefined })
    assert.deepEqual(state.colors.value, primary)
    assert.equal(state.rows.value[0].foreground, primary.foreground)
    assert.deepEqual([...time.frames], [task])
    time.advance(16)
    const turningPoint = first.line
    assert.ok(turningPoint > length)
    await set({ current: 0 })
    assert.equal(first.line, turningPoint)
    time.advance(16)
    assert.ok(first.line < turningPoint)
    time.advance(500)
    assert.equal(time.frames.size, 0)
})

test('Steps 单步连线先快后慢，抵达后再渐变上色，折返沿原位置收回', async t => {
    const time = await timeFor(t)
    const { state, set } = await steps(t)
    const [from, to] = state.frames.value
    await set({ current: 1 })
    time.advance(72)
    const half = from.line
    assert.ok(half > 0.65 && half < 0.72)
    assert.equal(to.fill, 0)
    time.advance(72)
    assert.equal(from.line, 1)
    assert.equal(to.fill, 0)
    time.advance(48)
    assert.ok(Math.abs(to.fill - 0.5) < 0.001)
    time.advance(48)
    assert.equal(to.fill, 1)
    assert.equal(to.ring, 1)
    assert.equal(time.frames.size, 0)
    await set({ current: 0 })
    time.advance(168)
    assert.ok(Math.abs(from.line - half) < 0.001)
    await set({ current: 1 })
    assert.ok(Math.abs(from.line - half) < 0.001)
    time.advance(170)
    assert.equal(time.frames.size, 0)
    assert.equal(to.ring, 1)
})

for (const target of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'WEB', 'MP-WEIXIN']) {
    const targets = new Set(target.startsWith('APP') ? ['APP', target] : [target])
    test(target + ' Steps 连线先行、节点渐变、跨步无中间外环，折返和卸载释放任务', async t => {
        const time = await timeFor(t, targets)
        const { state, set, unmount, events } = await steps(t, {}, targets)
        const frames = state.frames.value
        assert.equal(time.frames.size, 0)
        await set({ current: 3 })
        time.advance(48)
        assert.equal(time.frames.size, 1)
        assert.ok(frames[0].line > 0 && frames[0].line < 1)
        assert.equal(frames[1].fill, 0)
        time.advance(60)
        assert.equal(frames[0].line, 1)
        assert.ok(frames[1].fill > 0 && frames[1].fill < 1)
        const partial = frames[1].fill
        await set({ current: 0 })
        assert.equal(frames[1].fill, partial)
        time.advance(45)
        assert.ok(frames[1].fill < partial)
        time.advance(600)
        assert.equal(time.frames.size, 0)
        assert.deepEqual(frames.map(f => f.line), [0, 0, 0, 0])
        await set({ current: 3 })
        for (let i = 0; i < 26; i++) {
            time.advance(16)
            assert.equal(frames[1].ring + frames[2].ring, 0)
            assert.ok(frames.filter(f => f.line > 0 && f.line < 1).length <= 1)
        }
        assert.equal(time.frames.size, 0)
        assert.deepEqual(frames.map(f => f.ring), [0,0,0,1])
        assert.deepEqual(frames.map(f => f.line), [1,1,1,0])
        assert.ok(frames.every(f => f.fill === 1))
        await set({ current: 1 })
        time.advance(175)
        assert.ok(frames[2].line === 0 && frames[1].line === 1)
        unmount()
        assert.equal(time.frames.size, 0)
        assert.deepEqual(events, [])
    })
}

test('Steps 等值数据不重播，结构变动直接对齐，隐藏、减少动效和恢复不补播', async t => {
    const time = await timeFor(t)
    const items = names.map(value => ({ value, title: value }))
    const { state, set, props, hidden, reduced } = await steps(t, { items, current: 'A' })
    const other = await steps(t)
    await set({ current: 'C' })
    time.advance(90)
    const f = state.frames.value, task = [...time.frames][0]
    for (let i = 0; i < 10; i++) {
        await set({ items: items.map(item => ({ ...item })), rootStyle: { width: '80%' } })
        assert.equal(state.frames.value, f)
        assert.equal([...time.frames][0], task)
    }
    await other.set({ current: 2 })
    assert.equal(time.frames.size, 2)
    props.items.unshift({ value: 'X' })
    await nextTick()
    assert.equal(state.current.value, 3)
    assert.equal(state.frames.value[3].ring, 1)
    assert.equal(time.frames.size, 1)
    other.unmount()
    props.items.reverse()
    await nextTick()
    assert.equal(state.current.value, 1)
    assert.equal(time.frames.size, 0)
    for (const flag of [hidden, reduced]) {
        await set({ current: 'D' })
        time.advance(40)
        flag.value = true
        await nextTick()
        assert.equal(time.frames.size, 0)
        await set({ current: 'A' })
        flag.value = false
        await nextTick()
        assert.equal(time.frames.size, 0)
        assert.equal(state.frames.value[3].ring, 1)
    }
    await set({ current: 'B' })
    await set({ direction: 'vertical' })
    assert.equal(time.frames.size, 0)
    await set({ current: 'C', motion: 'essential' })
    assert.equal(time.frames.size, 0)
})

test('Steps 应用、局部和实例配置逐层覆盖撤销，兄弟不串色或状态', async t => {
    const component = await loadComponent(mioSource('components/mio-steps/mio-steps.uvue'), hooks)
    const local = ref({ steps: { size: 'small', variant: 'dot', disabled: true } })
    const a = configNode(component, { items: names, disabled: false, variant: 'avatar' })
    const b = configNode(component, { items: names })
    mountConfigTree(t, () => h('view', [h(Provider, { config: local.value }, a.render), b.render()]),
        { steps: { variant: 'number', motion: 'essential', platform: { app: { size: 'large' } } } })
    const read = s => [s.disabled.value, s.variant.value, s.size.value, s.instant.value]
    assert.deepEqual(read(a.state), [false, 'avatar', 'small', true])
    a.props.disabled = a.props.variant = undefined
    await nextTick()
    assert.deepEqual(read(a.state), [true, 'dot', 'small', true])
    assert.deepEqual(read(b.state), [false, 'number', 'large', true])
    local.value = undefined
    await nextTick()
    assert.deepEqual(read(a.state), read(b.state))
})

test('Steps 纵向仅追加逐项内容，头像无覆盖，空列表不创建滚动窗口', async () => {
    const window = await view('mio-steps/parts/steps-window')
    const ink = await view('mio-steps/parts/step-ink')
    const Steps = await view('mio-steps/mio-steps', { ...hooks, useReducedMotion: () => ref(false) }, { 'steps-window': window, 'step-ink': ink })
    const items = [{value:0,title:'甲'}, {value:'0',title:'乙'}]
    const list = []
    const slots = Object.fromEntries(['title','description','icon','extra','content'].map(key =>
        [key, scope => { list.push([key,scope.value,scope.index,scope.isCurrent]); return h('text',key) }]))
    const show = props => renderToString(h(Steps, { items, current:'0', ...props }, slots))
    const horizontal = await show({ scrollable: true })
    assert.match(horizontal, /scroll-view/)
    assert.match(horizontal, /scroll-left="96"/)
    assert.equal(list.length, 8)
    list.length = 0
    const vertical = await show({ direction:'vertical', variant:'avatar', scrollable:true })
    assert.doesNotMatch(vertical, /scroll-view|mio-steps-disc/)
    assert.equal(list.length,10)
    assert.deepEqual(list.filter(r => r[0] === 'content'), [['content',0,0,false],['content','0',1,true]])
    assert.doesNotMatch(await show({ items: [], scrollable:true }), /mio-steps-item|scroll-view/)
})

test('Steps 线头预留外环间距，横纵节点从等待色原地渐变到激活色', async () => {
    const Ink = await view('mio-steps/parts/step-ink')
    const { stepMetrics, stepColors } = await import(mioSource('components/mio-steps/core/model.ts'))
    const { mix } = await import(mioSource('utils/mio/components/color.ts'))
    for (const variant of ['number', 'dot', 'avatar']) {
        for (const size of ['small', 'medium', 'large']) {
            const metrics = stepMetrics(variant, size, true)
            assert.equal(metrics.inset - metrics.ringDiameter / 2, 4)
            assert.equal(metrics.inset - metrics.diameter / 2, 8)
            assert.ok(metrics.hit >= 44)
        }
    }
    for (const [variant, vertical, dark] of [['number', false, false], ['dot', true, true]]) {
        const metrics = stepMetrics(variant, 'medium', true)
        const colors = stepColors('#008276', dark)
        const idle = variant === 'number' ? colors.wait : colors.dot
        const draw = (fill, props = {}) => renderToString(h(Ink, {
            metrics, colors, vertical, last: false, status: 'process', isCurrent: true, dim: false, fixed: false,
            frame: { fill, line: 0, ring: 0 }, ...props
        }))
        const half = await draw(0.5)
        for (const side of vertical ? ['top', 'bottom'] : ['left', 'right']) {
            assert.ok(half.includes('margin-' + side + ':' + metrics.inset + 'px'))
        }
        assert.doesNotMatch(half, /mio-steps-wash|translate[XY]/)
        const background = html => html.match(/mio-steps-disc[^>]*background-color:([^;"]+)/)?.[1]
        assert.equal(background(await draw(0)), idle)
        assert.equal(background(half), mix(idle, colors.accent, 50))
        assert.equal(background(await draw(1)), colors.accent)
        assert.equal(background(await draw(1, { fixed: true, status: 'wait' })), idle)
        assert.equal(background(await draw(0, { fixed: true, status: 'error' })), colors.danger)
    }
})

test('Steps 横纵连线仅用纯色填充，头像不画底色，末项完成时不再保留外环和尾线', async () => {
    const Ink = await view('mio-steps/parts/step-ink')
    const { stepMetrics, stepColors } = await import(mioSource('components/mio-steps/core/model.ts'))
    const frame = { line: 0.5, fill: 1, ring: 0 }
    const colors = stepColors(undefined, false)
    const draw = props => renderToString(h(Ink, {
        frame, metrics: stepMetrics('number', 'medium', true), colors,
        last: false, vertical: false, isCurrent: false, dim: false, status: 'finish', fixed: false, ...props
    }))
    for (const vertical of [false, true]) {
        const active = await draw({ vertical })
        const fill = active.match(/mio-steps-fill[^>]*><\/view>/)?.[0]
        assert.ok(fill?.includes('background-color:' + colors.accent))
        assert.ok(fill.includes(vertical ? 'height:50%' : 'width:50%'))
        assert.doesNotMatch(active, /linear-gradient/)
    }
    const end = { line: 0, fill: 1, ring: 1 }
    const avatar = await draw({ last: true, isCurrent: true, status: 'process', frame: end, metrics: stepMetrics('avatar', 'large', true) })
    assert.match(avatar, /mio-steps-ring/)
    assert.doesNotMatch(avatar, /mio-steps-(span|wash|disc)/)
    assert.doesNotMatch(await draw({ last: true, frame: end, isCurrent: true }), /mio-steps-(span|ring)/)
})

test('Steps 重新开始时已完成的外环不闪回，按住圆点不影响轨道', async t => {
    const time = await timeFor(t)
    const ink = await view('mio-steps/parts/step-ink')
    const window = await view('mio-steps/parts/steps-window')
    const Steps = await view('mio-steps/mio-steps', { ...hooks, useReducedMotion: () => ref(false) },
        { 'steps-window': window, 'step-ink': ink })
    const current = ref(3), status = ref('process')
    const { find } = await mountMotionView(t, () => ({
        render: () => h(Steps, { items: names, variant: 'dot', clickable: true, current: current.value, status: status.value })
    }))
    assert.ok(find('mio-steps-ring'))
    status.value = 'finish'
    await nextTick()
    assert.equal(find('mio-steps-ring'), null)
    current.value = 0
    status.value = 'process'
    await nextTick()
    time.advance(16)
    await nextTick()
    assert.equal(find('mio-steps-ring'), null)
    time.advance(500)
    await nextTick()
    assert.ok(find('mio-steps-ring'))
    const hit = find('mio-steps-hit')
    const point = { identifier: 1, clientX: 2, clientY: 3 }
    hit.onTouchstart({ touches: [point], changedTouches: [point] })
    await nextTick()
    assert.match(find('mio-steps-origin').class, /mio-steps-dim/)
    assert.doesNotMatch(find('mio-steps-paint').class, /mio-steps-dim/)
    hit.onTouchcancel({ touches: [], changedTouches: [point] })
    await nextTick()
    assert.doesNotMatch(find('mio-steps-origin').class, /mio-steps-dim/)
})

test('Steps 异常仅覆盖所在节点和外环，经过的线保留流程色，换主题不改变路径', async t => {
    const Ink = await view('mio-steps/parts/step-ink')
    const dark = ref(false)
    const { state, props } = await mount(t, 'steps', {
        items: [{ title: '提交', status: 'error' }, { title: '复核' }, { title: '完成' }],
        current: 1, color: '#ffd43b'
    }, { ...hooks, useMioTheme: () => ({ get isDark() { return dark.value } }) })
    const render = row => renderToString(h(Ink, {
        metrics: state.metrics.value, colors: state.colors.value, frame: row.frame, vertical: false, last: row.last,
        isCurrent: row.isCurrent, dim: false, fixed: row.fixed, status: row.status
    }))
    const background = (html, part) => html.match(new RegExp('mio-steps-' + part + '[^>]*background-color:([^;"]+)'))?.[1]
    for (const isDark of [false, true]) {
        dark.value = isDark
        props.status = 'process'
        await nextTick()
        const colors = state.colors.value
        const [past, current] = state.rows.value
        const previous = await render(past)
        assert.equal(background(previous, 'fill'), colors.accent)
        assert.equal(background(previous, 'disc'), colors.danger)
        assert.equal(past.foreground, colors.errorForeground)
        assert.equal(background(await render(current), 'ring'), colors.ring)
        assert.equal(current.foreground, '#000000')
        props.status = 'error'
        await nextTick()
        const error = state.rows.value[1]
        assert.equal(background(await render(error), 'ring'), colors.errorRing)
        assert.equal(error.foreground, colors.errorForeground)
        assert.deepEqual(state.frames.value.map(frame => frame.line), [1, 0, 0])
    }
})
