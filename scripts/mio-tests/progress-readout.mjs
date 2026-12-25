import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, h, nextTick, proxyRefs } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { progressPose, progressLabel } = await import(mioSource('components/mio-progress/core/readout.ts'))
const source = mioSource('components/mio-progress/mio-progress.uvue')
const template = parse(preprocess(source)).descriptor.template.content
const render = compile(template, { comments: false, isCustomElement: tag => tag !== 'slot' })

async function fixture(t, input = {}, slots = {}) {
    t.mock.method(performance, 'now', () => Date.now())
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const { state, props } = await mount(t, 'progress', { thick: true, value: 36, ...input }, {
        onPageHide() {}, onPageShow() {}
    }, slots)
    const context = proxyRefs({ ...state, $slots: state.slots })
    return {
        state,
        async set(next) { Object.assign(props, next); await nextTick() },
        tick(ms) { t.mock.timers.tick(ms) },
        draw: () => renderToString(h(() => render(context, [])))
    }
}

test('读数半程向右 10px，随后沿弧线回到左侧，整个行程没有过冲或停顿', () => {
    assert.deepEqual(progressPose(0, true), { open: 0, rise: 0, x: 0 })
    assert.deepEqual(progressPose(.5, true), { open: .5, rise: .5, x: 10 })
    assert.deepEqual(progressPose(1, true), { open: 1, rise: 1, x: 0 })
    let previous = progressPose(0, true)
    for (let ms = 1; ms <= 270; ms++) {
        const t = ms / 270
        const pose = progressPose(t, true)
        assert.ok(pose.open > previous.open && pose.rise > previous.rise)
        assert.ok(t <= .5 ? pose.x > previous.x : pose.x < previous.x)
        assert.ok(pose.x >= 0 && pose.x <= 10)
        const reverse = progressPose(1 - t, true)
        assert.ok(Math.abs(pose.x - reverse.x) < 1e-10)
        assert.ok(Math.abs(pose.rise + reverse.rise - 1) < 1e-10)
        assert.deepEqual(progressPose(t, false), { open: t, rise: t, x: 0 })
        previous = pose
    }
})

test('量测前保留内置读数，取得宽度后上下两层共用左侧原点和净宽', async t => {
    const { state, draw, set } = await fixture(t, { value: 14 })
    assert.equal(state.outerStyle.value.left, '12px')
    assert.equal(state.outerStyle.value.right, '12px')
    assert.equal((await draw()).match(/14%<\/text>/g)?.length, 2)
    state.length.value = 240
    assert.equal(state.outerStyle.value.width, '216px')
    assert.deepEqual(state.innerStyle.value, state.outerStyle.value)
    await set({ thick: false, pressable: false })
    assert.equal((await draw()).match(/14%<\/text>/g)?.length, 1)
    assert.equal(state.outerStyle.value.left, '12px')
    await set({ pressable: true })
    state.press.value = .5
    assert.equal(state.outerStyle.value.left, '22px')
    assert.deepEqual(state.innerStyle.value, state.outerStyle.value)
})

test('细轨外置文字始终留在组件区域内，按压前后不修改占位', async t => {
    const { state, set } = await fixture(t, { thick: false })
    for (const trackSize of [3, 4, 5, 8, 30, 44]) {
        await set({ trackSize })
        const space = parseFloat(state.railStyle.value.height)
        for (const time of [0, .2, .5, .78, .9, 1]) {
            state.press.value = time
            const track = parseFloat(state.trackStyle.value.top)
            const y = track + parseFloat(state.outerStyle.value.top)
            assert.equal(parseFloat(state.railStyle.value.height), space)
            assert.ok(track >= 0 && track + state.breadth.value <= space)
            assert.ok(y >= 0 && y + state.label.value.height <= space)
        }
    }
})

test('窄轨缩小留白，尽量保留比较符、百分比、小数与单位', () => {
    for (const text of ['99%', '100%', '<1%', '>99%', '≤99％']) {
        assert.equal(progressLabel(text, 50, false).hidden, false, text)
    }
    for (const text of ['62.5%', '剩余 24 GB', '已读 30 页', '校验失败（3 次）']) {
        assert.equal(progressLabel(text, 94, false).hidden, false, text)
    }
    assert.equal(progressLabel('>99%', 50, false).small, true)
    assert.equal(progressLabel('100%', 50, false).inset, 4)
    assert.equal(progressLabel('100%', 100, false).inset, 12)
    assert.equal(progressLabel('已完成', 68, false).inset, 12)
    assert.equal(progressLabel('已完成', 51, false).inset, 4)
    assert.equal(progressLabel('已完成', 51, false).small, false)
})

test('极窄时不把小数截成其他数值，宽度恢复后重新显示，长文案交给单行省略', async t => {
    const { state, draw, set } = await fixture(t, { valueFormatter: () => '99.99%' })
    state.length.value = 34
    assert.equal(state.label.value.hidden, true)
    assert.doesNotMatch(await draw(), /mio-progress-value/)
    state.length.value = 94
    assert.match(await draw(), /99\.99%/)
    await set({ valueFormatter: () => '正在确认上传后的文件是否完整' })
    assert.equal(state.label.value.hidden, false)
    assert.equal(state.label.value.small, true)
    assert.match(await draw(), /mio-progress-text mio-w-bold mio-t-2xs/)
    await set({ showValue: false })
    assert.doesNotMatch(await draw(), /mio-progress-value/)
})

test('自定义读数获得范围、阶段、格式化文本和两层前景色', async t => {
    const calls = []
    const { state, set, draw } = await fixture(t, {
        min: 12, max: 108, phase: 'paused', valueFormatter: ({ max, value }) => '剩余 ' + (max - value)
    }, { value(slot) {
        calls.push({ ...slot })
        return [h('text', { style: { color: slot.color } }, slot.text + ' 页')]
    } })
    const html = await draw()
    assert.equal((html.match(/剩余 72 页/g) ?? []).length, 2)
    assert.doesNotMatch(html, /mio-icon|mio-progress-icon/)
    const common = { min: 12, max: 108, value: 36, percent: 25, phase: 'paused', expanded: true, text: '剩余 72' }
    assert.deepEqual(calls, [{ ...common, color: state.colors.value.trackInk }, { ...common, color: state.colors.value.fillInk }])
    calls.length = 0
    await set({ thick: false, pressable: false, valueFormatter: () => '' })
    await draw()
    assert.deepEqual(calls, [{ ...common, text: '', expanded: false, color: state.colors.value.outsideInk }])
    await set({ showValue: false })
    assert.doesNotMatch(await draw(), /mio-progress-value/)
    assert.equal(calls.length, 1)
})

test('六个阶段的默认读数只有文字，切换动效档位和粗细不改变内容', async t => {
    const { state, set, draw } = await fixture(t)
    state.length.value = 200
    const labels = {
        preparing: '准备中', running: '36%', paused: '已暂停 36%',
        finishing: '收尾中', completed: '已完成', failed: '失败'
    }
    for (const motion of ['full', 'essential']) {
        for (const thick of [false, true]) {
            for (const [phase, text] of Object.entries(labels)) {
                await set({ phase, motion, thick, pressable: false })
                const html = await draw()
                assert.doesNotMatch(html, /mio-icon|mio-progress-icon|<svg/)
                const readings = [...html.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(match => match[1])
                assert.deepEqual(readings, thick && phase !== 'preparing' ? [text, text] : [text])
                assert.equal(state.outerStyle.value.left, '12px')
            }
        }
    }
})

test('读数插槽可按阶段添加图标，随填充分色并受显示读数开关控制', async t => {
    const { state, set, draw } = await fixture(t, { phase: 'paused' }, {
        value({ phase, color, text }) {
            return [
                phase === 'paused' ? h('mio-icon', { name: 'pause', color }) : null,
                h('text', { style: { color } }, text)
            ]
        }
    })
    const html = await draw()
    const colors = [...html.matchAll(/<mio-icon name="pause" color="([^"]+)"/g)].map(match => match[1])
    assert.deepEqual(colors, [state.colors.value.trackInk, state.colors.value.fillInk])
    assert.equal(html.split('已暂停 36%').length - 1, 2)
    await set({ phase: 'completed' })
    assert.doesNotMatch(await draw(), /mio-icon/)
    await set({ phase: 'paused', showValue: false })
    assert.doesNotMatch(await draw(), /mio-icon|mio-progress-value/)
})

test('进度改变后只调用一次格式化函数，云雾和按压不参与读数计算', async t => {
    let formats = 0
    const { state, set, tick } = await fixture(t, {
        thick: false, pulse: true, valueFormatter: ({ percent }) => { formats++; return percent + '%' }
    })
    assert.equal(state.text.value, '36%')
    await set({ value: 88 })
    for (let frame = 1; frame <= 20; frame++) {
        tick(16)
        state.press.value = frame / 20
        assert.equal(state.text.value, '88%')
        assert.equal(state.label.value.hidden, false)
    }
    assert.equal(formats, 2)
})
