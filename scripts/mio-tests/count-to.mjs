import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { configNode, mountConfigTree } from './config-fixture.mjs'
import { tabularText } from './tabular-number.mjs'

const { createMotionEngine: createMotion } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const CountTo = await loadComponent(mioSource('components/mio-count-to/mio-count-to.uvue'), {
    onPageHide() {}, onPageShow() {}, createMotion
})

// 通过组件真实的 Vue 监听和生命周期推进时间。
async function setup(t, input) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    let hide, show
    const vm = await mount(t, 'count-to', input, {
        createMotion, onPageHide(fn) { hide = fn },
        onPageShow(fn) { show = fn }
    })
    return {
        ...vm, hide, show,
        tick: ms => t.mock.timers.tick(ms),
        change: async props => { Object.assign(vm.props, props); await nextTick() },
        digits: () => vm.state.layout.value.glyphs.map(g => g.char).join(''),
        column: key => vm.state.columns.value.find(c => c.key === key),
    }
}

test('CountTo 只传 value 直接展示，后续从当前插值接续，只有最后一次完成', async t => {
    const { state, change, tick, events } = await setup(t, { value: 0 })
    tick(1100)
    assert.equal(state.text.value, '0')
    assert.deepEqual(events, [])
    await change({ value: 1000 })
    tick(400)
    const halfway = Number(state.text.value)
    assert.ok(halfway > 0 && halfway < 1000)
    await change({ value: -80.5, from: 2000 })
    assert.equal(Number(state.text.value), halfway)
    tick(640)
    assert.match(state.text.value, /^-?\d+\.\d$/)
    assert.ok(Number(state.text.value) < halfway)
    assert.deepEqual(events, [])
    tick(400)
    assert.equal(state.text.value, '-80.5')
    await change({ from: 99, value: -80.5 })
    tick(1500)
    assert.deepEqual(events, [['finish']])
})

test('CountTo 使用内置计数和滚动时长，格式切换不重播', async t => {
    const { state, change, tick, events, digits } = await setup(t, {
        value: 12888.66, from: 0, precision: 2, separator: ','
    })
    assert.equal('duration' in state.props, false)
    assert.equal(state.text.value, '0.00')
    tick(992)
    assert.deepEqual(events, [])
    tick(16)
    assert.equal(state.text.value, '12,888.66')
    await change({ mode: 'roll', precision: 0 })
    assert.equal(digits(), '12,889')
    assert.deepEqual(events, [['finish']])
    await change({ value: 9, minDigits: 2 })
    tick(192)
    assert.deepEqual(events, [['finish']])
    tick(16)
    assert.equal(digits(), '09')
    assert.deepEqual(events, [['finish'], ['finish']])
})

test('自然测宽只适配 iOS 的独立非数字字符', async () => {
    for (const platform of ['APP-IOS', 'APP-ANDROID', 'APP-HARMONY', 'WEB', 'MP-WEIXIN']) {
        const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
        const { naturalWidthText } = await import(mioSource('shared/mio/number-style.ts', targets))
        for (const text of ['%', 'W', '¥', '-', ':', '.', ',']) {
            assert.equal(naturalWidthText(text), platform === 'APP-IOS' ? text + '\u200b' : text)
        }
        for (const text of ['', '0', '9', '/100', 'm²', '秒后重发', '%\u200b']) assert.equal(naturalWidthText(text), text)
    }
})

test('等宽数字逐格显示，符号保留原文，格宽只随字号变化', async t => {
    const { props, state } = await mount(t, 'shared/mio/tabular-number.uvue', {
        text: '-1, 010.08', textStyle: { fontSize: '25px', color: 'red' }
    })
    const cells = digit => state.cells.value.filter(cell => cell.digit === digit).map(cell => cell.text)
    assert.deepEqual(cells(true), ['1', '0', '1', '0', '0', '8'])
    assert.equal(cells(false).join(''), '-, .')
    assert.equal(state.digitStyle.value.width, '16px')
    props.text = '99'
    await nextTick()
    assert.equal(state.digitStyle.value.width, '16px')
    props.textStyle.fontSize = '50px'
    await nextTick()
    assert.equal(state.digitStyle.value.width, '32px')
    assert.equal(state.digitStyle.value.color, 'red')
})

test('CountTo 等宽计数逐帧保留金额格式，切换排版不改变进度和完成时间', async t => {
    const { state, change, tick, events } = await setup(t, {
        from: -1001.01, value: -1810.1, precision: 2, separator: ','
    })
    assert.deepEqual(await tabularText('count-to', state), [])
    for (let frame = 0; frame < 10; frame++) {
        const text = state.text.value
        const enabled = frame !== 4
        await change({ tabularDigits: enabled })
        assert.match(text, /^-1,\d{3}\.\d{2}$/)
        assert.equal(state.text.value, text)
        assert.deepEqual(await tabularText('count-to', state), enabled ? [text] : [])
        assert.deepEqual(events, [])
        tick(100)
    }
    assert.deepEqual(await tabularText('count-to', state), ['-1,810.10'])
    assert.deepEqual(events, [['finish']])
})

test('CountTo 逐位滚动切换等宽开关不打断动画，00 与 11 占位相同', async t => {
    const { state, change, tick, events, digits } = await setup(t, {
        mode: 'roll', minDigits: 2, from: 0, value: 11
    })
    const width = state.layout.value.window.width
    tick(48)
    const frame = state.layout.value
    await change({ tabularDigits: true })
    assert.deepEqual(await tabularText('count-to', state), [])
    assert.deepEqual(state.layout.value, frame)
    assert.deepEqual(events, [])
    tick(160)
    assert.equal(digits(), '11')
    assert.equal(state.layout.value.window.width, width)
    assert.deepEqual(events, [['finish']])
})

test('CountTo 按位进位，未变化的百位不动，递减时方向相反', async t => {
    const { tick, change, digits, column, events } = await setup(t, { value: 129, mode: 'roll' })
    await change({ value: 130 })
    tick(48)
    assert.deepEqual(column('i2').layers, [{ char: '1', y: 0 }])
    for (const key of ['i1', 'i0']) {
        const [old, next] = column(key).layers
        assert.ok(old.y < 0 && next.y > 0)
        assert.ok(next.y - old.y < .5)
        assert.ok(next.blur > 0 && !('scale' in next))
        assert.equal(old.opacity < next.opacity, key === 'i0')
    }
    assert.ok(column('i0').layers[1].y < column('i1').layers[1].y)
    tick(76)
    assert.equal(digits(), '130')
    assert.ok(column('i1').layers[0].y < 0 && column('i0').layers[0].y < 0)
    tick(84)
    assert.equal(digits(), '130')
    assert.deepEqual(events, [['finish']])
    await change({ value: 129 })
    tick(16)
    assert.equal(column('i0').layers[0].y, 0)
    assert.ok(column('i1').layers[0].y > 0)
    assert.ok(column('i1').layers[1].y < 0)
    tick(32)
    assert.ok(column('i0').layers[0].y > 0)
    assert.ok(column('i0').layers[1].y < 0)
    tick(164)
    assert.equal(digits(), '129')
})

for (const direction of ['up', 'down']) {
    test(`CountTo 固定 ${direction} 时，00 与 59 互换和增减百位都保持同向`, async t => {
        const { tick, change, column, digits } = await setup(t, { value: 0, mode: 'roll', minDigits: 2, direction })
        const sign = direction === 'up' ? 1 : -1
        for (const value of [59, 0, 159, 0]) {
            const hadHundreds = column('i2') != null
            await change({ value })
            tick(16)
            // 上下方向可以固定，滚动的先后顺序仍取决于递增或递减。
            const first = hadHundreds ? 'i2' : value === 0 ? 'i1' : 'i0'
            assert.ok(column(first).layers[0].y * sign < 0)
            assert.equal(column(value === 0 ? 'i0' : 'i1').layers[0].y, 0)
            tick(hadHundreds ? 48 : 32)
            for (const key of ['i1', 'i0']) {
                const [old, next] = column(key).layers
                assert.ok(old.y * sign < 0 && next.y * sign > 0)
            }
            tick(16)
            if (value >= 100) assert.ok(column('i2').layers[0].y * sign > 0)
            tick(160)
            assert.equal(digits(), String(value).padStart(2, '0'))
        }
    })
}

test('CountTo 单改方向只影响下一次滚动，快速改回原值复用可见字符', async t => {
    const { tick, change, column, digits, state, events } = await setup(t, { value: 0, mode: 'roll' })
    await change({ direction: 'down' })
    tick(240)
    assert.deepEqual(events, [])
    await change({ value: 1 })
    tick(32)
    const frame = state.layout.value
    const offset = column('i0').layers[0].y
    assert.ok(offset > 0)
    await change({ direction: 'up' })
    assert.deepEqual(state.layout.value, frame)
    tick(32)
    assert.ok(column('i0').layers[0].y > offset)
    assert.deepEqual(events, [])
    tick(160)
    await change({ value: 0 })
    tick(32)
    const rolled = state.layout.value
    const previous = column('i0').layers[0].y
    assert.ok(previous < 0)
    await change({ value: 1 })
    assert.deepEqual(state.layout.value, rolled)
    tick(32)
    const layers = column('i0').layers
    assert.deepEqual(layers.map(layer => layer.char), ['1'])
    assert.ok(layers[0].y > previous && layers[0].y < 0)
    tick(176)
    assert.equal(digits(), '1')
    assert.deepEqual(events, [['finish'], ['finish']])
})

test('CountDown 校准直接落位，同一批次恢复滚动时首个改值也会播放', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const Label = await loadComponent(mioSource('shared/mio/count-down/count-down-label.uvue'), {})
    const number = configNode(CountTo, { value: 42, minDigits: 2, mode: 'roll', direction: 'down' })
    const label = configNode(Label, { parts: [], textStyle: {}, instant: true }, number.render)
    mountConfigTree(t, label.render)
    const digits = () => number.state.layout.value.glyphs.map(g => g.char).join('')
    number.props.value = 0
    await nextTick()
    assert.equal(digits(), '00')
    label.props.instant = false
    number.props.value = 59
    await nextTick()
    t.mock.timers.tick(48)
    assert.deepEqual(number.events, [['finish']])
    for (const key of ['i1', 'i0']) {
        const [old, next] = number.state.columns.value.find(c => c.key === key).layers
        assert.ok(old.y > 0 && next.y < 0)
    }
    label.props.instant = true
    number.props.value = 9
    await nextTick()
    assert.equal(digits(), '09')
    t.mock.timers.tick(240)
    assert.deepEqual(number.events, [['finish'], ['finish']])
})

test('Stepper 长按每 150ms 接续当前滚字，松手后只完成最后一档，关闭动画立即更新', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    t.mock.method(performance, 'now', () => Date.now())
    const Stepper = await loadComponent(mioSource('components/mio-stepper/mio-stepper.uvue'), { onPageHide() {}, onPageShow() {} })
    const number = configNode(CountTo, { mode: 'roll', get value() { return stepper.state.readout.value.value } })
    const stepper = configNode(Stepper, { min: 8 }, number.render)
    mountConfigTree(t, stepper.render)
    const point = { identifier: 1, screenX: 50, screenY: 100 }
    const digits = () => number.state.layout.value.glyphs.map(g => g.char).join('')
    stepper.state.touchStart({ touches: [point], changedTouches: [point] }, 1)
    t.mock.timers.tick(350)
    await nextTick()
    t.mock.timers.tick(16)
    assert.equal(number.state.layout.value.glyphs.length, 1)
    assert.ok(number.state.layout.value.glyphs[0].style.textShadow)
    t.mock.timers.tick(133)
    assert.equal(digits(), '9')
    const frame = number.state.layout.value
    t.mock.timers.tick(1)
    await nextTick()
    assert.equal(number.props.value, 10)
    assert.deepEqual(number.state.layout.value, frame)
    assert.deepEqual(number.events, [])
    for (let value = 10; value <= 14; value++) {
        t.mock.timers.tick(50)
        assert.equal(digits(), String(value))
        const current = number.state.columns.value.at(-1).layers
        if (value > 10) assert.deepEqual(number.state.columns.value[0].layers, [{ char: '1', y: 0 }])
        assert.equal(current.length, 1)
        assert.equal(current[0].opacity, 1)
        assert.ok(current[0].blur > 0 && current[0].blur < .5)
        assert.ok(current[0].y > 0 && current[0].y < .05)
        assert.ok(!('scale' in current[0]))
        t.mock.timers.tick(40)
        const rebound = number.state.columns.value.at(-1).layers[0]
        assert.ok(rebound.y < 0 && rebound.y >= -.012)
        assert.equal(rebound.blur, 0)
        t.mock.timers.tick(40)
        const held = number.state.layout.value
        assert.ok(held.glyphs.every(g => !g.soft && !g.deep && !g.style.textShadow && !g.style.transform))
        t.mock.timers.tick(19)
        assert.equal(number.state.layout.value, held)
        assert.deepEqual(number.events, [])
        if (value < 14) {
            t.mock.timers.tick(1)
            await nextTick()
        }
    }
    stepper.state.touchEnd({ touches: [], changedTouches: [point] }, false)
    t.mock.timers.tick(27)
    assert.equal(number.state.columns.value.at(-1).layers[0].y, 0)
    t.mock.timers.tick(40)
    assert.equal(digits(), '14')
    assert.deepEqual(number.state.columns.value.at(-1).layers, [{ char: '4', y: 0 }])
    assert.deepEqual(number.events, [['finish']])
    stepper.props.animated = false
    await nextTick()
    stepper.state.model.advance(1)
    await nextTick()
    assert.equal(digits(), '15')
})

test('CountTo 99 与 999 切换时百位沿原路滑出，十位与个位保持静止', async t => {
    const { tick, change, column, digits } = await setup(t, { value: 99, mode: 'roll' })
    await change({ value: 999 })
    tick(64)
    const entering = column('i2')
    assert.ok(entering.layers[0].y > 0)
    tick(256)
    assert.equal(digits(), '999')
    await change({ value: 99 })
    tick(64)
    const leaving = column('i2')
    assert.ok(leaving.layers[0].y > entering.layers[0].y && leaving.layers[0].y < .5)
    assert.ok(leaving.layers[0].opacity < entering.layers[0].opacity)
    assert.ok(Math.abs(leaving.width + entering.width - 1) < 1e-8)
    for (const key of ['i1', 'i0']) assert.deepEqual(column(key).layers, [{ char: '9', y: 0 }])
    tick(256)
    assert.equal(digits(), '99')
})

test('CountTo 999 进千位再反向，原地接续并收回高位和分隔符', async t => {
    const { tick, change, digits, column, state, events } = await setup(t, {
        value: 1000, from: 999, mode: 'roll', separator: ','
    })
    const start = parseFloat(state.layout.value.window.width)
    tick(64)
    const frame = state.layout.value
    assert.ok(parseFloat(frame.window.width) > start)
    const width = column('i3').width
    assert.ok(width < 1 && width > 0)
    assert.equal(column('s3').width, width)
    for (const glyph of frame.glyphs.filter(g => g.id.startsWith('i3-') || g.id.startsWith('s3-'))) {
        assert.doesNotMatch(glyph.style.transform, /scale/)
        assert.ok(glyph.style.opacity <= width)
    }
    const offset = column('i0').layers[0].y
    const incoming = column('i3').layers[0].y
    await change({ value: 999 })
    assert.deepEqual(state.layout.value, frame)
    tick(16)
    assert.ok(column('i3').width < width)
    assert.ok(column('i3').layers[0].y > incoming)
    assert.equal(column('s3').layers[0].y, 0)
    assert.equal(column('i0').layers[0].y, offset)
    tick(16)
    assert.equal(column('i0').layers.length, 1)
    assert.equal(column('i0').layers[0].char, '9')
    assert.ok(column('i0').layers[0].y < 0)
    tick(320)
    assert.equal(digits(), '999')
    assert.equal(parseFloat(state.layout.value.window.width), start)
    assert.deepEqual(events, [['finish']])
})

test('CountTo 跨零、反复增减整数和小数位，只保留可见字形，最后精确落位', async t => {
    const { tick, change, digits, state, events } = await setup(t, { value: -4, mode: 'roll', separator: ',' })
    for (const value of [999, 1000, -9.55, -20.01, 3000, 3001, 3002, 3003, 6.1, -12345.67]) {
        const before = state.layout.value
        await change({ value })
        assert.deepEqual(state.layout.value, before)
        tick(16)
        for (const { width, layers } of state.columns.value) {
            assert.ok(width > 0 && width <= 1)
            assert.ok(layers.length <= 2)
            for (const { y } of layers) assert.ok(Math.abs(y) < 1)
        }
        const keys = state.layout.value.glyphs.map(g => g.id)
        assert.equal(keys.length, new Set(keys).size)
    }
    tick(208)
    assert.equal(digits(), '-12,345.67')
    assert.deepEqual(events, [['finish']])
})

test('CountTo 翻页隐藏、卸载取消动画，回到页面后可以继续改值', async t => {
    const { tick, change, hide, show, unmount, events, state } = await setup(t, { from: 0, value: 9 })
    tick(32)
    hide()
    assert.equal(state.text.value, '9')
    await change({ value: 12 })
    assert.equal(state.text.value, '12')
    show()
    tick(1200)
    assert.deepEqual(events, [])
    await change({ value: 99 })
    tick(1100)
    assert.equal(state.text.value, '99')
    await change({ value: 15 })
    tick(32)
    unmount()
    tick(1500)
    assert.deepEqual(events, [['finish']])
})

test('CountTo 两种模式共享数字排版，清除自定义样式时恢复字号与窗口', async t => {
    const { state, change } = await setup(t, {
        value: 3, rootStyle: ['font-size:28px;line-height:33px;color:red', { fontWeight: '700', padding: '4px' }]
    })
    assert.deepEqual(state.style.value.root, { padding: '4px' })
    assert.equal(state.style.value.text.fontSize, '28px')
    await change({ mode: 'roll' })
    assert.equal(state.layout.value.window.height, '33px')
    assert.equal(state.layout.value.glyphs[0].style.color, 'red')
    await change({ rootStyle: undefined })
    assert.deepEqual(state.style.value.root, {})
    assert.equal(state.layout.value.window.height, '20px')
    assert.equal(state.layout.value.glyphs[0].style.color, undefined)
})
