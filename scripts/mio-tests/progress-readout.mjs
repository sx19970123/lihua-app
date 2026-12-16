import assert from 'node:assert/strict'
import test from 'node:test'
import { createRenderer, ref } from 'vue'
import { mioSource } from './runtime.mjs'

const { useProgressReadout } = await import(mioSource('components/mio-progress/core/readout.ts'))

// 用真实组件生命周期挂载轨内读数，在确定时刻检查同一触点的连续位置。
function fixture(t) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const input = {
        text: ref('62%'), length: ref(300), finger: ref(null), breadth: ref(28), opacity: ref(1),
        trackInk: ref('#141414'), fillInk: ref('#ffffff')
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

test('进度条粗轨未量到宽度时显示读数，按下选远端，文字更新和松手保留当前端', t => {
    const { length, finger, text, read } = fixture(t)
    length.value = 0
    assert.equal(read()[0].text, '62%')
    assert.equal(read()[0].side, 'start')
    length.value = 300
    finger.value = 60
    assert.equal(read()[0].side, 'end')
    for (const next of ['63%', '收尾中', '已完成']) {
        text.value = next
        assert.equal(read()[0].glyphs.map(g => g.char).join(''), next)
        assert.equal(read()[0].side, 'end')
    }
    finger.value = null
    assert.equal(read()[0].side, 'end')
    finger.value = 250
    assert.equal(read()[0].side, 'start')
    finger.value = null
    finger.value = 120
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
    assert.equal(read()[0].text, '99%')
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
