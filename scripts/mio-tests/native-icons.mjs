import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { mioSource, mount } from './runtime.mjs'

const { registerIconFamily, resolveIcon, resolveNativeIcon, setDefaultIconFamily } =
    await import(mioSource('components/mio-icon/index.ts'))

test('原生字形复用图标库和显式前缀，外部字体可单独指定 iOS 登记名', t => {
    const star = resolveIcon('star').glyph
    registerIconFamily('test-stars', { fontFamily: 'TestFont', glyphs: { star: '⭐' } })
    setDefaultIconFamily('test-stars')
    t.after(() => setDefaultIconFamily('mio'))
    assert.equal(resolveNativeIcon('mio:star'), star)
    assert.equal(resolveNativeIcon('lihua:star'), star)
    assert.equal(resolveNativeIcon('check'), resolveIcon('mio:check').glyph)
    assert.deepEqual(JSON.parse(resolveNativeIcon('star')), ['TestFont', '⭐'])
    registerIconFamily('test-stars', { fontFamily: 'TestFont', iosFontName: 'Star-Regular', glyphs: { star: '𐀀' } })
    assert.deepEqual(JSON.parse(resolveNativeIcon('test-stars:star')), ['Star-Regular', '𐀀'])
    assert.equal(resolveIcon('test-stars:star').fontFamily, 'TestFont')
    assert.equal(resolveNativeIcon('test-stars:missing'), '')
    assert.equal(resolveNativeIcon(), '')
})

test('滚轮只预检外部字库，字体晚登记时重试，更新时不可用则回退', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    registerIconFamily('test-wheel', { fontFamily: 'Ext', glyphs: { star: '★' } })
    const probes = [], calls = []
    let ready = false
    const { props, events, unmount } = await mount(t, 'components/mio-wheel-picker/parts/native-wheel.uvue', {
        generation: 8, index: 0, placement: 0, options: [{ label: 'A', icon: 'test-wheel:star' }],
        rows: 3, metrics: { rowHeight: 44, fontSize: 16 }
    }, {
        canRenderIcons(tokens) { probes.push(tokens); return ready },
        attachWheel(id, labels, icons) { calls.push(icons); return true },
        updateWheel(id, labels, icons) { calls.push(icons) },
        detachWheel() { calls.push('detach') }, selectWheel() {},
        useMioTheme: () => ({ isDark: false })
    })
    assert.equal(calls.length, 0)
    ready = true
    t.mock.timers.tick(32)
    assert.deepEqual(calls, [[JSON.stringify(['Ext', '★'])]])
    props.options[0].icon = 'mio:star'
    await nextTick()
    assert.deepEqual(calls[1], [resolveIcon('mio:star').glyph])
    assert.equal(probes.length, 2)
    ready = false
    props.options[0].icon = 'test-wheel:star'
    await nextTick()
    assert.deepEqual(events, [['unavailable', 8]])
    unmount()
    assert.equal(calls.at(-1), 'detach')
})
