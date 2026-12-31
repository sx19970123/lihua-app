import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import { nextTick } from 'vue'
import { mioSource, mount, preprocess } from './runtime.mjs'

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' 与 ' + expected + ' 不符')
const weixin = new Set(['MP-WEIXIN'])
const container = 'shared/mio/weixin-drag-view.uvue'
const wxs = readFileSync(mioSource('shared/mio/motion/platform/weixin/motion-drag.wxs'), 'utf8')
const { createMotion, onMotionDrag } = await import(mioSource('shared/mio/motion/index.ts', weixin))

// 按微信的组件作用域隔离查找。每个实例都使用相同的两个本地 id。
async function view(t, control = null, missing = false) {
    const host = await mount(t, container, { trackStyle: {}, thumbStyle: {} }, {}, {}, weixin)
    const module = { exports: {} }, state = {}, messages = [], commands = []
    runInNewContext(wxs, { module, Date })
    const wx = module.exports
    const vertical = !!control?.props.vertical
    const position = name => {
        const style = layers[name].style
        const anchor = vertical ? style.top : style.left
        if (anchor?.endsWith('%')) return parseFloat(anchor) * length / 100
        const text = style.transform || ''
        const xy = text.match(/translate\(([-.\de+]+)px, ([-.\de+]+)px\)/)
        return xy ? Number(xy[vertical ? 2 : 1]) : 0
    }
    let length = control?.state.viewPlan.value.length ?? 300
    const inset = control?.state.viewPlan.value.inset ?? 44
    const field = () => ({ left: -22, top: -22, width: vertical ? 44 : length + inset, height: vertical ? length + inset : 44 })
    const layers = {}
    for (const name of ['thumb', 'fill']) {
        const style = { setProperty(key, value) { style[key] = value }, getPropertyValue: key => style[key] ?? '' }
        host.state[name].value = layers[name] = {
            style, getAttribute: key => key === 'id' ? name : null,
            setStyle: values => Object.assign(style, values),
            getBoundingClientRect: () => ({ left: (vertical ? 0 : position(name)) - 22, top: (vertical ? position(name) : 0) - 22,
                width: 44, height: 44 })
        }
    }
    const instance = host.state.area.value = {
        getState: () => state, getBoundingClientRect: field, requestAnimationFrame: cb => setTimeout(cb, 16)
    }
    const owner = {
        selectComponent: id => missing && id === '#fill' ? null : layers[id.slice(1)],
        callMethod(name, event) {
            messages.push(event)
            const count = host.events.length
            if (name === 'onMotionDrag') onMotionDrag(event)
            else host.state[name](event)
            if (host.events.length > count) control.state.onViewSample(event)
        }
    }
    async function render() {
        await nextTick()
        if (control) host.props.follow = control.state.viewActive.value ? control.state.viewPlan.value : undefined
        await nextTick()
        const command = host.state.plan.value
        if (commands.at(-1) === command) return
        wx.sync(command, commands.at(-1) || '', owner, instance)
        commands.push(command)
    }
    function send(kind, x, y = 0, identifier = -1, rest = []) {
        const p = { clientX: vertical ? y : x, clientY: vertical ? x : y, identifier }
        const touches = ['end', 'cancel'].includes(kind) ? rest : [p, ...rest]
        return wx[kind]({ instance, touches, changedTouches: [p], timeStamp: Date.now() }, owner)
    }
    async function frames(count) {
        for (let i = 0; i < count; ++i) {
            t.mock.timers.tick(16)
            await render()
        }
        await flush()
        await render()
    }
    return { host, render, frames, send, messages, commands, layers, thumb: () => position('thumb'), fill: () => position('fill'),
        resize(size) { length = size } }
}

async function fixture(t, kind = 'slider', props = {}, options = {}) {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    let hide
    const control = await mount(t, kind, { haptic: false, ...props },
        { onPageHide(fn) { hide = fn }, onPageShow() {} }, options.slots, weixin)
    const { state } = control
    if (kind === 'slider') {
        state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0,
            width: props.vertical ? 4 : 300, height: props.vertical ? 300 : 4 }) }
        await flush()
    }
    const result = await view(t, control, options.missing)
    await result.render()
    return { ...control, ...result, hide, emitted: name => control.events.filter(e => e[0] === name).map(e => e[1]) }
}

test('微信私有容器独占事件与联动目标，其他端保留原有节点', () => {
    const source = preprocess(mioSource(container), weixin)
    // 微信的 WXS 编译器不接受 JS 中合法的科学计数法字面量。
    assert.doesNotMatch(wxs, /\d[eE][+-]?\d/)
    assert.match(source, /ref="area"[^>]*:change:motion="motionDrag.sync"/)
    assert.match(source, /\.mio-drag-fill\s*\{\s*position:\s*absolute/)
    const slider = preprocess(mioSource('components/mio-slider/mio-slider.uvue'), weixin).replace(/<!--[\s\S]*?-->/g, '')
    assert.match(slider, /<template #overlay>\s*<view class="mio-slider-surface[^"]*">\s*<view v-for="item in readoutRows" :key="item.key"/)
    for (const key of ['fill', 'thumb']) assert.match(source, new RegExp('ref="' + key + '"[^>]*><slot name="' + key + '"'))
    for (const path of ['pages/component/motion/stage.uvue', 'components/mio-slider/mio-slider.uvue', 'components/mio-switch/mio-switch.uvue']) {
        const file = new URL('../../' + path, import.meta.url)
        assert.match(preprocess(file, weixin), /<weixin-drag-view\b/)
        for (const platform of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'WEB']) {
            assert.doesNotMatch(preprocess(file, new Set([platform])), /weixin-drag-view|motion-drag\.wxs/)
        }
    }
})

test('微信同页重复的目标 id 互不干扰，按下后能区分视图执行、强制兼容和整组回退', async t => {
    const rows = []
    for (const mode of ['auto', 'auto', 'forced', 'missing']) {
        const item = await view(t, null, mode === 'missing')
        const api = createMotion({ driver: mode === 'forced' ? 'script' : 'auto' })
        t.after(() => api.dispose())
        const { area, thumb, fill, onView } = item.host.state.nodes()
        let path
        const handle = api.bindDrag(area, { axis: 'x', range: [0, 300], initial: 0, step: 10, onView,
            bindings: [{ target: thumb, property: 'x', output: [0, 300] }, { target: fill, property: 'x', output: [-300, 0] }],
            onStart() { path = handle.path } })
        await item.render()
        item.send('start', 0)
        const dx = rows.length ? 24 : 42
        item.send('move', dx)
        assert.equal(path, mode === 'auto' ? 'weixin' : 'script')
        close(item.fill(), dx - 300)
        rows.push(item)
    }
    rows[1].send('move', 12)
    rows.forEach((item, i) => close(item.thumb(), [42, 12, 24, 24][i]))
    rows.forEach(item => item.send('cancel', 0))
})

test('微信音量每半像素同步滑块与色条，稳定的 120 帧只回传 20 个新档位', async t => {
    const f = await fixture(t, 'slider', { modelValue: 60 })
    assert.ok(f.state.viewActive.value)
    f.send('start', 180)
    await f.frames(12)
    assert.equal(f.state.readouts.value[0].text, '60')
    assert.equal(f.state.readoutRows.value, f.state.readouts.value)
    assert.deepEqual(f.state.readoutRows.value.map(item => [item.key, item.glyphs.length]), [['start', 2]])
    assert.equal(f.send('move', 174), false)
    f.props.modelValue = 58
    await f.render()
    const count = f.messages.length, commands = f.commands.length
    for (let i = 1; i <= 120; ++i) {
        const x = 174 - Math.min(i, 120 - i) / 2
        assert.equal(f.send('move', x), false)
        f.props.modelValue = f.state.values.value[0]
        await f.render()
        close(f.thumb(), x)
        close(f.fill(), x - 300)
    }
    assert.equal(f.messages.length - count, 20)
    assert.equal(f.state.readouts.value[0].text, '58')
    assert.equal(f.commands.length, commands)
    assert.equal(f.emitted('update:modelValue').length, 21)
    f.send('end', 174)
    await f.frames(40)
    assert.deepEqual(f.emitted('drag-start'), [60])
    assert.deepEqual(f.emitted('drag-end'), [58])
    assert.deepEqual(f.emitted('change'), [58])
    assert.equal(f.state.press.value, 0)
})

test('微信按住音量时只有管口补充同档坐标，数字和 v-model 仍按档变化', async t => {
    const f = await fixture(t, 'slider', { modelValue: 60, valueFormatter: n => n + '%' })
    f.send('start', 180)
    await f.frames(12)
    f.send('move', 54)
    const positions = new Set(), values = new Set()
    const count = f.emitted('update:modelValue').length
    for (let px = 52; px >= 27; px -= .5) {
        f.send('move', px)
        await f.render()
        positions.add(f.state.readouts.value[0].at)
        values.add(f.state.readouts.value[0].text)
    }
    assert.deepEqual([positions.size, values.size, f.emitted('update:modelValue').length - count], [51, 9, 9])
    f.send('move', 150)
    const messages = f.messages.length
    f.send('move', 150.5)
    assert.equal(f.messages.length, messages)
})

test('微信粗档不改值也可以快速松手归位，结束事件补采最后位置', async t => {
    const f = await fixture(t, 'slider', { step: 10 })
    f.send('start', 0)
    f.send('move', 8)
    close(f.thumb(), 8)
    f.send('end', 8)
    await f.frames(24)
    close(f.thumb(), 0)
    assert.deepEqual(f.emitted('update:modelValue'), [])
    f.send('start', 0)
    f.send('end', 70)
    await f.frames(24)
    close(f.thumb(), 60)
    assert.deepEqual(f.emitted('change'), [20])
})

test('微信按住滑行中的把手保留抓取偏移，上一段运动不再改变当前位置', async t => {
    const f = await fixture(t)
    f.send('start', 0)
    for (const x of [24, 48, 72, 96]) {
        await f.frames(1)
        f.send('move', x)
    }
    f.send('end', 96)
    await f.frames(4)
    const current = f.thumb()
    assert.ok(current > 96 && current < 280)
    f.send('start', current - 17)
    await f.frames(45)
    close(f.thumb(), current)
    f.send('move', current - 32)
    close(f.thumb(), current - 15)
    await f.frames(10)
    f.send('end', current - 32)
    await f.frames(64)
    assert.equal(f.emitted('change').length, 2)
    assert.equal(f.state.dragging.value, false)
})

test('微信滑块空轨点按、横纵让位、其他手指松开及取消互不混淆', async t => {
    const f = await fixture(t)
    f.send('start', 100)
    assert.equal(f.send('move', 140), undefined)
    f.send('end', 140)
    assert.deepEqual(f.events, [])
    f.send('start', 120)
    f.send('end', 120)
    await f.frames(20)
    close(f.thumb(), 120)
    assert.deepEqual(f.emitted('change'), [40])
    f.send('start', 120)
    assert.equal(f.send('move', 123, 8), undefined)
    assert.equal(f.send('move', 165), undefined)
    f.send('end', 165)
    close(f.thumb(), 120)
    f.send('start', 130)
    assert.equal(f.send('move', 135), undefined)
    assert.equal(f.send('move', 151), false)
    f.send('end', 12, 0, 7, [{ identifier: -1, clientX: 151, clientY: 0 }])
    assert.equal(f.state.dragging.value, true)
    f.send('cancel', 151)
    await f.render()
    close(f.thumb(), 120)
    assert.equal(f.state.active.value, null)
    assert.deepEqual(f.emitted('update:modelValue'), [40, 47, 40])
    assert.deepEqual(f.emitted('change'), [40])
})

test('微信竖向反向量程按实际端点取档，越界回弹由现有组件接管', async t => {
    const f = await fixture(t, 'slider', { vertical: true, min: -1, max: 1, step: .1 })
    close(f.thumb(), 300)
    close(f.fill(), 300)
    f.send('start', 300)
    f.send('move', 210)
    close(f.thumb(), 210)
    close(f.fill(), 210)
    assert.deepEqual(f.emitted('update:modelValue'), [-.4])
    f.send('move', -42)
    assert.ok(f.state.stretch.value < 0)
    close(f.thumb(), 0)
    f.send('end', -42)
    await f.frames(36)
    assert.equal(f.state.stretch.value, 0)
    assert.deepEqual(f.emitted('change'), [1])
})

test('微信受控滑块被拒绝、改值、锁定和隐藏后，失效的手势不能提交', async t => {
    const f = await fixture(t, 'slider', { modelValue: 20 })
    f.send('start', 60)
    f.send('move', 90)
    f.send('end', 90)
    await f.frames(20)
    close(f.thumb(), 60)
    assert.deepEqual(f.emitted('change'), [])
    f.send('start', 60)
    f.send('move', 120)
    const stale = f.messages.at(-1)
    f.props.modelValue = 80
    await f.render()
    const count = f.host.events.length
    f.host.state.onFollow(stale)
    assert.equal(f.host.events.length, count)
    close(f.thumb(), 240)
    f.send('start', 240)
    f.send('move', 180)
    f.hide()
    await f.render()
    close(f.thumb(), 240)
    f.send('start', 240)
    f.send('move', 180)
    f.props.readonly = true
    await f.render()
    assert.equal(f.state.viewActive.value, false)
    assert.equal(f.state.dragging.value, false)
    assert.deepEqual(f.emitted('change'), [])
    const delivered = f.host.events.length
    f.host.unmount()
    f.host.state.onFollow({ ...stale, revision: f.state.viewPlan.value.revision })
    assert.equal(f.host.events.length, delivered)
})

test('微信滑块缺少目标时整组改用 Motion 通用输入', async t => {
    const f = await fixture(t, 'slider', {}, { missing: true })
    await f.render()
    assert.equal(f.state.viewActive.value, false)
    assert.deepEqual(f.messages.map(m => m.phase), ['unavailable'])
    const point = x => ({ clientX: x, clientY: 2, identifier: -1 })
    f.state.touchStart({ touches: [point(0)], changedTouches: [point(0)] })
    await flush()
    f.state.touchMove({ touches: [point(60)], changedTouches: [point(60)], preventDefault() {} })
    f.state.touchEnd({ touches: [], changedTouches: [point(60)] }, false)
    await f.frames(32)
    assert.deepEqual(f.emitted('change'), [20])
})

for (const [name, props, slots] of [
    ['双把手', { mode: 'range' }], ['渐变', { color: 'linear-gradient(to right, blue, purple)' }],
    ['自定义把手', {}, { thumb: () => null }], ['标记', { marks: [{ value: 10 }] }], ['刻度', { showStops: true }],
    ['不等分末档', { step: 3 }], ['禁用', { disabled: true }], ['显式选择 script', { motionDriver: 'script' }]
]) {
    test('微信滑块' + name + '使用 Motion 通用手势', async t => {
        const f = await fixture(t, 'slider', props, { slots })
        assert.equal(f.state.viewActive.value, false)
        assert.equal(f.state.motionPath.value, 'script')
        assert.equal(f.host.state.plan.value, '')
    })
}

test('微信开关点按和拖动只提交一次，越界时保留轨道牵引和回弹', async t => {
    const f = await fixture(t, 'switch')
    f.send('start', 0)
    f.send('end', 0)
    await f.frames(42)
    assert.deepEqual(f.emitted('change'), [true])
    close(f.thumb(), 22)
    assert.equal(f.layers.fill.style.opacity, '1')
    f.send('start', 22)
    await f.frames(10)
    f.send('move', 15)
    await f.frames(8)
    close(Number(f.layers.fill.style.opacity), 15 / 22)
    f.send('end', 15)
    await f.frames(42)
    close(f.thumb(), 22)
    f.send('start', 22)
    f.send('move', -12)
    assert.ok(f.state.pull.value < 0)
    f.send('end', -12)
    await f.frames(42)
    assert.deepEqual(f.emitted('change'), [true, false])
    close(f.state.pull.value, 0)
    close(f.thumb(), 0)
})

test('微信开关竖向让位、取消和只读不切换，末速度决定快速甩动方向', async t => {
    const f = await fixture(t, 'switch')
    f.send('start', 0)
    assert.equal(f.send('move', 1, 8), undefined)
    f.send('end', 20)
    f.send('start', 0)
    assert.equal(f.send('move', 18), false)
    f.send('cancel', 18)
    await f.frames(48)
    assert.deepEqual(f.events, [])
    f.send('start', 0)
    await f.frames(1)
    f.send('move', 10)
    f.send('end', 10)
    await f.frames(48)
    assert.deepEqual(f.emitted('change'), [true])
    f.send('start', 22)
    f.send('move', 0)
    f.props.readonly = true
    await f.render()
    assert.equal(f.state.viewActive.value, false)
    assert.equal(f.state.progress.value, 1)
    assert.deepEqual(f.emitted('change'), [true])
})

for (const [name, props, slots] of [
    ['异步确认', { beforeChange: async () => false }], ['等待中', { loading: true }], ['文字', { checkedText: '开' }],
    ['内容插槽', {}, { 'track-content': () => null }]
]) {
    test('微信开关' + name + '切换为 Motion 通用手势', async t => {
        const f = await fixture(t, 'switch', props, { slots })
        assert.equal(f.state.viewActive.value, false)
        assert.equal(f.state.motionPath.value, 'script')
    })
}

test('微信容器在触下时更新已改变的实际行程，保留抓取偏移及新的像素档距', async t => {
    const f = await fixture(t, 'slider', { modelValue: 50, step: 10 })
    f.resize(180)
    close(f.thumb(), 90)
    close(f.fill(), -90)
    f.send('start', 96)
    await f.render()
    assert.equal(f.state.length.value, 180)
    close(f.thumb(), 90)
    f.send('move', 104)
    close(f.thumb(), 98)
    assert.deepEqual(f.emitted('update:modelValue'), [])
    f.send('move', 108)
    close(f.thumb(), 102)
    close(f.fill(), -78)
    assert.deepEqual(f.emitted('update:modelValue'), [60])
    f.props.modelValue = 60
    await f.render()
    f.send('end', 108)
    await f.frames(20)
    close(f.thumb(), 108)
    assert.deepEqual(f.emitted('change'), [60])
})

test('微信开关在父级拒绝、外部改值和页面隐藏后放弃旧手势', async t => {
    const f = await fixture(t, 'switch', { modelValue: false })
    f.send('start', 0)
    f.send('move', 19)
    f.send('end', 19)
    await f.frames(56)
    close(f.thumb(), 0)
    assert.deepEqual(f.emitted('change'), [true])
    f.send('start', 0)
    f.send('move', 9)
    f.props.modelValue = true
    await f.frames(56)
    close(f.thumb(), 22)
    f.send('end', 9)
    f.send('start', 22)
    f.send('move', -14)
    f.hide()
    await f.render()
    f.send('end', -14)
    await f.frames(48)
    close(f.thumb(), 22)
    assert.equal(f.state.pull.value, 0)
    assert.deepEqual(f.emitted('change'), [true])
})
