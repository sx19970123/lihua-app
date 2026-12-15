import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mount } from './runtime.mjs'
import { tabularText } from './tabular-number.mjs'

// 通过组件真实的 Vue 监听和生命周期推进时间。
async function setup(t, input) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    let hide, show
    const vm = await mount(t, 'count-to', input, {
        onPageHide(fn) { hide = fn },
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

test('CountTo 首次 from 支持金额，格式切换不重播，0 时长立即完成', async t => {
    const { state, change, tick, events, digits } = await setup(t, {
        value: 12888.66, from: 0, precision: 2, separator: ',', duration: 160
    })
    assert.equal(state.text.value, '0.00')
    tick(160)
    assert.equal(state.text.value, '12,888.66')
    await change({ mode: 'roll', duration: 0, precision: 0 })
    assert.equal(digits(), '12,889')
    assert.deepEqual(events, [['finish']])
    await change({ value: 9, minDigits: 2 })
    assert.equal(digits(), '09')
    assert.deepEqual(events, [['finish'], ['finish']])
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
        from: -1001.01, value: -1810.1, precision: 2, separator: ',', duration: 160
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
        tick(16)
    }
    assert.deepEqual(await tabularText('count-to', state), ['-1,810.10'])
    assert.deepEqual(events, [['finish']])
})

test('CountTo 逐位滚动切换等宽开关不打断动画，00 与 11 占位相同', async t => {
    const { state, change, tick, events, digits } = await setup(t, {
        mode: 'roll', minDigits: 2, from: 0, value: 11, duration: 160
    })
    const width = state.layout.value.window.width
    tick(48)
    const frame = state.layout.value
    await change({ tabularDigits: true })
    assert.deepEqual(await tabularText('count-to', state), [])
    assert.deepEqual(state.layout.value, frame)
    assert.deepEqual(events, [])
    tick(112)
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
        assert.equal(next.y - old.y, 1)
    }
    tick(160)
    assert.equal(digits(), '130')
    assert.deepEqual(events, [['finish']])
    await change({ value: 129 })
    tick(32)
    assert.ok(column('i0').layers[0].y > 0)
    assert.ok(column('i0').layers[1].y < 0)
    tick(180)
    assert.equal(digits(), '129')
})

for (const direction of ['up', 'down']) {
    test(`CountTo 固定 ${direction} 时，00 与 59 互换和增减百位都保持同向`, async t => {
        const { tick, change, column, digits } = await setup(t, { value: 0, mode: 'roll', minDigits: 2, direction })
        const sign = direction === 'up' ? 1 : -1
        for (const value of [59, 0, 159, 0]) {
            const hadHundreds = column('i2') != null
            await change({ value })
            tick(48)
            for (const key of ['i1', 'i0']) {
                const [old, next] = column(key).layers
                assert.ok(old.y * sign < 0 && next.y * sign > 0)
            }
            if (value >= 100) assert.ok(column('i2').layers[0].y * sign > 0)
            else if (hadHundreds) assert.ok(column('i2').layers[0].y * sign < 0)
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
    assert.deepEqual(layers.map(layer => layer.char), ['1', '0'])
    assert.ok(layers[0].y > previous && layers[0].y < 0)
    tick(176)
    assert.equal(digits(), '1')
    assert.deepEqual(events, [['finish'], ['finish']])
})

test('CountTo 从直接落位切换到滚动时，同一批次的首次改值也会播放', async t => {
    const { change, tick, column, digits, events } = await setup(t, {
        value: 0, minDigits: 2, mode: 'roll', direction: 'down', duration: 0
    })
    await change({ value: 59, duration: undefined })
    tick(48)
    assert.deepEqual(events, [])
    for (const key of ['i1', 'i0']) {
        const [old, next] = column(key).layers
        assert.ok(old.y > 0 && next.y < 0)
    }
    tick(160)
    assert.equal(digits(), '59')
    assert.deepEqual(events, [['finish']])
})

test('CountTo 99 与 999 切换时百位沿原路滑出，十位与个位保持静止', async t => {
    const { tick, change, column, digits } = await setup(t, { value: 99, mode: 'roll', duration: 320 })
    await change({ value: 999 })
    tick(64)
    const entering = column('i2')
    assert.ok(entering.layers[0].y > 0)
    tick(256)
    assert.equal(digits(), '999')
    await change({ value: 99 })
    tick(64)
    const leaving = column('i2')
    assert.equal(leaving.layers[0].y, 1 - entering.layers[0].y)
    assert.equal(leaving.layers[0].y, 1 - leaving.width)
    for (const key of ['i1', 'i0']) assert.deepEqual(column(key).layers, [{ char: '9', y: 0 }])
    tick(256)
    assert.equal(digits(), '99')
})

test('CountTo 999 进千位再反向，原地接续并收回高位和分隔符', async t => {
    const { tick, change, digits, column, state, events } = await setup(t, {
        value: 1000, from: 999, mode: 'roll', duration: 320, separator: ','
    })
    const start = parseFloat(state.layout.value.window.width)
    tick(64)
    const frame = state.layout.value
    assert.ok(parseFloat(frame.window.width) > start)
    const width = column('i3').width
    assert.ok(width < 1 && width > 0)
    assert.equal(column('s3').width, width)
    for (const glyph of frame.glyphs.filter(g => g.id.startsWith('i3-') || g.id.startsWith('s3-'))) {
        assert.ok(glyph.style.transform.endsWith('scaleX(' + width + ')'))
    }
    const offset = column('i0').layers[0].y
    const incoming = column('i3').layers[0].y
    await change({ value: 999 })
    assert.deepEqual(state.layout.value, frame)
    tick(32)
    assert.ok(column('i3').width < width)
    assert.ok(column('i3').layers[0].y > incoming)
    assert.equal(column('s3').layers[0].y, 0)
    assert.ok(column('i0').layers[0].y > offset)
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
