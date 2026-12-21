import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick, watchEffect } from 'vue'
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

test('内置图标默认按全量重心数据修正两个方向，按钮留白复用横向偏移', async t => {
    const { readFileSync } = await import('node:fs')
    const report = JSON.parse(readFileSync(new URL('../../docs/icon-design/measurements.json', import.meta.url)))
    const { iconOpticalShift, iconLeadingBlank } = await import(mioSource('components/mio-icon/index.ts'))
    const { state, props } = await mount(t, 'icon', { name: 'circle', family: 'mio', size: 16 })
    for (const [name, { x, y, left }] of Object.entries(report)) {
        const { glyph, fontFamily } = resolveIcon('mio:' + name)
        const shift = iconOpticalShift(glyph, fontFamily)
        assert.ok(shift.x === x && shift.y === y)
        assert.equal(iconOpticalShift(glyph, 'External'), undefined)
        assert.equal(iconLeadingBlank('mio:' + name, 20), 20 * (left / 1200 + x))
        props.name = name
        for (const size of [16, 18, 20, 24, 32, 40]) {
            props.size = size
            await nextTick()
            const actual = (state.glyphStyle.value.transform ?? '').match(/translate\(([^,]+)px, ([^)]+)px\)/)
            if (x || y) {
                assert.ok(Math.abs(Number(actual[1]) - x * size) < 1e-6)
                assert.ok(Math.abs(Number(actual[2]) - y * size) < 1e-6)
            } else assert.equal(actual, null)
        }
    }
    props.name = 'search'
    props.size = undefined
    await nextTick()
    assert.match(state.glyphStyle.value.transform, /translate\(1.552%, 1.592%\)/)
    props.opticalAlignment = false
    await nextTick()
    assert.equal(state.glyphStyle.value.transform, undefined)
})

test('Icon 逐层撤销显式开关、局部和应用配置后恢复默认开启', async t => {
    const { h, ref } = await import('vue')
    const { Provider, configNode, mountConfigTree } = await import('./config-fixture.mjs')
    const { loadComponent } = await import('./runtime.mjs')
    const Icon = await loadComponent(mioSource('components/mio-icon/mio-icon.uvue'), {})
    const item = configNode(Icon, { name: 'search', size: 20, opticalAlignment: false })
    const app = ref({ icon: { opticalAlignment: false } })
    const local = ref({ icon: { opticalAlignment: true } })
    mountConfigTree(t, () => h(Provider, { config: local.value }, item.render), app)
    const shifted = () => item.state.glyphStyle.value.transform != null
    assert.equal(shifted(), false)
    delete item.props.opticalAlignment
    await nextTick()
    assert.equal(shifted(), true)
    local.value = undefined
    await nextTick()
    assert.equal(shifted(), false)
    app.value = undefined
    await nextTick()
    assert.equal(shifted(), true)
})

test('Icon 示例默认全量自动修正，切换原始模式保留筛选和选中项', async t => {
    const { mioGlyphs } = await import(mioSource('components/mio-icon/glyphs.ts'))
    const { state } = await mount(t, 'pages/component/icon.uvue', {}, {
        registerIconFamily() {}, useMioTheme: () => ({ isDark: false })
    })
    assert.deepEqual(state.filteredIcons.value, Object.keys(mioGlyphs))
    assert.equal(state.offsetMode.value, 'active')
    state.search.value = ' CHEVRON '
    state.selectedIcon.value = 'chevron-left'
    const filtered = state.filteredIcons.value
    assert.ok(filtered.includes(state.selectedIcon.value))
    state.offsetMode.value = 'original'
    assert.deepEqual(state.filteredIcons.value, filtered)
    assert.equal(state.selectedIcon.value, 'chevron-left')
})

test('Icon 按根样式字号修正后旋转和缩放，撤销或关闭时不残留', async t => {
    const rootStyle = { fontSize: '20px', transform: 'rotate(90deg) scale(2)' }
    const { props, state } = await mount(t, 'icon', { name: 'search', rootStyle })
    const style = () => state.glyphStyle.value
    assert.equal(style().transform, 'rotate(90deg) scale(2) translate(0.3104px, 0.3184px)')
    assert.equal(rootStyle.transform, 'rotate(90deg) scale(2)')
    props.opticalAlignment = false
    await nextTick()
    assert.equal(style().transform, rootStyle.transform)
    props.opticalAlignment = true
    props.rootStyle = ['font-size:16px', { transform: 'none' }]
    await nextTick()
    assert.equal(style().transform, 'translate(0.24832px, 0.25472px)')
    delete props.rootStyle
    await nextTick()
    assert.equal(style().transform, 'translate(1.552%, 1.592%)')
})

test('Icon 混合样式数组按最后指定的字号绘制并对齐，零偏移字形跳过配置读取', async t => {
    let reads = 0
    const { state, props } = await mount(t, 'icon', {
        name: 'circle', size: 16, rootStyle: [{ fontSize: '32px' }, 'font-size: 20px']
    }, { useMioComponentConfig: () => ({ get() { reads++; return true } }) })
    const style = () => state.glyphStyle.value
    assert.equal(style().transform, undefined)
    assert.equal(reads, 0)
    props.name = 'search'
    await nextTick()
    assert.equal(style()['font-size'], '20px')
    assert.equal(style().fontSize, undefined)
    assert.equal(style().transform, 'translate(0.3104px, 0.3184px)')
    props.rootStyle = ['font-size: 18px', [{ fontSize: '24px' }], 'font-size: 32px']
    await nextTick()
    assert.equal(style()['font-size'], '32px')
    assert.equal(style().transform, 'translate(0.49664px, 0.50944px)')
    props.rootStyle = { fontSize: 28 }
    await nextTick()
    assert.equal(style()['font-size'], '28px')
    assert.equal(style().transform, 'translate(0.43456px, 0.44576px)')
})

test('Icon 注册字库只更新使用该库的图标，同名注册仍可替换字形', t => {
    const family = { fontFamily: 'Tracking', glyphs: { logo: 'A' } }
    registerIconFamily('tracked', family)
    const seen = []
    t.after(watchEffect(() => { seen.push(resolveIcon('tracked:logo').glyph) }, { flush: 'sync' }))
    for (let i = 0; i < 50; i++) registerIconFamily('unused-' + i, family)
    assert.deepEqual(seen, ['A'])
    registerIconFamily('tracked', { ...family, glyphs: { logo: 'B' } })
    assert.deepEqual(seen, ['A', 'B'])
})

test('复用内置字体名的自定义库仍保持独立，默认库缺字回退后恢复内置偏移', async t => {
    const { iconLeadingBlank, isBuiltinIcon } = await import(mioSource('components/mio-icon/index.ts'))
    const { glyph, fontFamily } = resolveIcon('mio:search')
    registerIconFamily('alias-test', { fontFamily, glyphs: { lookup: glyph } })
    setDefaultIconFamily('alias-test')
    t.after(() => setDefaultIconFamily('mio'))
    const { props, state } = await mount(t, 'icon', { name: 'lookup', size: 20 })
    assert.equal(isBuiltinIcon(state.icon.value), false)
    assert.equal(state.glyphStyle.value.transform, undefined)
    assert.equal(iconLeadingBlank('alias-test:lookup', 20), 0)
    props.name = 'search'
    await nextTick()
    assert.equal(isBuiltinIcon(state.icon.value), true)
    assert.equal(state.glyphStyle.value.transform, 'translate(0.3104px, 0.3184px)')
})

test('缺失图标按实际库名和字形去重，空名和探测静默，晚注册可恢复', async t => {
    const log = t.mock.method(console, 'warn', () => {})
    const { state, props } = await mount(t, 'icon', { name: '' })
    assert.equal(state.icon.value, undefined)
    assert.equal(resolveIcon('late-demo:missing'), undefined)
    assert.equal(log.mock.callCount(), 0)
    props.name = 'late-demo:missing'
    await nextTick()
    assert.equal(state.icon.value, undefined)
    const second = await mount(t, 'icon', { family: 'late-demo', name: 'missing' })
    assert.equal(second.state.icon.value, undefined)
    assert.equal(log.mock.callCount(), process.env.NODE_ENV === 'production' ? 0 : 1)
    registerIconFamily('late-demo', { fontFamily: 'Late', glyphs: { missing: '★' } })
    await nextTick()
    assert.equal(state.icon.value.glyph, '★')
})

test('Icon 组合根样式、角度、镜像与光学平移，外部字库和零偏移字形仍可变换', async t => {
    const { props, state } = await mount(t, 'icon', {
        name: 'search', size: 20, rotate: -45, flip: 'horizontal', rootStyle: 'transform: scale(2)'
    })
    const transform = () => state.glyphStyle.value.transform
    assert.equal(transform(), 'scale(2) rotate(-45deg) scale(-1, 1) translate(0.3104px, 0.3184px)')
    props.name = 'circle'
    props.flip = 'vertical'
    await nextTick()
    assert.equal(transform(), 'scale(2) rotate(-45deg) scale(1, -1)')
    registerIconFamily('flip-test', { fontFamily: 'Custom', glyphs: { example: 'A' } })
    props.name = 'flip-test:example'
    props.flip = 'both'
    props.rotate = 90
    delete props.rootStyle
    await nextTick()
    assert.equal(transform(), 'rotate(90deg) scale(-1, -1)')
    props.rotate = NaN
    delete props.flip
    await nextTick()
    assert.equal(transform(), undefined)
})

test('Icon 示例代码反映旋转、翻转和连续播放选项', async t => {
    const { state } = await mount(t, 'icon', { name: 'search', spin: true, rotate: 90 })
    assert.match(state.glyphStyle.value.transform, /^rotate\(90deg\)/)
    const { state: demo } = await mount(t, 'pages/component/icon.uvue', {}, {
        registerIconFamily() {}, useMioTheme: () => ({ isDark: false })
    })
    demo.angle.value = '-90'
    demo.flip.value = 'vertical'
    demo.spin.value = true
    assert.equal(demo.previewCode.value, '<mio-icon name="search" :size="32" :rotate="-90" flip="vertical" spin />')
})
