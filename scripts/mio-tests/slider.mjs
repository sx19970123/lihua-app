import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { nextTick, ref } from 'vue'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const page = { onPageHide() {}, onPageShow() {} }

// 默认使用负触点标识，松手时只在 changedTouches 中保留该触点。
function touch(x, y = 2, identifier = -1, ended = false) {
    const point = { clientX: x, clientY: y, identifier }
    return { touches: ended ? [] : [point], changedTouches: [point], preventDefault() {} }
}

// 固定有效行程为 200px，实际组件负责命中、量测、取整和事件派发。
async function fixture(t, input = {}, measure) {
    // 这些用例验证同步手势，固定在首帧。速度和逐帧滑行另用可推进的模拟时钟测试。
    t.mock.method(Date, 'now', () => 1000)
    t.mock.method(performance, 'now', () => Date.now())
    const slider = await mount(t, 'slider', { haptic: false, ...input }, page)
    const { state, events } = slider
    const size = input.vertical ? { width: 4, height: 200 } : { width: 200, height: 4 }
    state.rail.value = { getBoundingClientRectAsync: measure ?? (async () => ({ left: 0, top: 0, ...size })) }
    await flush()
    return {
        ...slider,
        async start(x, y) { state.touchStart(touch(x, y)); await flush() },
        move(x, y) { state.touchMove(touch(x, y)) },
        async end(x, y, cancel = false) { state.touchEnd(touch(x, y, -1, true), cancel); await flush() },
        emitted(name) { return events.filter(([event]) => event === name).map(([, value]) => value) }
    }
}

test('普通滑块固定使用 Motion 通用手势时仍可拖动，恢复自动后可重新接管', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, { modelValue: 50, motionDriver: 'script' })
    assert.equal(state.viewActive.value, false)
    assert.equal(state.motionPath.value, 'script')
    await start(100)
    move(132)
    props.modelValue = 66
    await end(132)
    assert.deepEqual(emitted('change'), [66])
    props.motionDriver = 'auto'
    await flush()
    assert.equal(state.viewActive.value, true)
    assert.deepEqual(state.values.value, [66])
})

test('玻璃把手按需开启，拖动中切换材质保留位置，只读保留材质，禁用恢复普通把手', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, { modelValue: 50 })
    assert.equal(state.glassActive.value, false)
    await start(100)
    move(130)
    const handle = state.thumbs.value[0].style
    props.modelValue = 65
    props.glass = { enabled: true }
    await flush()
    assert.equal(state.glassActive.value, true)
    assert.deepEqual(state.thumbs.value[0].style, handle)
    assert.equal(state.dragging.value, true)
    move(150)
    props.modelValue = 75
    await end(150)
    assert.deepEqual(emitted('change'), [75])
    props.readonly = true
    await flush()
    assert.equal(state.glassActive.value, true)
    props.disabled = true
    await flush()
    assert.equal(state.glassActive.value, false)
    assert.deepEqual(state.values.value, [75])
})

test('玻璃只渲染在 iOS 26+ 的默认把手中，原生表面不参与手势', async t => {
    const file = mioSource('components/mio-slider/mio-slider.uvue')
    const slot = preprocess(file).match(/<slot name="thumb"[\s\S]*?<\/slot>/)[0]
    assert.match(slot, /<glass-effect-view[^>]*glass-style="regular"[^>]*:interactive="false"/)
    assert.match(slot, /opacity: 1 - thumb\.press/)
    const props = { glass: { enabled: true } }
    for (const target of ['APP-ANDROID', 'APP-HARMONY', 'MP-WEIXIN', 'WEB']) {
        const targets = new Set(target.startsWith('APP-') ? ['APP', target] : [target])
        assert.doesNotMatch(preprocess(file, targets), /<glass-effect-view\b/)
        // Web 在下方带浏览器事件宿主的鼠标用例中挂载。
        if (target === 'WEB') continue
        const { state } = await mount(t, 'slider', props, page, {}, targets)
        assert.equal(state.glassActive.value, false, target)
    }
    t.mock.method(uni, 'getDeviceInfo', () => ({ osVersion: '18.6' }))
    const { state } = await mount(t, 'slider', props, page)
    assert.equal(state.glassActive.value, false)
})

test('滑块穿过重合点再折返，父级逐帧回传有序区间也不换手', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, { mode: 'range', modelValue: [20, 60] })
    await start(40)
    for (const value of [60, 80, 40]) {
        move(value * 2)
        const output = emitted('update:modelValue').at(-1)
        assert.deepEqual(output, [Math.min(value, 60), Math.max(value, 60)])
        props.modelValue = [...output]
        await flush()
        assert.equal(state.active.value, 0)
        assert.deepEqual(state.values.value, [value, 60])
        assert.deepEqual(emitted('change'), [])
    }
    await end(80)
    assert.deepEqual(emitted('update:modelValue'), [[60, 60], [60, 80], [40, 60]])
    assert.deepEqual(emitted('drag-start'), [[20, 60]])
    assert.deepEqual(emitted('drag-end'), [[40, 60]])
    assert.deepEqual(emitted('change'), [[40, 60]])
    assert.equal(state.active.value, null)
})

test('下层拖至重合并松手，重新向任一方向拖动都命中上层', async t => {
    for (const value of [20, 80]) {
        const { state, props, start, move, end, emitted } = await fixture(t, { mode: 'range', modelValue: [20, 60] })
        await start(40)
        move(120)
        props.modelValue = [60, 60]
        await end(120)
        await start(120)
        move(value * 2)
        const output = value === 20 ? [20, 60] : [60, 80]
        props.modelValue = [...output]
        await flush()
        assert.equal(state.active.value, 1)
        assert.deepEqual(state.values.value, [60, value])
        await end(value * 2)
        assert.deepEqual(emitted('change'), [[60, 60], output])
    }
})

test('滑块快速点击早于量测返回，非受控小数步长只提交一次', async t => {
    const { state, events, end } = await fixture(t, { max: 1, step: 0.1 })
    state.touchStart(touch(64))
    await end(64)
    assert.deepEqual(state.values.value, [0.3])
    assert.deepEqual(events, [['update:modelValue', 0.3], ['change', 0.3]])
})

test('首次量测期间点按或拖动，等这次输入结束再启用跟手视图', async t => {
    for (const drag of [false, true]) {
        const pending = Promise.withResolvers()
        const { state, events, start, move, end } = await fixture(t, {}, () => pending.promise)
        assert.equal(state.viewActive.value, false)
        await start(drag ? 0 : 60)
        if (drag) move(60)
        else await end(60)
        pending.resolve({ left: 0, top: 0, width: 200, height: 4 })
        await flush()
        if (drag) {
            assert.equal(state.viewActive.value, false)
            assert.equal(state.dragging.value, true)
            await end(60)
        }
        assert.equal(state.viewActive.value, true)
        assert.deepEqual(events, drag
            ? [['drag-start', 0], ['update:modelValue', 30], ['drag-end', 30], ['change', 30]]
            : [['update:modelValue', 30], ['change', 30]])
    }
})

// 按绘制编号核对把手中心位置，轨道占比换算为像素时允许浮点尾差。
function assertThumbs(state, ...expected) {
    assert.equal(state.ratios.value.length, expected.length)
    expected.forEach((px, index) => {
        const actual = state.ratios.value[index] * state.length.value
        assert.ok(Math.abs(actual - px) < 0.001, `把手 ${index} 应在 ${px}px，得到 ${actual}px`)
    })
}

test('滑块在同一档内连续跟手，受控值回传不打断位移，松手才对齐刻度', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, { modelValue: 20, step: 20 })
    await start(40)
    move(45)
    assertThumbs(state, 40)
    for (const x of [46, 54, 68, 75]) {
        move(x)
        if (x === 68) props.modelValue = 40
        await flush()
        assertThumbs(state, x)
        assert.equal(state.values.value[0], x < 60 ? 20 : 40)
        assert.deepEqual(emitted('update:modelValue'), x < 60 ? [] : [40])
    }
    await end(75)
    assertThumbs(state, 80)
    assert.deepEqual(emitted('update:modelValue'), [40])
    assert.deepEqual(emitted('change'), [40])
})

test('竖向滑块正反向拖动都按实际位移跟随，取消后把手归位', async t => {
    for (const reverse of [false, true]) {
        const { state, start, move, end, emitted } = await fixture(t, {
            vertical: true, reverse, step: 20
        })
        const origin = reverse ? 0 : 200
        const direction = reverse ? 1 : -1
        await start(2, origin)
        for (const delta of [8, 15, 34]) {
            const y = origin + delta * direction
            move(2, y)
            assertThumbs(state, y)
            assert.deepEqual(emitted('update:modelValue'), delta < 20 ? [] : [20])
        }
        await end(2, origin + 34 * direction, true)
        assertThumbs(state, origin)
        assert.deepEqual(emitted('update:modelValue'), [20, 0])
        assert.deepEqual(emitted('change'), [])
    }
})

test('双把手在同一档内交叉，父级回传不交换层级', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, {
        mode: 'range', modelValue: [20, 60], step: 20
    })
    await start(40)
    move(132)
    props.modelValue = [60, 60]
    await flush()
    assert.deepEqual(state.values.value, [60, 60])
    assertThumbs(state, 132, 120)
    for (const x of [148, 154]) {
        move(x)
        props.modelValue = [60, 80]
        await flush()
        assert.equal(state.active.value, 0)
        assert.deepEqual(state.values.value, [80, 60])
        assertThumbs(state, x, 120)
    }
    await end(154)
    assertThumbs(state, 160, 120)
    assert.deepEqual(emitted('update:modelValue'), [[60, 60], [60, 80]])
    assert.deepEqual(emitted('change'), [[60, 80]])
})

test('滑块垂直方向与反向的轨道点击映射互为镜像', async t => {
    for (const reverse of [true, false]) {
        const { start, end, events } = await fixture(t, { vertical: true, reverse })
        await start(2, 50)
        await end(2, 50)
        const value = reverse ? 25 : 75
        assert.deepEqual(events, [['update:modelValue', value], ['change', value]])
    }
})

test('滑块受控拒绝后恢复父值，外部改值接管在途拖动', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, { modelValue: 20 })
    await start(160)
    await end(160)
    assert.deepEqual(emitted('update:modelValue'), [80])
    assert.deepEqual(state.values.value, [20])
    await start(40)
    move(100)
    props.modelValue = 35
    await flush()
    assert.equal(state.active.value, null)
    move(150)
    await end(150)
    assert.deepEqual(state.values.value, [35])
    assert.deepEqual(emitted('update:modelValue'), [80, 50])
})

test('滑块忽略第二指松手，取消、中途禁用和只读都不提交', async t => {
    for (const lock of [null, 'disabled', 'readonly']) {
        const { state, props, start, move, end, emitted } = await fixture(t)
        await start(0)
        move(60)
        const other = touch(160, 2, 7)
        state.touchStart({ ...other, touches: [...touch(60).touches, ...other.touches] })
        state.touchEnd({ ...other, touches: touch(60).touches }, false)
        assert.equal(state.active.value, 0)
        assert.deepEqual(state.values.value, [30])
        if (lock) props[lock] = true
        await flush()
        await end(120, 2, !lock)
        assert.equal(state.active.value, null)
        assert.deepEqual(emitted('change'), [])
    }
})

test('交叉后翻转方向和重算步长时仍使用原绘制编号', async t => {
    const { state, props, start, move, end, emitted } = await fixture(t, { mode: 'range', modelValue: [20, 60] })
    await start(40)
    move(150)
    props.modelValue = [60, 75]
    await end(150)
    props.reverse = true
    await flush()
    assert.deepEqual(state.values.value, [75, 60])
    assertThumbs(state, 50, 80)
    props.step = 10
    await flush()
    assert.deepEqual(state.values.value, [80, 60])
    assertThumbs(state, 40, 80)
    assert.deepEqual(emitted('change'), [[60, 75]])
})

test('刻度以 min 起算，末段不足一步可达最大值，标记不改变数轴', async t => {
    const { state, props, start, end, emitted } = await fixture(t, {
        min: -1, max: 8, step: 2, showStops: true, color: 'linear-gradient(to right, blue, purple)',
        marks: [{ value: -2 }, { value: 0, label: '零' }, { value: 8 }]
    })
    assert.deepEqual(state.stops.value.map(item => item.value), [1, 3, 5, 7])
    await start(100)
    await end(100)
    assert.deepEqual(state.marks.value.map(mark => [mark.label, mark.active]), [['零', true], ['8', false]])
    assert.notEqual(state.marks.value[0].color, '#ffffff')
    await start(196)
    await end(196)
    assert.deepEqual(emitted('change'), [3, 8])
    props.step = 1e-9
    await flush()
    assert.deepEqual(state.stops.value, [])
    props.max = -1
    await flush()
    assert.equal(state.locked.value, true)
    assert.equal(state.fillStyle.value, null)
})

test('等分小数刻度恰好间隔 6px 时仍应绘制，收窄后隐藏', async t => {
    const { state } = await fixture(t, { max: 13.8, step: 0.3 })
    assert.equal(state.scale.value.stops(276).length, 45)
    assert.deepEqual(state.scale.value.stops(275), [])
})

test('横竖滑块从把手旁的文字标记起拖，不抢占滚动或更改数值', async t => {
    for (const vertical of [false, true]) {
        const { start, move, end, events } = await fixture(t, { modelValue: 50, vertical, marks: [{ value: 50 }] })
        const point = x => vertical ? [-30, x] : [x, 32]
        await start(...point(100))
        move(...point(150))
        await end(...point(150))
        assert.deepEqual(events, [])
    }
})

test('从空轨起拖和垂直滚动不改值，过期量测不能重启手势', async t => {
    const { state, events, start, move, end } = await fixture(t)
    await start(80)
    move(150)
    await end(150)
    await start(0)
    move(1, 25)
    await end(0, 40)
    const delayed = Promise.withResolvers()
    state.rail.value.getBoundingClientRectAsync = () => delayed.promise
    await start(0)
    move(200)
    await end(200, 2, true)
    delayed.resolve({ left: 0, top: 0, width: 200, height: 4 })
    await flush()
    assert.equal(state.active.value, null)
    assert.deepEqual(events, [])
})

test('量测期间切到跟手视图，旧触点不能借用新轨道的量测启动拖动', async t => {
    for (const [key, before, after] of [['showStops', true, false], ['motionDriver', 'script', 'auto']]) {
        const { state, props, events, start, move, end } = await fixture(t, { [key]: before })
        const pending = Promise.withResolvers()
        const box = { left: 0, top: 0, width: 200, height: 4 }
        state.rail.value.getBoundingClientRectAsync = () => pending.promise
        await start(0)
        move(60)
        props[key] = after
        state.rail.value = { getBoundingClientRectAsync: async () => box }
        await flush()
        assert.equal(state.viewActive.value, true)
        pending.resolve(box)
        await flush()
        assert.equal(state.dragging.value, false, key)
        await end(60)
        assert.deepEqual(state.values.value, [0])
        assert.deepEqual(events, [])
    }
})

test('同页重挂滑块只登记一套显隐回调，离页同步撤销当前拖动，返回后仍生效', async t => {
    const hides = [], shows = []
    const Slider = await loadComponent(mioSource('components/mio-slider/mio-slider.uvue'), {
        onPageHide(fn) { hides.push(fn) }, onPageShow(fn) { shows.push(fn) }
    })
    const slider = configNode(Slider, { motionDriver: 'script', haptic: false })
    const visible = ref(true)
    mountConfigTree(t, () => visible.value ? slider.render() : null)
    const first = slider.state
    visible.value = false
    await nextTick()
    const revision = first.viewPlan.value.revision
    visible.value = true
    await nextTick()
    assert.deepEqual([hides.length, shows.length], [1, 1])
    const { state } = slider
    state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0, width: 200, height: 4 }) }
    for (const x of [80, 120]) {
        state.touchStart(touch(0))
        await flush()
        state.touchMove(touch(x))
        assert.equal(state.dragging.value, true)
        hides[0]()
        assert.equal(state.dragging.value, false)
        assert.deepEqual(state.values.value, [0])
        assert.equal(first.viewPlan.value.revision, revision)
        shows[0]()
        await nextTick()
    }
    assert.equal(slider.events.some(([name]) => name === 'change'), false)
})

test('Web 后台标签页首次挂载，切回时未收到页面显示事件，离页仍能取消拖动', async t => {
    const original = globalThis.document
    const tab = globalThis.document = Object.assign(new EventTarget(), { hidden: true })
    t.after(() => {
        if (original === undefined) delete globalThis.document
        else globalThis.document = original
    })
    let hide
    const { state } = await mount(t, 'slider', { motionDriver: 'script', haptic: false }, {
        onPageHide(fn) { hide = fn }, onPageShow(fn) { fn() }, useMioTheme: () => ({ isDark: false })
    }, {}, new Set(['WEB']))
    state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0, width: 200, height: 4 }) }
    tab.hidden = false
    tab.dispatchEvent(new Event('visibilitychange'))
    state.touchStart(touch(0))
    await flush()
    state.touchMove(touch(80))
    assert.deepEqual(state.values.value, [40])
    hide()
    assert.equal(state.dragging.value, false)
    assert.deepEqual(state.values.value, [0])
})

test('Web 鼠标拖出窗口后失焦会撤销，松手和卸载后不再响应窗口事件', async t => {
    t.mock.method(Date, 'now', () => 1000)
    t.mock.method(performance, 'now', () => Date.now())
    const old = globalThis.window
    const host = new EventTarget()
    globalThis.window = host
    host.matchMedia = () => ({ matches: false, addEventListener() {} })
    t.after(() => {
        if (old === undefined) delete globalThis.window
        else globalThis.window = old
    })
    const { state, events, unmount } = await mount(t, 'slider', { glass: { enabled: true } }, page, {}, new Set(['WEB']))
    assert.equal(state.glassActive.value, false)
    state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0, width: 200, height: 4 }) }
    await flush()
    // 坐标相对于视口，拖出组件后仍由 window 接收。
    function mouse(name, x) {
        host.dispatchEvent(Object.assign(new Event(name), { clientX: x, clientY: 2, button: 0 }))
    }
    state.mouseDown({ clientX: 0, clientY: 2, button: 0 })
    await flush()
    mouse('mousemove', 230)
    assert.deepEqual(state.values.value, [100])
    mouse('blur', 230)
    await flush()
    assert.deepEqual(state.values.value, [0])
    assert.equal(events.some(([name]) => name === 'change'), false)
    state.mouseDown({ clientX: 0, clientY: 2, button: 0 })
    await flush()
    mouse('mouseup', 160)
    await flush()
    assert.deepEqual(events.at(-1), ['change', 80])
    const count = events.length
    mouse('mousemove', 20)
    unmount()
    mouse('mouseup', 20)
    assert.equal(events.length, count)
})

test('正反向半格都向较大值取整，略低于半格仍落在前一档', async t => {
    for (const reverse of [false, true]) {
        const { state } = await fixture(t, { reverse })
        const { at } = state.scale.value
        for (let i = 0; i < 100; i++) {
            // 320px 轨道上 7.5 对应正向 24px、反向 296px。
            const x = (i + 0.5) * 320 / 100
            const point = px => at((reverse ? 320 - px : px) / 320)
            assert.equal(point(x - 1e-7), i)
            assert.equal(point(x), i + 1)
            assert.equal(point(x + 1e-7), i + 1)
        }
    }
})

test('末段不足一步时按剩余距离的一半取整，精确刻度不被最大值吞掉', async t => {
    for (const reverse of [false, true]) {
        const { state, props } = await fixture(t, { max: 1, step: 0.3, reverse })
        const { at } = state.scale.value
        const point = ratio => at(reverse ? 1 - ratio : ratio)
        assert.equal(point(0.95 - 1e-10), 0.9)
        assert.equal(point(0.95), 1)
        assert.equal(point(0.95 + 1e-10), 1)
        props.max = 0.1 + 0.2
        assert.equal(state.scale.value.snap(0.3), 0.3)
    }
})

test('同一轮更换轨道和样式只量测一次，单独换节点仍读取新行程', async t => {
    const { state, props } = await fixture(t)
    let reads = 0
    function rail(width) {
        return { async getBoundingClientRectAsync() { reads++; return { left: 0, top: 0, width, height: 4 } } }
    }
    state.rail.value = rail(140)
    props.rootStyle = { width: '184px' }
    await flush()
    assert.equal(reads, 1)
    assert.equal(state.length.value, 140)
    state.rail.value = rail(130)
    await flush()
    assert.equal(reads, 2)
    assert.equal(state.length.value, 130)
})

test('相同内联样式不重复量测，拖动中收窄或平移轨道后保留抓取偏移', async t => {
    const { state, props, start, move, end } = await fixture(t, { rootStyle: { width: '100%' } })
    let reads = 0
    const box = { left: 0, top: 0, width: 200, height: 4 }
    state.rail.value.getBoundingClientRectAsync = async () => { reads++; return box }
    await start(10)
    move(50)
    assertThumbs(state, 40)
    for (let i = 0; i < 3; i++) {
        props.rootStyle = { width: '100%' }
        await flush()
    }
    assert.equal(reads, 1)
    box.width = 100
    box.left = 20
    props.rootStyle.width = '50%'
    await flush()
    assert.equal(reads, 2)
    move(90)
    assertThumbs(state, 60)
    await end(90)
    assert.deepEqual(state.values.value, [60])
})
