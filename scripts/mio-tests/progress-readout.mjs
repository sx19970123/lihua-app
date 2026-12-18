import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { createRenderer, nextTick, ref } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { useProgressReadout } = await import(mioSource('components/mio-progress/core/readout.ts'))

function extent({ style }) {
    return Math.max(0, parseFloat(style.left ?? style.right) + parseFloat(style.width))
}

// 用真实组件生命周期挂载轨内读数，在确定时刻检查同一触点的连续位置。
function fixture(t) {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const input = {
        text: ref('62%'), length: ref(300), finger: ref(null), breadth: ref(28), opacity: ref(1),
        thick: ref(false), pressable: ref(true), trackInk: ref('#141414'), fillInk: ref('#ffffff')
    }
    const renderer = createRenderer({ createComment: () => ({}), insert() {}, remove() {} })
    let readouts
    const app = renderer.createApp({
        setup() {
            readouts = useProgressReadout(input)
            return () => null
        }
    })
    app.mount({})
    t.after(() => app.unmount())
    return { ...input, read: () => readouts.value, tick: ms => t.mock.timers.tick(ms) }
}

test('进度条粗轨未量到宽度时显示读数，按下滑到远端，文字更新和松手保留当前端', t => {
    const { length, finger, thick, text, read, tick } = fixture(t)
    thick.value = true
    length.value = 0
    assert.equal(read()[0].text, '62%')
    assert.equal(read()[0].side, 'start')
    length.value = 300
    finger.value = 60
    tick(160)
    assert.equal(read()[0].side, 'end')
    for (const next of ['63%', '收尾中', '已完成']) {
        text.value = next
        assert.equal(read()[0].glyphs.map(g => g.char).join(''), next)
        assert.equal(read()[0].side, 'end')
    }
    finger.value = null
    assert.equal(read()[0].side, 'end')
    finger.value = 250
    tick(160)
    assert.equal(read()[0].side, 'start')
    finger.value = null
    finger.value = 120
    tick(160)
    assert.equal(read()[0].side, 'end')
    length.value = 125
    assert.equal(read()[0].side, 'start')
})

test('进度条手指越过中线仍不推字，靠近后可停住或折返，底轨和填充逐字对齐', t => {
    const { finger, read, tick } = fixture(t)
    finger.value = 256
    const initial = read()
    finger.value = 70
    assert.deepEqual(read(), initial)
    finger.value = 54
    const partial = read()
    assert.equal(partial.length, 2)
    assert.ok(parseFloat(partial[0].style.left) < 0)
    const offset = parseFloat(partial[0].style.left) + parseFloat(partial[1].style.right)
    assert.ok(Math.abs(offset + parseFloat(partial[0].style.width)) < 1e-9)
    for (const { glyphs, fillGlyphs } of partial) {
        assert.notEqual(glyphs[0].style.color, fillGlyphs[0].style.color)
        assert.notEqual(glyphs[0].style.textShadow, 'none')
        for (const [index, glyph] of glyphs.entries()) {
            assert.equal(glyph.char, fillGlyphs[index].char)
            for (const key of ['transform', 'width', 'left']) {
                assert.equal(glyph.style[key], fillGlyphs[index].style[key])
            }
        }
    }
    tick(200)
    assert.deepEqual(read(), partial)
    finger.value = 48
    assert.ok(parseFloat(read()[0].style.left) < parseFloat(partial[0].style.left))
    finger.value = 54
    assert.deepEqual(read(), partial)
    finger.value = 180
    assert.deepEqual(read(), initial)
})

test('粗轨点按换边途中更新进度不打断，隐藏读数或关闭按压后清理动画', t => {
    const { thick, finger, text, opacity, pressable, tick, read } = fixture(t)
    thick.value = true
    finger.value = 20
    finger.value = null
    tick(64)
    const current = read()
    assert.equal(current.length, 2)
    text.value = '63%'
    assert.deepEqual(read().map(item => item.style), current.map(item => item.style))
    assert.ok(read().every(item => item.text === '63%'))
    opacity.value = 0
    assert.deepEqual(read(), [])
    opacity.value = 1
    assert.deepEqual(read().map(item => item.side), ['end'])
    finger.value = 280
    tick(64)
    assert.equal(read().length, 2)
    pressable.value = false
    const stopped = read()
    assert.deepEqual(stopped.map(item => item.side), ['start'])
    tick(160)
    assert.deepEqual(read(), stopped)
})

test('进度条关闭按压后用整轨显示文案，重新开启也不把状态或单位丢成一个数字', t => {
    const { text, length, pressable, read } = fixture(t)
    length.value = 132
    for (const value of ['剩余 24 GB', '已上传 >99%', '失败 62%', '剩余 65 秒', '校验失败（3 次）']) {
        text.value = value
        pressable.value = false
        const [full] = read()
        assert.equal(full.text, value)
        assert.equal(full.ellipsis, false)
        assert.ok(extent(full) <= length.value - 4)
        pressable.value = true
        const [short] = read()
        assert.equal(short.text, value)
        assert.ok(extent(short) <= length.value / 2)
        assert.equal(short.glyphs.map(g => g.char).join(''), value)
    }
})

test('进度条 50px 粗轨从 99% 到 100% 保留比较符，收尾阶段仍可读', t => {
    const { text, length, read } = fixture(t)
    length.value = 50
    for (const value of ['<1%', '99%', '>99%', '100%', '收尾中', '已完成']) {
        text.value = value
        const [label] = read()
        assert.equal(label.text, value)
        assert.equal(label.ellipsis, false)
        assert.ok(parseFloat(label.style.left) >= 4)
        assert.ok(extent(label) <= length.value - 4)
    }
    text.value = '≥99%'
    assert.equal(read()[0].text, '≥99%')
    length.value = 32
    assert.deepEqual(read(), [])
})

test('进度条按住时长文案主动让开触点，原地更新和细微移动不重复换边', t => {
    const { text, finger, read, tick } = fixture(t)
    finger.value = 250
    finger.value = 82
    assert.equal(read()[0].side, 'start')
    text.value = '文件校验失败请稍后重试'
    tick(32)
    const crossing = read()
    assert.equal(crossing.length, 2)
    assert.ok(crossing.every(item => extent(item) > 0))
    tick(80)
    const settled = read()
    assert.deepEqual(settled.map(item => item.side), ['end'])
    assert.ok(300 - extent(settled[0]) > finger.value)
    finger.value -= .01
    assert.deepEqual(read(), settled)
    text.value = '63%'
    assert.equal(read()[0].side, 'end')
    finger.value = 218
    text.value = '文件校验失败请稍后重试'
    tick(96)
    assert.deepEqual(read().map(item => item.side), ['start'])
    assert.ok(extent(read()[0]) < finger.value)
})

test('进度条窄轨两侧空间相近，比较符和百分比宽度的微小差异不会反复换端', t => {
    const { length, text, finger, tick, read } = fixture(t)
    length.value = 100
    finger.value = 86
    finger.value = 46
    for (const value of ['99%', '>99%', '100%', '收尾中']) {
        text.value = value
        tick(96)
        assert.deepEqual(read().map(item => item.side), ['start'])
    }
})

test('进度条 94px 可按压粗轨始终显示一位小数，横拖和松手不跳字号', async t => {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const valueFormatter = value => value.toFixed(1) + '%'
    const { state, props } = await mount(t, 'progress', { thick: true, valueFormatter }, { onPageHide() {}, onPageShow() {} })
    state.rail.value = { getBoundingClientRectAsync: async () => ({ left: 0, top: 0, width: 94, height: 44 }) }
    await flush()
    function touch(clientX, ended = false) {
        const point = { identifier: 1, clientX, clientY: 22 }
        return { touches: ended ? [] : [point], changedTouches: [point], preventDefault() {} }
    }
    for (const value of [9, 10, 100]) {
        props.value = value
        await nextTick()
        const [idle] = state.readouts.value
        assert.ok(idle)
        const check = () => {
            assert.ok(state.readouts.value.length)
            for (const item of state.readouts.value) {
                assert.equal(item.text, valueFormatter(value))
                assert.equal(item.ellipsis, false)
                assert.equal(item.small, idle.small)
                assert.equal(item.style.width, idle.style.width)
                assert.ok(extent(item) <= state.width.value - 4)
            }
        }
        check()
        state.touchStart(touch(2))
        t.mock.timers.tick(160)
        check()
        for (const x of [24, 63, 93]) {
            state.touchMove(touch(x))
            t.mock.timers.tick(16)
            check()
        }
        assert.ok(state.width.value >= 96)
        state.touchEnd(touch(93, true))
        for (let frame = 0; frame < 12; frame++) {
            t.mock.timers.tick(16)
            check()
        }
        assert.equal(state.width.value, 94)
    }
})

test('进度条整轨净宽仍放不下小数时隐藏，长文案沿用单侧省略', t => {
    const { text, length, read } = fixture(t)
    length.value = 55
    text.value = '100.0%'
    const [label] = read()
    assert.equal(label.text, text.value)
    assert.equal(label.style.left, '4px')
    assert.equal(extent(label), 51)
    length.value = 54.99
    assert.deepEqual(read(), [])
    length.value = 94
    text.value = '>99.9%'
    assert.equal(read()[0].text, text.value)
    text.value = '已上传 100.0%'
    assert.equal(read()[0].ellipsis, true)
    assert.equal(read()[0].text, text.value)
    assert.ok(extent(read()[0]) <= length.value / 2)
})

test('进度条在文字穿越六成时自行滑完，反方向同样生效，松手清理在途文字', t => {
    const { finger, tick, read } = fixture(t)
    finger.value = 250
    // 三位数预留 39px，管口两侧各 8px，推送距离为文字行程的六成除以推送倍率。
    const snap = 39 + 8 + 22 - 55 * .6 / 1.25
    finger.value = snap + .1
    tick(120)
    assert.equal(read().length, 2)
    finger.value = snap
    assert.equal(read().length, 2)
    tick(96)
    assert.deepEqual(read().map(item => item.side), ['end'])
    finger.value = 300 - snap
    tick(96)
    assert.deepEqual(read().map(item => item.side), ['start'])
    finger.value = snap
    assert.equal(read().length, 2)
    finger.value = null
    assert.deepEqual(read().map(item => item.side), ['end'])
    finger.value = 215
    tick(120)
    assert.deepEqual(read().map(item => item.side), ['start'])
})

test('进度条窄轨保留完整百分比和单位，长文案单行省略，关闭读数可恢复', t => {
    const { text, length, opacity, read } = fixture(t)
    length.value = 60
    text.value = '上传中 99%'
    assert.equal(read()[0].text, '上传中 99%')
    assert.equal(read()[0].ellipsis, true)
    assert.equal(read()[0].small, true)
    for (const value of ['<1%', '>99%']) {
        text.value = value
        assert.equal(read()[0].text, value)
    }
    text.value = '正在确认上传后的文件是否完整'
    assert.equal(read()[0].ellipsis, true)
    assert.equal(read()[0].glyphs.length, 1)
    text.value = '100%'
    length.value = 32
    assert.deepEqual(read(), [])
    length.value = 300
    assert.equal(read()[0].text, '100%')
    opacity.value = 0
    assert.deepEqual(read(), [])
    opacity.value = 1
    assert.equal(read()[0].text, '100%')
    text.value = ''
    assert.deepEqual(read(), [])
})
