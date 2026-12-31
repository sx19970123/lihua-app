import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs, reactive, ref, shallowRef, watchEffect } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { Provider, configNode, mountConfigTree } from './config-fixture.mjs'
import { frameClock, view } from './motion-view.mjs'
import { loadComponent, mioSource, mount, preprocess } from './runtime.mjs'

const file = mioSource('components/mio-count-to/mio-count-to.uvue')
const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
const lifecycle = { onPageHide() {}, onPageShow() {} }
const component = createMotion => loadComponent(file, { ...lifecycle, createMotion })
const digits = item => item.state.layout.value.glyphs.map(g => g.char).join('')

// 从页面入口触发显隐，覆盖组件实际订阅与同步取消的时序。
function pageHooks() {
    let hide, show
    return {
        hooks: { onPageHide(fn) { hide = fn }, onPageShow(fn) { show = fn } },
        hide: () => hide(), show: () => show()
    }
}

test('CountTo 前后缀与数字同排，两个插槽各自覆盖对应文字，单位中的数字不拆位', async t => {
    const { descriptor } = parse(preprocess(file))
    const render = compile(descriptor.template.content, { isCustomElement: t => ['view', 'text', 'tabular-number'].includes(t) })
    const input = { mode: 'roll', value: 42, prefix: '¥', suffix: '/100', rootStyle: 'color:red;font-size:23px;' }
    const { state, props } = await mount(t, 'count-to', input, { ...lifecycle, createMotion: assert.fail })
    const show = async (slots = {}) => {
        const html = await renderToString(h({
            setup: (_, context) => () => render(proxyRefs({ ...state, $slots: context.slots }), [])
        }, {}, slots))
        assert.equal(html.match(/mio-count-to-glyph/g)?.length, 2)
        assert.match(html, /font-size:23px/)
        return html.replace(/<[^>]*>/g, '')
    }
    assert.equal(await show(), '¥\u200b42/100')
    assert.equal(await show({ prefix: () => h('text', '+') }), '+42/100')
    assert.equal(await show({ suffix: () => h('text', '元') }), '¥\u200b42元')
    assert.equal(await show({ prefix: () => h('text', '('), suffix: () => h('text', ')') }), '(42)')
    props.prefix = ''
    props.suffix = '%'
    await nextTick()
    assert.equal(await show(), '42%\u200b')
    assert.equal(props.suffix, '%')
})

test('iOS 等宽金额只调整独立符号的量宽，数字、连续分隔符和原文保持不变', async () => {
    const Tabular = await view('../shared/mio/tabular-number')
    for (const [text, expected] of [
        ['-1,234.56', '-\u200b1,\u200b234.\u200b56'],
        ['1, 234', '1, 234'],
        ['09', '09']
    ]) {
        const html = await renderToString(h(Tabular, { text, textStyle: {} }))
        assert.equal(html.replace(/<[^>]*>/g, ''), expected)
    }
})

test('CountTo 平台、嵌套覆盖与撤销保留空串和 false，应用默认值和兄弟独立', async t => {
    const options = reactive({ countTo: {
        separator: ',', decimalSeparator: '.', trimTrailingZeros: true, tabularDigits: true,
        platform: { app: { separator: ' ' }, 'app-ios': { separator: '.', decimalSeparator: ',' } }
    } })
    const local = ref({ countTo: { separator: '_', decimalSeparator: '点' } })
    const inner = ref({ countTo: { separator: '', trimTrailingZeros: false } })
    const CountTo = await component(() => assert.fail('首次显示和格式变化都不应创建 Motion'))
    const input = { value: 1234.5, precision: 2 }
    const a = configNode(CountTo, { ...input, tabularDigits: false, decimalSeparator: '' })
    const b = configNode(CountTo, input)
    mountConfigTree(t, () => h('view', [
        h(Provider, { config: local.value }, () => h(Provider, { config: inner.value }, a.render)), b.render()
    ]), options)
    const read = item => [item.state.text.value, item.state.tabular.value]
    assert.deepEqual(read(a), ['123450', false])
    assert.deepEqual(read(b), ['1.234,5', true])
    a.props.tabularDigits = a.props.decimalSeparator = undefined
    await nextTick()
    assert.deepEqual(read(a), ['1234点50', true])
    inner.value = undefined
    await nextTick()
    assert.deepEqual(read(a), ['1_234点5', true])
    local.value = undefined
    await nextTick()
    assert.deepEqual(read(a), read(b))
    a.props.separator = ''
    a.props.trimTrailingZeros = false
    a.props.mode = 'roll'
    await nextTick()
    assert.equal(digits(a), '1234,50')
    assert.deepEqual(read(b), ['1.234,5', true])
    assert.deepEqual([...a.events, ...b.events], [])
})

test('CountTo 只在起播时读取方向与刷新率，替换同格式配置和静态单位不打断当前一档', async t => {
    const time = frameClock(), rates = []
    const CountTo = await component(() => createMotionEngine({}, {
        path: 'ios', submit(plan) { rates.push(plan.preferHighFrameRate); return '测试共享轨道' }
    }, time.clock))
    const local = shallowRef({ countTo: { direction: 'down', frameRate: 'system' } })
    const a = configNode(CountTo, { mode: 'roll', value: 40 })
    mountConfigTree(t, () => h(Provider, { config: local.value }, a.render), { frameRate: 'maximum' })
    a.props.value = 41
    await nextTick()
    time.advance(32)
    assert.ok(a.state.columns.value[1].layers[0].y > 0)
    const frame = a.state.layout.value
    a.props.prefix = '¥'
    a.props.suffix = '元'
    local.value = { countTo: { direction: 'up' } }
    await nextTick()
    assert.equal(a.state.layout.value, frame)
    assert.deepEqual(a.events, [])
    time.advance(168)
    a.props.value = 40
    await nextTick()
    time.advance(32)
    assert.ok(a.state.columns.value[1].layers[0].y < 0)
    local.value = { countTo: { motion: 'essential' } }
    await nextTick()
    assert.equal(digits(a), '40')
    assert.deepEqual(a.events, [['finish'], ['finish']])
    assert.deepEqual(rates, [false, true])
    assert.equal(time.frames.size, 0)
    local.value = undefined
    a.props.direction = 'down'
    a.props.value = 41
    await nextTick()
    time.advance(40)
    assert.ok(a.state.columns.value[1].layers[0].y > 0)
    time.advance(200)
    assert.deepEqual(rates, [false, true, true])
})

test('CountTo 29 加到 30 个位先动，减回 29 十位先动，先动位先过冲再轻缓归位', async t => {
    const time = frameClock()
    const item = await mount(t, 'count-to', {
        mode: 'roll', value: 29, rootStyle: { fontSize: '28px', lineHeight: '33px', color: '#ff9f27' }
    }, { ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock) })
    const layer = index => item.state.columns.value[index].layers.at(-1)
    for (const value of [30, 29]) {
        const sign = value === 30 ? 1 : -1
        const leading = value === 30 ? 1 : 0
        const trailing = 1 - leading
        item.props.value = value
        await nextTick()
        time.advance(16)
        assert.equal(layer(trailing).y, 0)
        assert.ok(layer(leading).y * sign > 0)
        time.advance(32)
        const glyphs = item.state.layout.value.glyphs
        const incoming = glyphs.find(g => g.id === (value === 30 ? 'i0-0' : 'i1-2'))
        assert.equal(incoming.style.opacity, 0)
        assert.ok(incoming.deep.opacity > 0)
        for (const { style, soft, deep } of glyphs) {
            assert.equal(style.fontSize, '28px')
            assert.equal(style.lineHeight, '33px')
            assert.equal(style.transform, soft.transform)
            assert.doesNotMatch(style.transform, /scale/)
            assert.equal(soft.left, style.left)
            assert.equal(soft.color, '#ff9f27')
            const [, offset, radius, ink] = soft.textShadow.split(' ')
            assert.equal(parseFloat(soft.top) + parseFloat(offset), 0)
            assert.equal(ink, '#ff9f27')
            assert.ok(parseFloat(radius) > 0)
            if (deep) {
                assert.equal(deep.transform, soft.transform)
                assert.equal(deep.left, soft.left)
                assert.ok(parseFloat(deep.textShadow.split(' ')[2]) > parseFloat(radius))
                assert.equal(style.opacity, 0)
            }
        }
        time.advance(40)
        assert.ok(layer(leading).y * sign < 0 && layer(trailing).y * sign > 0)
        const before = layer(leading).y * sign
        time.advance(16)
        const peak = layer(leading).y * sign
        assert.ok(peak < -.039 && peak >= -.04)
        assert.ok(before > peak && before - peak < .015)
        time.advance(16)
        assert.ok(layer(leading).y * sign > peak && layer(leading).y * sign - peak < .01)
        time.advance(16)
        assert.ok(layer(trailing).y * sign < -.039)
        assert.ok(layer(leading).y * sign > peak)
        time.advance(40)
        assert.equal(layer(leading).y, 0)
        assert.ok(layer(trailing).y * sign < 0)
        time.advance(24)
        assert.equal(digits(item), String(value))
        assert.ok(item.state.layout.value.glyphs.every(g => !g.soft && !g.deep && !g.style.transform))
    }
    assert.deepEqual(item.events, [['finish'], ['finish']])
})

for (const platform of ['APP', 'WEB', 'MP-WEIXIN']) {
    test('CountTo ' + platform + ' 连发只用一个字形，移出时逐渐柔化，换字后减速变清晰', async t => {
        const time = frameClock()
        const item = await mount(t, 'count-to', { mode: 'roll', value: 27 }, {
            ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
        }, {}, new Set([platform]))
        const glyphs = () => item.state.layout.value.glyphs
        const ids = glyphs().map(g => g.id)
        item.props.value = 28
        await nextTick()
        time.advance(200)
        for (const next of [29, 27]) {
            const dir = next === 29 ? 1 : -1
            item.props.value = next
            await nextTick()
            time.advance(150)
            const target = next - dir
            item.props.value = target
            await nextTick()
            function frame(ms) {
                time.advance(ms)
                assert.deepEqual(glyphs().map(g => g.id), ids)
                const [tens, units] = glyphs()
                assert.equal(tens.style.transform, undefined)
                assert.ok(!units.soft && !units.deep)
                const [digit] = item.state.columns.value[1].layers
                const blur = platform === 'APP' ? units.style.textShadow : units.style.filter
                if (digit.blur) assert.ok(blur && digit.y !== 0)
                else assert.equal(blur, undefined)
                return digit
            }
            const start = frame(8), leaving = frame(8)
            assert.equal(leaving.char, String(next % 10))
            assert.ok(leaving.y * dir > start.y * dir && leaving.blur > start.blur)
            const incoming = frame(8), readable = frame(26)
            assert.equal(incoming.char, String(target % 10))
            assert.ok(incoming.y * dir < readable.y * dir && incoming.blur > readable.blur)
            assert.ok(readable.blur > 0 && Math.abs(readable.y) < .03)
            assert.equal(frame(22).blur, 0)
            assert.equal(frame(48).y, 0)
            time.advance(80)
            assert.equal(digits(item), String(target))
        }
    })
}

test('CountTo Android 连发在同一次采样写入变化位，进位保留错峰，打断后复位', async t => {
    const time = frameClock()
    const page = pageHooks()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 27, rootStyle: 'line-height:32px' }, {
        ...page.hooks, createMotion: () => createMotionEngine({}, undefined, time.clock)
    }, {}, new Set(['APP', 'APP-ANDROID']))
    const { state, props, events } = item
    function slot(name) {
        const writes = []
        return {
            writes, isConnected: true, getAttribute: () => state.nodePrefix + name,
            style: { setProperty(name, value) { assert.equal(name, 'transform'); writes.push(value) } }
        }
    }
    props.value = 28
    await nextTick()
    time.advance(150)
    const units = slot('i0-slot'), tens = slot('i1-slot'), outgoing = slot('i0-7')
    state.nodes.value = [units, outgoing, tens]
    props.value = 29
    await nextTick()
    for (const dt of [16, 16, 18]) {
        time.advance(dt)
        const glyph = state.layout.value.glyphs[1]
        assert.equal(units.writes.at(-1), glyph.style.transform)
        assert.ok(glyph.style.textShadow)
    }
    assert.equal(units.writes.length, 3)
    assert.ok(units.writes[0].startsWith('translateY(-'))
    assert.equal(tens.writes.length, 0)
    time.advance(100)
    assert.equal(units.writes.at(-1), 'translateY(0px)')
    props.value = 30
    await nextTick()
    time.advance(10)
    assert.equal(tens.writes.length, 0)
    time.advance(19)
    assert.equal(tens.writes.length, 1)
    assert.notEqual(tens.writes[0], 'translateY(0px)')
    page.hide()
    assert.deepEqual([units.writes.at(-1), tens.writes.at(-1)], ['translateY(0px)', 'translateY(0px)'])
    assert.equal(outgoing.writes.length, 0)
    assert.equal(digits(item), '30')
    assert.equal(time.frames.size, 0)
    assert.deepEqual(events, [])
})

test('CountTo 连发进位在 50ms 内到齐，间隔短于错峰时高位不会被后续个位饿死', async t => {
    const time = frameClock()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 28 }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    const update = async (value, ms) => {
        item.props.value = value
        await nextTick()
        time.advance(ms)
    }
    await update(29, 150)
    await update(30, 8)
    const columns = () => item.state.columns.value
    assert.equal(columns()[0].layers[0].char, '2')
    assert.equal(columns()[0].layers[0].y, 0)
    assert.equal(columns()[1].layers[0].char, '9')
    assert.ok(columns()[1].layers[0].y < 0)
    time.advance(42)
    assert.equal(digits(item), '30')
    for (const glyph of item.state.layout.value.glyphs) {
        assert.equal(glyph.style.opacity, 1)
        assert.ok(glyph.style.textShadow)
        assert.equal(glyph.soft, undefined)
        assert.equal(glyph.deep, undefined)
    }
    for (const c of columns()) assert.ok(c.layers[0].y > 0 && c.layers[0].y < .03)
    time.advance(100)
    await update(29, 8)
    assert.equal(columns()[0].layers[0].char, '3')
    assert.ok(columns()[0].layers[0].y > 0)
    assert.equal(columns()[1].layers[0].y, 0)
    time.advance(42)
    assert.equal(digits(item), '29')
    await update(39, 80)
    await update(40, 8)
    await update(41, 8)
    assert.equal(columns()[0].layers.at(-1).char, '4')
    assert.ok(columns()[0].layers.at(-1).opacity > 0)
    time.advance(220)
    assert.equal(digits(item), '41')
    assert.deepEqual(item.events, [['finish']])
})

test('CountTo 快速收回再展开时，未移出的数位保持清晰，折返的数位沿用当前虚化', async t => {
    for (const [value, key] of [[100, 'i1'], [1.25, 'f2']]) {
        const time = frameClock()
        const item = await mount(t, 'count-to', { value, mode: 'roll' }, {
            ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
        })
        const column = () => item.state.columns.value.find(c => c.key === key)
        for (const ms of [8, 40]) {
            item.props.value = 1
            await nextTick()
            time.advance(ms)
            const old = column().layers[0]
            assert.equal(old.y === 0, ms === 8)
            assert.ok(column().width < 1)
            item.props.value = value
            await nextTick()
            time.advance(16)
            const restored = column().layers[0]
            assert.equal(restored.char, old.char)
            assert.ok(Math.abs(restored.y) <= Math.abs(old.y))
            assert.ok((restored.blur ?? 0) <= (old.blur ?? 0))
            if (old.y === 0) {
                const digit = item.state.layout.value.glyphs.find(g => g.id === key + '-slot')
                assert.ok(digit && !digit.style.textShadow && !digit.soft && !digit.deep)
            }
            time.advance(184)
            assert.equal(digits(item), String(value))
        }
        assert.deepEqual(item.events, [['finish'], ['finish']])
    }
})

test('CountTo 只改个位时，停稳和下一档保留其余数位与窗口样式', async t => {
    const time = frameClock()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 12345678, separator: ',' }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    const first = item.state.layout.value
    for (const value of [12345679, 12345678, 12345677]) {
        item.props.value = value
        await nextTick()
        for (const ms of [16, 34, 62, 38]) {
            time.advance(ms)
            const current = item.state.layout.value
            assert.equal(current.window, first.window)
            for (let i = 0; i < first.glyphs.length - 1; i++) assert.equal(current.glyphs[i], first.glyphs[i])
        }
    }
    time.advance(50)
    assert.equal(digits(item), '12,345,677')
    assert.deepEqual(item.events, [['finish']])
    item.props.rootStyle = 'font-size:24px;line-height:32px'
    await nextTick()
    const resized = item.state.layout.value
    assert.notEqual(resized.window, first.window)
    assert.notEqual(resized.glyphs[0], first.glyphs[0])
    assert.equal(resized.window.height, '32px')
})

test('CountTo 快于一帧的后续改值不重启千位与分隔符的展开或收回', async t => {
    const time = frameClock()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 998, separator: ',' }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    item.props.value = 999
    await nextTick()
    time.advance(150)
    for (const grow of [true, false]) {
        for (let i = 0; i < 7; i++) {
            item.props.value = grow ? 1000 + i : 999 - i
            await nextTick()
            time.advance(i === 6 ? 2 : 8)
            const rest = (1 - Math.min(50, 8 * (i + 1)) / 50) ** 2
            for (const key of ['i3', 's3']) {
                const column = item.state.columns.value.find(c => c.key === key)
                if (i === 6 && !grow) assert.equal(column, undefined)
                else assert.ok(Math.abs(column.width - (grow ? 1 - rest : rest)) < 1e-9)
            }
        }
        assert.equal(digits(item).startsWith('1,'), grow)
    }
    time.advance(200)
    assert.equal(digits(item), '993')
    assert.deepEqual(item.events, [['finish']])
})

test('CountTo 普通滚动中途转为连发时，错峰等待中的数位也只保留一个文字节点', async t => {
    const time = frameClock()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 30 }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    item.props.value = 31
    await nextTick()
    time.advance(150)
    item.props.value = 29
    await nextTick()
    for (const ms of [8, 8, 16, 32, 86]) {
        time.advance(ms)
        const glyphs = item.state.layout.value.glyphs
        assert.deepEqual(glyphs.map(g => g.id), ['i1-slot', 'i0-slot'])
        assert.ok(glyphs.every(g => !g.soft && !g.deep))
    }
    assert.equal(digits(item), '29')
})

test('CountTo 舍入后显示未变不启动轨道，已在途则保留当前进度，只完成一次', async t => {
    const time = frameClock()
    let engines = 0
    const CountTo = await component(() => { engines++; return createMotionEngine({}, undefined, time.clock) })
    for (const mode of ['count', 'roll']) {
        const a = configNode(CountTo, { mode, value: 9.01, precision: 0 })
        mountConfigTree(t, a.render)
        const initial = engines
        const layout = a.state.layout.value
        a.props.value = 9.1
        await nextTick()
        assert.equal(engines, initial)
        assert.equal(a.state.layout.value, layout)
        assert.deepEqual(a.events, [['finish']])
        a.props.value = 10.2
        await nextTick()
        time.advance(48)
        const current = a.state.columns.value
        a.props.value = 10.1
        await nextTick()
        assert.equal(a.state.columns.value, current)
        assert.equal(time.frames.size, 1)
        time.advance(mode === 'roll' ? 152 : 952)
        assert.equal(time.frames.size, 0)
        assert.equal(engines, initial + 1)
        assert.equal(mode === 'roll' ? digits(a) : a.state.text.value, '10')
        assert.deepEqual(a.events, [['finish'], ['finish']])
    }
})

test('CountTo 隐去小数点后文本相同，个位和十分位仍按各自位次进退', async t => {
    const time = frameClock()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 12, decimalSeparator: '' }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    })
    const keys = () => item.state.columns.value.map(c => c.key)
    assert.deepEqual(keys(), ['i1', 'i0'])
    for (const value of [1.2, 12]) {
        item.props.value = value
        await nextTick()
        time.advance(40)
        assert.deepEqual(keys(), ['i1', 'i0', 'f1'])
        time.advance(160)
        assert.equal(digits(item), '12')
        assert.deepEqual(keys(), value === 12 ? ['i1', 'i0'] : ['i0', 'f1'])
    }
    assert.deepEqual(item.events, [['finish'], ['finish']])
})

test('CountTo 同一轮换模式、格式和目标，只完成最新一段，关闭动效立即落位', async t => {
    const time = frameClock()
    const CountTo = await component(() => createMotionEngine({}, undefined, time.clock))
    const app = reactive({ motion: 'full' })
    const item = configNode(CountTo, { value: 19 })
    mountConfigTree(t, item.render, app)
    item.props.value = 25
    await nextTick()
    time.advance(80)
    Object.assign(item.props, { mode: 'roll', value: 29.86, precision: 1 })
    await nextTick()
    assert.equal(digits(item), '25.0')
    time.advance(64)
    assert.deepEqual(item.events, [])
    app.motion = 'essential'
    Object.assign(item.props, { value: 1030.04, precision: 2, separator: ' ' })
    await nextTick()
    assert.equal(digits(item), '1 030.04')
    assert.equal(time.frames.size, 0)
    assert.deepEqual(item.events, [['finish']])
    app.motion = 'full'
    item.props.value = 1010
    await nextTick()
    time.advance(32)
    item.props.mode = 'count'
    await nextTick()
    assert.equal(item.state.text.value, '1 010.00')
    assert.equal(time.frames.size, 0)
    time.advance(1200)
    assert.deepEqual(item.events, [['finish'], ['finish']])
})

test('CountTo 多实例共用一帧，静态、隐藏和卸载没有遗留帧，旧帧不会复活', async t => {
    const callbacks = new Map()
    let scheduled = 0, engines = 0
    const original = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame]
    t.after(() => {
        for (const [i, name] of ['requestAnimationFrame', 'cancelAnimationFrame'].entries()) {
            if (original[i]) globalThis[name] = original[i]
            else delete globalThis[name]
        }
    })
    globalThis.requestAnimationFrame = cb => { callbacks.set(++scheduled, cb); return scheduled }
    globalThis.cancelAnimationFrame = id => callbacks.delete(id)
    let time = 1000
    t.mock.method(clock, 'now', () => time)
    const createMotion = () => { engines++; return createMotionEngine() }
    const apps = [], hides = []
    for (let i = 0; i < 12; i++) {
        apps.push(await mount(t, 'count-to', { mode: i % 2 ? 'count' : 'roll', value: 100 }, {
            ...lifecycle, createMotion, onPageHide(fn) { hides.push(fn) }
        }))
    }
    assert.equal(scheduled, 0)
    assert.equal(engines, 0)
    const other = apps[11].state.text.value
    for (const app of apps.slice(0, 10)) app.props.value++
    await nextTick()
    assert.equal(engines, 10)
    assert.equal(callbacks.size, 1)
    const [[id, first]] = callbacks
    callbacks.delete(id)
    time += 40
    first()
    assert.equal(callbacks.size, 1)
    const [late] = callbacks.values()
    for (let i = 0; i < 10; i++) {
        if (i % 2) hides[i]()
        else apps[i].unmount()
    }
    assert.equal(callbacks.size, 0)
    time += 1500
    late()
    assert.equal(scheduled, 2)
    assert.equal(engines, 10)
    assert.equal(apps[11].state.text.value, other)
    assert.deepEqual(apps.flatMap(a => a.events), [])
})

// 同时验证 Motion 持续帧和定时唤醒，延迟回调按当前时间推进。
function sleepClock() {
    const time = frameClock(), wakes = new Map()
    const timer = { ...time.clock, wake(ms, tick) {
        wakes.set(tick, time.clock.now() + Math.ceil(ms))
        return () => wakes.delete(tick)
    } }
    function advance(ms) {
        time.advance(ms)
        for (const [tick, due] of wakes) if (due <= time.clock.now()) {
            wakes.delete(tick)
            tick(time.clock.now())
        }
    }
    return { time, timer, wakes, advance }
}

test('CountTo 首帧前改回原值保持静止，只等待最新目标完成', async t => {
    const { time, timer, wakes, advance } = sleepClock()
    const item = await mount(t, 'count-to', { mode: 'roll', value: 29 }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, timer)
    })
    const first = item.state.layout.value
    item.props.value = 30
    await nextTick()
    item.props.value = 29
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(wakes.size, 1)
    advance(199)
    assert.equal(item.state.layout.value, first)
    assert.deepEqual(item.events, [])
    advance(1)
    assert.equal(digits(item), '29')
    assert.deepEqual(item.events, [['finish']])
    assert.equal(wakes.size + time.frames.size, 0)
})

test('CountTo 小幅整数计数只在舍入值改变和结束时唤醒，睡眠期间改值仍从原曲线接续', async t => {
    const { time, timer, wakes, advance } = sleepClock()
    const page = pageHooks()
    const item = await mount(t, 'count-to', { value: 0, from: 4 }, {
        ...page.hooks, createMotion: () => createMotionEngine({}, undefined, timer)
    })
    assert.equal(time.frames.size, 0)
    assert.equal(wakes.size, 1)
    advance(500)
    assert.equal(item.state.text.value, '1') // 0.5 向远离零的方向舍入。
    advance(1)
    assert.equal(item.state.text.value, '0')
    assert.deepEqual(item.events, [])
    advance(499)
    assert.deepEqual(item.events, [['finish']])
    assert.equal(wakes.size + time.frames.size, 0)
    item.props.value = -1
    await nextTick()
    assert.equal(time.frames.size, 0)
    advance(206)
    assert.equal(item.state.text.value, '0')
    advance(1)
    assert.equal(item.state.text.value, '-1')
    advance(193)
    const [late] = wakes.keys()
    item.props.value = 1.25
    await nextTick()
    assert.equal(wakes.size, 0)
    late(time.clock.now())
    advance(100)
    // 400ms 时的实际插值为 -0.784，从这里向 1.25 走 100ms。
    assert.equal(item.state.text.value, '-0.23')
    advance(900)
    assert.equal(item.state.text.value, '1.25')
    assert.deepEqual(item.events, [['finish'], ['finish']])
    item.props.precision = 0
    item.props.value = 2
    await nextTick()
    advance(1000)
    item.props.value = 3
    await nextTick()
    assert.equal(wakes.size, 1)
    page.hide()
    assert.equal(wakes.size + time.frames.size, 0)
    assert.equal(item.state.text.value, '3')
    page.show()
    item.props.value = 4
    await nextTick()
    assert.equal(wakes.size, 1)
    item.unmount()
    assert.equal(wakes.size + time.frames.size, 0)
    assert.equal(item.events.length, 3)
})

test('CountTo 连发停留区释放帧订阅，下一档取消旧唤醒，结束后无活动任务', async t => {
    const { time, timer, wakes, advance } = sleepClock()
    const item = await mount(t, 'count-to', { value: 1, mode: 'roll' }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, timer)
    })
    item.props.value = 2
    await nextTick()
    advance(150)
    item.props.value = 3
    await nextTick()
    advance(115)
    assert.equal(time.frames.size, 0)
    assert.equal(wakes.size, 1)
    const [late] = wakes.keys()
    advance(35)
    item.props.value = 4
    await nextTick()
    assert.equal(wakes.size, 0)
    late(time.clock.now())
    assert.equal(time.frames.size, 1)
    advance(120)
    assert.equal(digits(item), '4')
    assert.equal(time.frames.size, 0)
    assert.equal(wakes.size, 1)
    advance(80)
    assert.deepEqual(item.events, [['finish']])
    assert.equal(wakes.size + time.frames.size, 0)
})

test('CountTo 新值快于帧调度时仍能读到变化，静止后只完成最后一档', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const item = await mount(t, 'count-to', { value: 0, mode: 'roll' }, { ...lifecycle, createMotion: createMotionEngine })
    const seen = new Set()
    for (let i = 1; i <= 80; i++) {
        item.props.value = i
        await nextTick()
        t.mock.timers.tick(8)
        if (i % 5 === 0) seen.add(digits(item))
    }
    assert.ok(seen.size > 4, '高频改值不能饿死共享时钟')
    assert.deepEqual(item.events, [])
    t.mock.timers.tick(210)
    assert.equal(digits(item), '80')
    assert.deepEqual(item.events, [['finish']])
})

for (const path of ['android', 'ios', 'harmony']) {
    test('CountTo ' + path + ' 节点乱序仍只提交变化位，反向和隐藏后忽略旧回调', async t => {
        const time = frameClock(), plans = [], attached = [], stopped = []
        const bridge = createBridge({
            prepareMotionNode(id, node) { attached.push(node.getAttribute('id')); return true },
            playMotion(id, json, done) { plans.push({ id, ...JSON.parse(json), done }); return true },
            stopMotion(id) { stopped.push(id) }
        }, path)
        const page = pageHooks()
        const CountTo = await loadComponent(file, { ...page.hooks, createMotion: () => createMotionEngine({}, bridge, time.clock) })
        const item = configNode(CountTo, { mode: 'roll', value: 48 })
        mountConfigTree(t, item.render, { countTo: { frameRate: 'maximum' } })
        const { state } = item
        // 与 Vapor 一样只支持 getAttribute('id')，用相反的挂载顺序检查配对。
        const elements = new Map()
        function host(id) {
            if (!elements.has(id)) elements.set(id, {
                getAttribute(name) { if (name === 'id') return state.nodePrefix + id },
                style: { setProperty(key, value) { this[key] = value } }
            })
            return elements.get(id)
        }
        const stop = watchEffect(() => {
            state.nodes.value = state.layout.value.glyphs.flatMap(g => [
                host(g.id), ...(g.soft ? [host(g.id + '-soft')] : []), ...(g.deep ? [host(g.id + '-deep')] : [])
            ]).reverse()
        })
        t.after(stop)
        async function change(value) {
            item.props.value = value
            await nextTick()
            await nextTick()
        }
        await change(49)
        assert.equal(plans.length, 1)
        assert.equal(plans[0].preferHighFrameRate, true)
        assert.equal(plans[0].layers.length, 6)
        assert.ok(attached.every(id => id.includes('-i0-')))
        assert.equal(time.frames.size, 0)
        time.advance(40)
        await change(48)
        assert.equal(plans.length, 1)
        assert.deepEqual(stopped, [plans[0].id])
        plans[0].done('')
        assert.deepEqual(item.events, [])
        time.advance(40)
        assert.equal(state.layout.value.glyphs.length, 2)
        time.advance(160)
        assert.deepEqual(item.events, [['finish']])
        assert.equal(digits(item), '48')
        await change(49)
        plans[1].done('原生动画中断')
        assert.equal(time.frames.size, 1)
        time.advance(200)
        assert.equal(digits(item), '49')
        assert.equal(time.frames.size, 0)
        // 进位需要同步占位，不提交逐字节点动画。
        await change(100)
        assert.equal(plans.length, 2)
        assert.equal(time.frames.size, 1)
        time.advance(200)
        await change(101)
        assert.equal(plans.length, 3)
        page.hide()
        plans[2].done('')
        assert.equal(digits(item), '101')
        assert.equal(item.events.length, 3)
        assert.deepEqual(stopped, [plans[0].id, plans[2].id])
        page.show()
        await change(109)
        time.advance(150)
        const prior = attached.length
        // 连发把字形和位移交给同一条进度轨道，每个数位始终只挂一个文字节点。
        for (const value of [110, 111]) {
            await change(value)
            for (const ms of [16, 16, 16, 32, 70]) {
                time.advance(ms)
                await nextTick()
                assert.equal(state.nodes.value.length, 3)
            }
            assert.equal(digits(item), String(value))
        }
        assert.equal(attached.length, prior)
        time.advance(50)
        assert.equal(time.frames.size, 0)
        assert.equal(digits(item), '111')
    })
}

test('CountTo App 节点准备期间隐藏、卸载或丢失引用都不会遗留播放', async t => {
    const time = frameClock()
    const page = pageHooks()
    let creations = 0
    const item = await mount(t, 'count-to', { value: 20, mode: 'roll' }, {
        ...page.hooks, createMotion() { creations++; return createMotionEngine({}, undefined, time.clock) }
    })
    item.state.nodes.value = [{}]
    item.props.value = 21
    await nextTick()
    page.hide()
    await nextTick()
    assert.equal(creations, 0)
    assert.equal(digits(item), '21')
    page.show()
    item.props.value = 22
    await nextTick()
    await nextTick()
    assert.equal(time.frames.size, 1)
    time.advance(240)
    assert.equal(digits(item), '22')
    item.props.value = 23
    await nextTick()
    item.unmount()
    await nextTick()
    time.advance(240)
    assert.equal(time.frames.size, 0)
    assert.deepEqual(item.events, [['finish']])
})

test('CountTo Web 离屏释放轨道，回到视口不重播，隐藏标签不创建新任务', async t => {
    const original = { document: globalThis.document, Element: globalThis.Element, IntersectionObserver: globalThis.IntersectionObserver }
    const signals = new Set(), observers = new Set()
    globalThis.Element = class {}
    globalThis.IntersectionObserver = class {
        constructor(callback) { this.notify = callback }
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
    const item = await mount(t, 'count-to', { mode: 'roll', value: 18 }, {
        ...lifecycle, createMotion: () => createMotionEngine({}, undefined, time.clock)
    }, {}, new Set(['WEB']))
    item.state.viewport.value = new Element()
    item.props.value = 19
    await nextTick()
    time.advance(32)
    assert.equal(signals.size, 1)
    assert.equal(observers.size, 1)
    const [observer] = observers
    const frame = item.state.layout.value
    assert.equal(frame.glyphs[0].style.filter, undefined)
    const incoming = frame.glyphs.at(-1)
    assert.match(incoming.style.filter, /^blur\([\d.]+px\)$/)
    assert.equal(incoming.soft, undefined)
    assert.equal(incoming.deep, undefined)
    observer.notify([{ isIntersecting: false }])
    await nextTick()
    assert.equal(time.frames.size + observers.size + signals.size, 0)
    assert.equal(digits(item), '19')
    assert.equal(item.state.layout.value.glyphs.at(-1).style.filter, undefined)
    observer.notify([{ isIntersecting: true }])
    item.props.value = 20
    await nextTick()
    assert.equal(time.frames.size, 1)
    document.hidden = true
    for (const handler of signals) handler()
    await nextTick()
    assert.equal(time.frames.size + observers.size + signals.size, 0)
    item.props.value = 21
    await nextTick()
    assert.equal(time.frames.size + observers.size + signals.size, 0)
    assert.equal(digits(item), '21')
    document.hidden = false
    time.advance(300)
    assert.deepEqual(item.events, [['finish']])
    item.props.value = 22
    await nextTick()
    assert.equal(time.frames.size, 1)
    item.unmount()
    assert.equal(time.frames.size + observers.size + signals.size, 0)
})

test('CountTo 系统减少动态效果优先于 full，动效关闭和恢复时仅最新一段完成', async t => {
    const previous = globalThis.matchMedia, listeners = new Set()
    const media = {
        matches: true, addEventListener(_, fn) { listeners.add(fn) }, removeEventListener(_, fn) { listeners.delete(fn) }
    }
    globalThis.matchMedia = () => media
    t.after(() => {
        if (previous) globalThis.matchMedia = previous
        else delete globalThis.matchMedia
    })
    const time = frameClock()
    let count = 0
    const CountTo = await component(() => { count++; return createMotionEngine({}, undefined, time.clock) })
    const item = configNode(CountTo, { from: 0, value: 1, mode: 'roll' })
    const app = reactive({ motion: 'full' })
    mountConfigTree(t, item.render, app)
    assert.equal(digits(item), '1')
    assert.equal(count, 0)
    assert.deepEqual(item.events, [['finish']])
    media.matches = false
    for (const fn of listeners) fn()
    item.props.value = 2
    await nextTick()
    time.advance(40)
    assert.equal(time.frames.size, 1)
    media.matches = true
    for (const fn of listeners) fn()
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(digits(item), '2')
    media.matches = false
    for (const fn of listeners) fn()
    app.motion = 'essential'
    item.props.value = 3
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.equal(digits(item), '3')
    app.motion = 'full'
    await nextTick()
    assert.equal(time.frames.size, 0)
    assert.deepEqual(item.events, [['finish'], ['finish'], ['finish']])
})
