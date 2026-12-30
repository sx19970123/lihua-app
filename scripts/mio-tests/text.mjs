import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { Comment, compile, h, nextTick, proxyRefs, reactive, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { frameClock, mountMotionView, view } from './motion-view.mjs'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { fitText, truncateText } = await import(mioSource('components/mio-text/core/truncate.ts'))
const { fallbackGraphemes, splitGraphemes } = await import(mioSource('utils/mio/components/graphemes.ts'))

test('Text 五端保留量测节点和滚动副本，换文时两层轮流占位', () => {
    for (const platform of ['WEB', 'MP-WEIXIN', 'APP-ANDROID', 'APP-IOS', 'APP-HARMONY']) {
        const targets = new Set(platform.startsWith('APP-') ? ['APP', platform] : [platform])
        // 渲染真实模板，同时展示量测节点、滚动副本和换文前后两层。
        function render(part, current = 0) {
            const file = mioSource('components/mio-text/parts/' + part + '.uvue')
            const { descriptor, errors } = parse(preprocess(file, targets))
            assert.deepEqual(errors, [], platform + ' ' + part)
            const draw = compile(descriptor.template.content, { prefixIdentifiers: true, comments: false, isCustomElement: () => true })
            return draw({
                props: {}, measuring: true, scrolling: true, content: '正文',
                candidate: { body: '量测' }, visible: { body: '正文' }, texts: ['甲', '乙'], flow: current, current
            }, [])
        }
        const marquee = render('marquee')
        const [original, , copy] = marquee.children[0].children
        assert.equal(copy.children, original.children, platform)
        assert.deepEqual(render('expandable').children[1].children.map(node => node.props.ref), ['ruler', 'sample'], platform)
        for (const node of [render('shimmer').children[1], marquee.children[1]]) {
            assert.equal(node.children[0].props.ref, 'sample', platform)
            assert.equal(node.children[0].children, original.children, platform)
        }
        for (const current of [0, 1]) {
            const planes = render('switch', current).children[0].children
            assert.equal(planes.length, 2)
            assert.doesNotMatch(planes[current].props.class, /mio-text-overlay/, platform)
            assert.match(planes[1 - current].props.class, /mio-text-overlay/, platform)
        }
    }
})

// 同一实例切换模式，核对真实模板传给窗口和文字节点的属性。
async function textView(t, platforms, input = {}) {
    const targets = new Set(platforms)
    const file = mioSource('components/mio-text/mio-text.uvue')
    const { descriptor } = parse(preprocess(file, targets))
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })
    const { state, props, events } = await mount(t, 'text', { text: '甲\r\n乙', ...input }, {
        onResize: () => assert.fail('静态入口不应注册跑马灯尺寸监听')
    }, {}, targets)
    const context = proxyRefs(state)
    return async changes => {
        Object.assign(props, changes)
        await nextTick()
        const root = render(context, [])
        assert.equal(root.children.filter(node => node.type !== Comment).length, props.copyable && props.text ? 2 : 1)
        return { root, label: root.children[0], events }
    }
}

test('Text 默认换行保留换行符和原文，样式落在各自节点并可撤销', async t => {
    const draw = await textView(t, ['WEB'])
    const initial = await draw()
    assert.equal(initial.label.type, 'text')
    assert.equal(initial.label.children, '甲\r\n乙')
    assert.match(initial.label.props.class, /mio-t-base/)
    assert.doesNotMatch(initial.label.props.class, /ellipsis|single|clamp/)
    const { root, label } = await draw({
        text: 'B'.repeat(60), size: 'sm', align: 'center', strong: true, decoration: 'underline',
        rootClass: 'tint', rootStyle: ['width:60%', { width: '50%' }], color: '#345678', lines: 2
    })
    assert.match(root.props.class, /tint/)
    assert.equal(root.props.style.width, '50%')
    assert.equal(label.children, 'B'.repeat(60))
    for (const name of ['mio-t-sm', 'mio-text-center', 'mio-text-strong', 'mio-text-underline']) {
        assert.ok(label.props.class.split(' ').includes(name))
    }
    assert.match(label.props.style, /color:#345678/)
    assert.doesNotMatch(label.props.class, /ellipsis|single|clamp/)
    const reset = await draw({ rootClass: '', rootStyle: '', color: '', decoration: 'none', strong: false, text: '' })
    assert.equal(reset.label.children, '')
    assert.doesNotMatch(reset.root.props.class, /tint/)
    assert.deepEqual(reset.root.props.style, {})
    assert.doesNotMatch(reset.label.props.class, /underline|strong/)
    assert.doesNotMatch(reset.label.props.style, /color/)
})

test('Text 九种排版角色复用原生节点，字号、字重、斜体和颜色分别覆盖与撤销', async t => {
    const draw = await textView(t, ['WEB'], { variant: 'h1' })
    for (const [variant, size, weight, secondary] of [
        ['h1', '2xl', 700], ['h2', 'xl', 700], ['h3', 'lg', 700], ['h4', 'base', 600],
        ['h5', 'sm', 600], ['h6', 'sm', 600, true], ['body', 'lg', 400],
        ['caption', 'sm', 400, true], ['footnote', '2xs', 400, true], [undefined, 'base', 400]
    ]) {
        const { label } = await draw({ variant })
        assert.equal(label.type, 'text')
        assert.equal(label.ref, null)
        assert.equal(label.children, '甲\r\n乙')
        const classes = label.props.class.split(' ')
        assert.ok(classes.includes('mio-t-' + size))
        assert.equal(classes.includes('mio-w-bold'), weight === 700)
        assert.equal(classes.includes('mio-text-strong'), weight === 600)
        assert.equal(label.props.style, secondary ? 'color:var(--mio-secondary-color);' : '')
    }
    const title = (await draw({ variant: 'h1', size: 'base', strong: false, italic: true, color: 'danger' })).label
    assert.match(title.props.class, /mio-t-base mio-text-italic/)
    assert.doesNotMatch(title.props.class, /bold|strong/)
    assert.equal(title.props.style, 'color:var(--mio-danger-text);')
    const reset = (await draw({ size: undefined, strong: undefined, italic: false, color: undefined })).label
    assert.match(reset.props.class, /mio-t-2xl mio-w-bold/)
    assert.doesNotMatch(reset.props.class, /italic/)
    assert.equal(reset.props.style, '')
    assert.match((await draw({ variant: 'body', strong: true })).label.props.class, /mio-text-strong/)
})

test('Text 九种语义色在静态和绘制时取同一主题字段，保留自定义色和 CSS 变量', async t => {
    const draw = await textView(t, ['WEB'], { variant: 'caption' })
    const { lightPalette, darkPalette } = await import(mioSource('utils/mio/components/color.ts'))
    const { textColor } = await import(mioSource('components/mio-text/core/typography.ts'))
    for (const color of ['emphasis', 'secondary', 'tertiary', 'fourth', 'disabled', 'primary', 'success', 'warning', 'danger']) {
        const suffix = ['primary', 'success', 'warning', 'danger'].includes(color) ? 'text' : 'color'
        const { label } = await draw({ color })
        assert.equal(label.props.style, 'color:var(--mio-' + color + '-' + suffix + ');')
        for (const palette of [lightPalette, darkPalette]) {
            const field = color + (suffix === 'text' ? 'Text' : 'Color')
            assert.equal(textColor(color, palette), palette[field])
        }
    }
    for (const color of ['var(--custom)', '#345678', 'rgba(1,2,3,.6)', 'red']) {
        assert.equal((await draw({ color })).label.props.style, 'color:' + color + ';')
        assert.equal(textColor(color, darkPalette), color)
    }
    assert.equal((await draw({ color: undefined })).label.props.style, 'color:var(--mio-secondary-color);')
})

test('Text 字形预设同步到省略、滚动、收展、扫光和换文，鸿蒙斜体保留原字形', async t => {
    const draw = await textView(t, ['WEB'], { variant: 'h2', text: 'Mio UI', color: 'success', italic: true })
    const font = 'mio-t-xl mio-w-bold mio-text-italic'
    const clamp = (await draw({ overflow: 'ellipsis', lines: 2, align: 'center' })).label
    assert.equal(clamp.props.font, font)
    const expand = (await draw({ expandable: true })).label
    assert.equal(expand.props.size, 'xl')
    assert.equal(expand.props['font-class'], font)
    assert.equal(expand.props['color-style'], 'color:var(--mio-success-text);')
    const marquee = (await draw({ overflow: 'marquee' })).label
    assert.equal(marquee.props['font-class'], font)
    assert.equal(marquee.props['color-style'], expand.props['color-style'])
    const shine = (await draw({ overflow: 'wrap', effect: 'shimmer' })).label
    assert.equal(shine.props['font-class'], font)
    assert.equal(shine.props.color, 'success')
    const transition = (await draw({ transition: 'reveal' })).label
    assert.equal(transition.props.size, 'xl')
    assert.equal(transition.props['font-class'], font)
    assert.equal(transition.props.shimmer, true)
    const harmony = await textView(t, ['APP', 'APP-HARMONY'], { text: 'Mio', italic: true, effect: 'shimmer' })
    assert.equal((await harmony()).label.type, 'text')
    const fade = (await harmony({ transition: 'reveal' })).label
    assert.equal(fade.props.transition, 'fade')
    assert.equal(fade.props.shimmer, false)
    assert.equal((await harmony({ italic: false })).label.props.transition, 'reveal')
})

test('Text 五端标记随单行省略、选择和颜色走，代码优先，清空和撤销不留底色', async t => {
    for (const platform of ['WEB', 'MP-WEIXIN', 'APP-IOS', 'APP-ANDROID', 'APP-HARMONY']) {
        const targets = platform.startsWith('APP-') ? ['APP', platform] : [platform]
        const draw = await textView(t, targets, {
            mark: true, variant: 'h3', color: 'warning', decoration: 'underline', overflow: 'ellipsis',
            align: 'end', selectable: true, copyable: true
        })
        const { root, label } = await draw()
        assert.equal(label.props['user-select'], true)
        assert.equal(root.children[1].children[0].props.text, '甲\r\n乙')
        assert.doesNotMatch(label.props.class, /mio-text-mark/)
        const [span] = label.children
        assert.equal(span.type, 'text')
        assert.equal(span.children, '甲 乙')
        assert.match(span.props.class, /mio-text-mark mio-t-lg mio-w-bold mio-text-underline mio-text-single/)
        assert.equal(span.props.style, 'color:var(--mio-warning-text);')
        const coded = (await draw({ code: true })).label
        if (platform === 'APP-IOS') {
            assert.equal(coded.type, 'NativeCode')
            assert.equal(coded.props.text, '甲 乙')
            assert.match(coded.props.label.box, /mio-text-fit-end/)
            assert.equal(coded.props.label.mark, false)
        } else {
            assert.equal(coded.children, '甲 乙')
            assert.match(coded.props.class, /mio-text-fit-end/)
            assert.match(coded.props.class, /mio-text-code/)
            assert.doesNotMatch(coded.props.class, /mio-text-mark/)
        }
        assert.doesNotMatch((await draw({ text: '' })).label.props.class, /code|mark|fit/)
        const plain = (await draw({ text: '正文', mark: false, code: false })).label
        assert.equal(plain.children, '正文')
        assert.doesNotMatch(plain.props.class, /code|mark|fit/)
    }
})

test('Text 五端仅 iOS 静态单行代码修正线位，其他分支使用系统装饰', async t => {
    const text = '周六10:00出发'
    for (const platform of ['WEB', 'MP-WEIXIN', 'APP-IOS', 'APP-ANDROID', 'APP-HARMONY']) {
        const draw = await textView(t, platform.startsWith('APP-') ? ['APP', platform] : [platform], {
            text, code: true, italic: true, decoration: 'underline', color: 'primary', selectable: true, copyable: true
        })
        for (const overflow of ['wrap', 'ellipsis']) {
            const { root, label } = await draw({ overflow })
            assert.equal(root.children[1].children[0].props.text, text)
            if (platform === 'APP-IOS') {
                assert.equal(label.type, 'NativeCode')
                assert.equal(label.props.text, text)
                assert.equal(label.props.single, overflow === 'ellipsis')
                assert.equal(label.props.selectable, true)
            } else {
                assert.equal(label.type, 'text')
                assert.equal(label.children, text)
                assert.match(label.props.class, /mio-text-italic mio-text-code mio-text-underline/)
            }
        }
        for (const [changes, type] of [
            [{ transition: 'fade' }, 'TextSwitch'],
            [{ expandable: true }, 'ExpandableText'],
            [{ overflow: 'marquee' }, 'TextMarquee']
        ]) {
            const part = (await draw({ ...changes, decoration: 'line-through' })).label
            assert.equal(part.type, type)
            assert.equal(part.props['decoration-class'], 'mio-text-line-through')
            assert.ok(!('rule' in part.props))
        }
        const multi = (await draw({ overflow: 'ellipsis', lines: 2, transition: 'none', expandable: false })).label
        assert.equal(multi.type, 'text')
        assert.match(multi.props.class, /mio-text-line-through/)
        const wrap = (await draw({ overflow: 'wrap', text: text + '\n' + text })).label
        assert.equal(wrap.type, 'text')
        assert.match(wrap.props.class, /mio-text-line-through/)
        const plain = (await draw({ text, code: false })).label
        assert.equal(plain.type, 'text')
        assert.match(plain.props.class, /mio-text-line-through/)
        assert.equal((await draw({ code: true, decoration: 'none' })).label.type, 'text')
        assert.equal((await draw({ text: '', decoration: 'underline' })).label.type, 'text')
    }
})

test('Text iOS 静态代码只有一份原文，单行不量高，自动换行和尺寸失效时还原原生装饰', async t => {
    const { textStyle, textLeading } = await import(mioSource('components/mio-text/core/typography.ts'))
    const part = 'components/mio-text/parts/native-code.uvue'
    const text = '周六10:00出发'
    const label = (size, decoration) => textStyle({ text, size, decoration, color: 'primary', code: true, italic: true, align: 'end' })
    const { descriptor } = parse(preprocess(mioSource(part)))
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })
    let observing = 0, resize, reads = 0, height = 20
    const node = { get offsetHeight() { reads++; return height } }
    const { state, props, unmount } = await mount(t, part, {
        text, label: label('base', 'underline'), selectable: true, single: true
    }, {
        observeElementSize(element, callback) {
            assert.equal(element, node)
            observing++
            resize = callback
            return () => { observing-- }
        }
    })
    const draw = () => render(proxyRefs(state), []).children.filter(n => n.type !== Comment)
    state.box.value = node
    await nextTick()
    for (const size of Object.keys(textLeading)) {
        for (const decoration of ['underline', 'line-through']) {
            props.label = label(size, decoration)
            await nextTick()
            const [ink, line] = draw()
            assert.equal(ink.type, 'text')
            assert.equal(ink.children, text)
            assert.equal(ink.props['user-select'], true)
            assert.equal(ink.props['max-lines'], 1)
            assert.match(ink.props.class, /mio-text-italic mio-text-code mio-text-end/)
            assert.doesNotMatch(ink.props.class, /underline|line-through/)
            assert.equal(line.type, 'view')
            assert.equal(line.children, null)
            const style = line.props.style
            assert.equal(style.backgroundColor, 'var(--mio-primary-text)')
            const top = parseFloat(style.top)
            assert.ok(top > 0 && top + parseFloat(style.height) <= textLeading[size])
            assert.equal(top > textLeading[size] / 2, decoration === 'underline')
        }
    }
    assert.equal(observing, 0)
    assert.equal(reads, 0)
    Object.assign(props, { single: false, label: label('base', 'underline') })
    await nextTick()
    assert.equal(observing, 1)
    assert.equal(draw()[1].props.style.top, '17px')
    assert.equal(reads, 1)
    for (let i = 0; i < 24; i++) {
        props.text = text + i
        await nextTick()
        assert.equal(draw()[0].children, props.text)
    }
    assert.equal(reads, 1)
    for (const h of [40, 40000, 0, NaN]) {
        height = h
        resize()
        await nextTick()
        assert.equal(draw().length, 1)
        assert.match(draw()[0].props.class, /mio-text-underline/)
    }
    height = 20
    resize()
    await nextTick()
    assert.equal(draw().length, 2)
    props.single = true
    await nextTick()
    assert.equal(observing, 0)
    props.single = false
    await nextTick()
    assert.equal(observing, 1)
    unmount()
    assert.equal(observing, 0)

    const unsupported = await mount(t, part, { text, label: label('sm', 'line-through'), single: false }, {
        observeElementSize: () => null
    })
    unsupported.state.box.value = { offsetHeight: 17 }
    await nextTick()
    const native = render(proxyRefs(unsupported.state), []).children.filter(n => n.type !== Comment)
    assert.equal(native.length, 1)
    assert.match(native[0].props.class, /mio-text-line-through/)
})

test('Text 只有 iOS 斜体行内标记分层，混排原文、对齐、省略和复制保持一致', async t => {
    const text = '周六 10:00 出发 · 周六ABC出发 · A中文+!#🦉'
    for (const platform of ['WEB', 'MP-WEIXIN', 'APP-IOS', 'APP-ANDROID', 'APP-HARMONY']) {
        const targets = platform.startsWith('APP-') ? ['APP', platform] : [platform]
        const draw = await textView(t, targets, {
            text, mark: true, italic: true, strong: true, selectable: true, copyable: true,
            align: 'center', overflow: 'ellipsis', lines: 1
        })
        const { root, label } = await draw()
        assert.equal(root.children[1].children[0].props.text, text)
        if (platform !== 'APP-IOS') {
            assert.equal(label.children[0].children, text)
            assert.match(label.children[0].props.class, /mio-text-mark/)
            continue
        }
        const [fill, ink] = label.children
        assert.equal(fill.type, 'MarkFill')
        assert.equal(fill.props.text, text)
        assert.equal(ink.children, text)
        assert.equal(ink.props['user-select'], true)
        assert.equal(fill.props.lines, ink.props['max-lines'])
        assert.ok(ink.props.class.includes(fill.props['align-class']))
        assert.ok(ink.props.class.includes(fill.props['font-class']))
        assert.doesNotMatch(ink.props.class, /mio-text-mark/)
        for (const changes of [{ transition: 'fade' }, { expandable: true }]) {
            const part = (await draw(changes)).label
            assert.equal(part.props['layered-mark'], true)
            assert.equal(part.props.mark, false)
        }
        assert.match((await draw({ overflow: 'marquee' })).label.props['decoration-class'], /mio-text-mark/)
        const code = (await draw({ overflow: 'wrap', transition: 'none', code: true })).label
        assert.equal(code.children, text)
        assert.match(code.props.class, /mio-text-code/)
        const plain = (await draw({ code: false, italic: false })).label
        assert.match(plain.children[0].props.class, /mio-text-mark/)
        assert.equal((await draw({ italic: true, text: '' })).label.type, 'text')
    }
})

test('Text iOS 斜体标记先画实色再统一透明，尾文单独渐隐，操作不染色', async t => {
    const theme = reactive({ isDark: false })
    const { darkPalette, lightPalette, withOpacity } = await import(mioSource('utils/mio/components/color.ts'))
    const part = 'components/mio-text/parts/mark-fill.uvue'
    const { state } = await mount(t, part, {
        text: '周六10:00', fontClass: 'mio-t-lg mio-text-italic', alignClass: 'mio-text-center',
        tail: '…', tailOpacity: 0.5, action: '展开', size: 'lg'
    }, { useMioTheme: () => theme })
    const { descriptor } = parse(preprocess(mioSource(part)))
    const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })
    for (const palette of [lightPalette, darkPalette]) {
        theme.isDark = palette === darkPalette
        const layer = render(proxyRefs(state), [])
        const [body, tail, action] = layer.children
        assert.equal(layer.props.flatten, false)
        assert.equal(withOpacity(body.props.style.backgroundColor, layer.props.style.opacity), palette.markBg)
        assert.equal(tail.props.style.backgroundColor, withOpacity(body.props.style.backgroundColor, 0.5))
        assert.equal(action.children, '展开')
        assert.equal(action.props.style, undefined)
    }
})

test('Text 保留标记和代码时跳过扫光，支持淡入、跑马灯与行内展开', async t => {
    const draw = await textView(t, ['WEB'], { text: 'MIO-2607', mark: true, effect: 'shimmer' })
    assert.equal((await draw()).label.type, 'text')
    const change = (await draw({ transition: 'reveal' })).label
    assert.equal(change.props.mark, true)
    assert.equal(change.props.transition, 'fade')
    assert.equal(change.props.shimmer, false)
    const rolling = (await draw({ overflow: 'marquee' })).label
    assert.equal(rolling.props.compact, true)
    assert.match(rolling.props['decoration-class'], /mio-text-mark/)
    const clamp = (await draw({ overflow: 'ellipsis', lines: 2, align: 'center' })).label
    assert.equal(clamp.props.mark, true)
    const marked = (await draw({ expandable: true })).label
    assert.equal(marked.props.mark, true)
    assert.equal(marked.props['font-class'], 'mio-t-base')
    const code = (await draw({ code: true })).label
    assert.equal(code.props.mark, false)
    assert.match(code.props['box-class'], /mio-text-fit-center/)
    assert.match(code.props['font-class'], /mio-text-code/)
    assert.equal((await draw({ overflow: 'wrap' })).label.props.transition, 'fade')
    const reset = (await draw({ mark: false, code: false })).label
    assert.equal(reset.props.transition, 'reveal')
    assert.equal(reset.props.shimmer, true)
})

for (const platform of ['WEB', 'MP-WEIXIN', 'APP-IOS', 'APP-ANDROID', 'APP-HARMONY']) {
    const app = platform.startsWith('APP-')
    test('Text ' + platform + ' 单行、多行省略和恢复换行', async t => {
        const draw = await textView(t, app ? ['APP', platform] : [platform], { overflow: 'ellipsis' })
        for (const lines of [undefined, 0, -1, NaN, Infinity, 0.2]) {
            const { label } = await draw({ lines })
            assert.equal(label.children, '甲 乙')
            assert.match(label.props.class, /mio-text-single/)
            assert.match(label.props.class, /mio-text-ellipsis/)
            if (app) assert.equal(label.props['max-lines'], 1)
        }
        const { label } = await draw({ lines: 3.7, align: 'end', decoration: 'line-through' })
        assert.equal(label.type, platform === 'WEB' ? 'TextClamp' : 'text')
        assert.equal(label.props.text ?? label.children, '甲\r\n乙')
        assert.match(label.props.class, /mio-text-end/)
        assert.match(label.props.class, /mio-text-line-through/)
        assert.doesNotMatch(label.props.class, /mio-text-single/)
        if (app) {
            assert.equal(label.props['max-lines'], 3)
            assert.doesNotMatch(label.props.style, /webkit/)
        } else {
            assert.match(label.props.style, /-webkit-line-clamp:3/)
            assert.match(label.props.class, /mio-text-clamp/)
        }
        const wrap = (await draw({ overflow: 'wrap' })).label
        assert.equal(wrap.children, '甲\r\n乙')
        assert.doesNotMatch(wrap.props.class, /ellipsis|single|clamp/)
        assert.doesNotMatch(wrap.props.style, /line-clamp/)
        if (app) assert.equal(wrap.props['max-lines'], -1)
    })
}

test('Text Web 多行居中或右对齐只在省略号越界时留宽，换文或改宽后重新判断', async t => {
    const previous = globalThis.UniResizeObserver
    let resize, observing = 0, reads = 0, scrollWidth = 160
    globalThis.UniResizeObserver = class {
        constructor(check) { resize = check }
        observe(target) { assert.equal(target, node.parentElement); observing++ }
        disconnect() { observing-- }
    }
    t.after(() => { globalThis.UniResizeObserver = previous })
    const node = { parentElement: {}, offsetWidth: 160, get scrollWidth() { reads++; return scrollWidth } }
    const draw = await textView(t, ['WEB'], { overflow: 'ellipsis', lines: 2, align: 'center' })
    const initial = (await draw()).label
    assert.equal(initial.type, 'TextClamp')
    const clamp = await mount(t, 'components/mio-text/parts/clamp.uvue', initial.props)
    clamp.state.label.value = node
    async function padding(changes) {
        const { label } = await draw(changes)
        assert.equal(label.type, 'TextClamp')
        Object.assign(clamp.props, label.props)
        await flush()
        return clamp.state.padding.value
    }
    assert.equal(await padding(), '')
    assert.equal(observing, 1)
    scrollWidth = 165
    assert.match(await padding({ text: fullText }), /padding-inline:0.5em/)
    const count = reads
    resize()
    assert.match(await padding({ color: '#333', mark: true }), /padding-inline/)
    assert.equal(reads, count)
    node.offsetWidth = 180
    resize()
    assert.equal(await padding(), '')
    scrollWidth = 195
    assert.match(await padding({ align: 'end' }), /padding-right:1em/)
    assert.equal((await draw({ align: 'start' })).label.type, 'text')
    clamp.unmount()
    assert.equal(observing, 0)
    assert.equal((await draw({ align: 'center', lines: 1 })).label.type, 'text')
    assert.equal((await draw({ overflow: 'wrap', lines: 2 })).label.type, 'text')
    assert.equal(observing, 0)
})

test('Text 普通文本没有节点引用，显式换文才挂载双层，滚动、复杂省略和展开独立处理', async t => {
    const draw = await textView(t, ['WEB'])
    for (const mode of ['wrap', 'ellipsis']) {
        const { label } = await draw({ overflow: mode })
        assert.equal(label.type, 'text')
        assert.equal(label.ref, null)
    }
    const single = (await draw({ transition: 'reveal', effect: 'shimmer', selectable: true })).label
    assert.equal(single.type, 'TextSwitch')
    assert.equal(single.props.text, '甲 乙')
    assert.equal(single.props.single, true)
    assert.equal(single.props.shimmer, false)
    assert.equal(single.props.selectable, true)
    const wrap = (await draw({ overflow: 'wrap', transition: 'fade' })).label
    assert.equal(wrap.type, 'TextSwitch')
    assert.equal(wrap.props.transition, 'fade')
    assert.equal(wrap.props.shimmer, true)
    assert.equal(wrap.props.text, '甲\r\n乙')
    assert.equal((await draw({ overflow: 'marquee' })).label.type, 'TextMarquee')
    assert.equal((await draw({ overflow: 'ellipsis', lines: 2 })).label.type, 'text')
    assert.equal((await draw({ lines: 1, expandable: true })).label.type, 'ExpandableText')
    assert.equal((await draw({ expandable: false, ellipsisPosition: 'middle' })).label.type, 'ExpandableText')
})

test('Text 仅在默认换行且没有显式换行时挂载扫光，保留省略和跑马灯优先级', async t => {
    const draw = await textView(t, ['WEB'], {
        effect: 'shimmer', align: 'center', size: 'sm', decoration: 'underline', staticEllipsis: true, color: '#123456'
    })
    assert.equal((await draw()).label.type, 'text')
    const { label } = await draw({ overflow: 'marquee' })
    assert.equal(label.type, 'TextMarquee')
    assert.equal(label.props.speed, 30)
    assert.equal(label.props.gap, 24)
    assert.equal(label.props['static-ellipsis'], true)
    const wrap = (await draw({ overflow: 'wrap' })).label
    assert.equal(wrap.children, '甲\r\n乙')
    const shimmer = (await draw({ text: '正在整理', shimmerInterval: 1000 })).label
    assert.equal(shimmer.props.interval, 1000)
    assert.equal(shimmer.type, 'TextShimmer')
    assert.equal(shimmer.props.color, '#123456')
    assert.equal(shimmer.props.active, true)
    assert.equal(shimmer.props['font-class'], 'mio-t-sm')
    assert.equal(shimmer.props['decoration-class'], 'mio-text-underline')
    assert.equal((await draw({ overflow: 'ellipsis' })).label.type, 'text')
    assert.equal((await draw({ expandable: true })).label.type, 'ExpandableText')
    assert.equal((await draw({ overflow: 'wrap', text: '' })).label.type, 'text')
})

const fullText = '甲乙丙丁戊己庚辛壬癸'.repeat(5)
const defaults = {
    text: fullText, lines: 3, position: 'end', expandable: true,
    expandText: '展开', collapseText: '收起', hideCollapse: false
}

// 每行十个完整字素，行高二十。行内操作和省略号同样占位。
function heightOf(run, columns = 10) {
    const lines = (run.body + run.action).split(/\r?\n/).reduce((sum, line) =>
        sum + Math.max(1, Math.ceil(splitGraphemes(line).length / columns)), 0)
    return lines * 20
}

test('Text 只有实际越界才保留末行入口，自定义操作、省略号和间距一起占位', async () => {
    for (const count of [3, 30]) {
        const text = fullText.slice(0, count)
        const calls = []
        const result = await fitText({ ...defaults, text }, 20, async run => {
            calls.push(run)
            return heightOf(run)
        })
        assert.deepEqual(calls, [{ body: text, action: '' }])
        assert.deepEqual(result.collapsed, result.expanded)
        assert.equal(result.collapsed.action, '')
    }
    for (const expandText of ['展开', ' 查看全文 ', '  ']) {
        const label = expandText.trim() || '展开'
        const result = await fitText({ ...defaults, expandText, collapseText: '收起全文' }, 20, async run => heightOf(run))
        assert.deepEqual(result.collapsed, { body: fullText.slice(0, 28 - label.length) + '…', action: '\u00a0' + label })
        assert.equal(result.collapsedHeight, 60)
        assert.deepEqual(result.expanded, { body: fullText, action: '\u00a0收起全文' })
        assert.equal(result.expandedHeight, 120)
    }
})

test('Text 首部、中间和尾部按完整字素省略，保留扩展名、换行符和组合表情', async () => {
    const parts = ['👨‍👩‍👧‍👦', '🇨🇳', 'e\u0301', '👩🏽‍💻', '\r\n', '尾']
    assert.deepEqual(splitGraphemes(parts.join('')), parts)
    assert.deepEqual(fallbackGraphemes(parts.join(''), Infinity), parts)
    assert.deepEqual(truncateText(parts, 2, 'end'), { body: '👨‍👩‍👧‍👦🇨🇳…', prefix: '👨‍👩‍👧‍👦🇨🇳' })
    assert.deepEqual(truncateText(parts, 3, 'start'), { body: '…👩🏽‍💻\r\n尾', prefix: '' })
    assert.deepEqual(truncateText(parts, 2, 'middle'), { body: '👨‍👩‍👧‍👦…尾', prefix: '👨‍👩‍👧‍👦' })
    for (const [position, expected] of [['start', '…67890.pdf'], ['middle', '文件12…0.pdf'], ['end', '文件1234567…']]) {
        const text = '文件1234567890.pdf'
        const layout = await fitText({ ...defaults, text, lines: 1, expandable: false, position }, 20, async run => heightOf(run))
        assert.deepEqual(layout.collapsed, { body: expected, action: '' })
        assert.deepEqual(layout.expanded, { body: text, action: '' })
    }
})

test('Text 长文量测次数按二分查找增长，显式换行和极窄窗口仍可展开', async () => {
    let reads = 0
    let longestCandidate = 0
    const text = fullText.repeat(200)
    const layout = await fitText({ ...defaults, text }, 20, async run => {
        reads++
        if (run.body !== text) longestCandidate = Math.max(longestCandidate, run.body.length)
        return heightOf(run)
    })
    assert.ok(reads <= 10)
    assert.ok(longestCandidate < 100)
    assert.equal(layout.collapsedHeight, 60)
    assert.equal(layout.collapsed.body, text.slice(0, 26) + '…')
    const lines = await fitText({ ...defaults, text: '甲\n乙\n丙\n丁', hideCollapse: true }, 20, async run => heightOf(run))
    assert.deepEqual(lines.collapsed, { body: '甲\n乙\n丙…', action: '\u00a0展开' })
    assert.deepEqual(lines.expanded, { body: '甲\n乙\n丙\n丁', action: '' })
    let minimumReads = 0
    const narrow = await fitText({ ...defaults, lines: 1 }, 20, async run => {
        if (run.body === '…') minimumReads++
        return heightOf(run, 2)
    })
    assert.deepEqual(narrow.collapsed, { body: '…', action: '\u00a0展开' })
    assert.equal(narrow.collapsedHeight, 40)
    assert.equal(minimumReads, 1)
})

test('Text 很多空行导致初次估算不足时仍找到实际末行，保留完整字素', async () => {
    const prefix = '👩🏽‍💻'.repeat(40)
    const text = prefix + '\n'.repeat(1000) + '末行'
    const layout = await fitText({ ...defaults, text }, 20, async run => heightOf(run))
    assert.equal(layout.collapsed.body, '👩🏽‍💻'.repeat(26) + '…')
    assert.equal(layout.expanded.body, text)
})

test('Text 选择与复制独立开关，普通尾省略不挂载量测，切换只发一组事件', async t => {
    const draw = await textView(t, ['WEB'], { selectable: true, expandable: true, copyable: true })
    const { root, label, events } = await draw()
    assert.equal(label.type, 'text')
    assert.equal(label.props['user-select'], true)
    assert.match(label.props.class, /mio-text-selectable/)
    const button = root.children[1].children[0]
    assert.equal(button.props.text, '甲\r\n乙')
    button.props.onCopy(button.props.text)
    button.props.onCopyError()
    const expanded = (await draw({ overflow: 'ellipsis' })).label
    assert.equal(expanded.type, 'ExpandableText')
    assert.equal(expanded.props.expanded, undefined)
    assert.equal(expanded.props.options.text, '甲\r\n乙')
    expanded.props.onToggle(true)
    await draw({ expanded: true })
    assert.deepEqual(events, [['copy', '甲\r\n乙'], ['copyError'], ['update:expanded', true], ['change', true]])
    const plain = (await draw({ selectable: false, expandable: false })).label
    assert.equal(plain.type, 'text')
    assert.doesNotMatch(plain.props.class, /selectable/)
    const middle = (await draw({ ellipsisPosition: 'middle' })).label
    assert.equal(middle.props.options.text, '甲 乙')
    assert.equal(middle.props.options.expandable, false)
    assert.equal((await draw({ text: '' })).label.type, 'text')
})

// 真实渲染 Text 的行内操作与 Collapse，平台只提供排版读数与帧时钟。
async function expandableView(t, input = {}, targets = new Set(['WEB'])) {
    const time = frameClock()
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts', targets))
    t.mock.method(clock, 'now', time.clock.now)
    t.mock.method(clock, 'subscribe', time.clock.subscribe)
    const preference = ref('full'), active = ref(true)
    const events = []
    const props = reactive({
        options: { ...defaults }, size: 'base', fontClass: 'mio-t-base', decorationClass: '', alignClass: '',
        colorStyle: '', boxClass: 'mio-text-static', mark: false, windowStyle: {}, copyable: false, ...input
    })
    const collapse = await view('mio-collapse/mio-collapse', { onPageShow() {}, onPageHide() {} }, {}, targets)
    const part = await view('mio-text/parts/expandable', {
        onResize() {},
        useMioComponentConfig: name => {
            assert.equal(name, 'text')
            return { get: field => field === 'motion' ? preference.value : undefined }
        }
    }, { 'mio-collapse': collapse }, targets)
    let state
    const component = { ...part, setup(input, ctx) {
        state = part.setup(input, ctx)
        return state
    } }
    const { find } = await mountMotionView(t, async () => ({
        render: () => active.value ? h(component, { ...props, onToggle: open => events.push(['toggle', open]) }) : null
    }))
    const rect = height => ({ left: 0, top: 0, width: 100, height })
    let reads = 0
    state.ruler.value.getBoundingClientRectAsync = async () => rect(20)
    state.sample.value.getBoundingClientRectAsync = async () => {
        reads++
        return rect(heightOf(state.candidate.value))
    }
    state.checkSize()
    await flush()
    assert.equal(state.pending.value, false)
    function unmount() { active.value = false; return nextTick() }
    return { state, props, events, unmount, find, style: find('mio-collapse')?.style, preference,
        advance: time.advance, frames: time.frames, reads: () => reads }
}

test('Text Web 祖先缩放后仍用布局高度收展，装饰与对齐不打断过渡', async t => {
    const { state, props, find, advance, frames } = await expandableView(t)
    let reads = 0
    const scaled = height => ({ left: 0, top: 0, width: 60, height: height * 0.6 })
    Object.assign(state.ruler.value, { offsetWidth: 100, offsetHeight: 20, getBoundingClientRectAsync: async () => scaled(20) })
    state.sample.value.offsetWidth = 100
    Object.defineProperty(state.sample.value, 'offsetHeight', { get() { reads++; return heightOf(state.candidate.value) } })
    state.sample.value.getBoundingClientRectAsync = async () => scaled(heightOf(state.candidate.value))
    props.fontClass = 'mio-t-base mio-text-strong'
    await flush()
    assert.ok(reads > 0)
    const count = reads
    const { style } = find('mio-collapse')
    state.toggle()
    await nextTick()
    assert.equal(style.height, '60px')
    advance(32)
    props.decorationClass = 'mio-text-underline'
    props.alignClass = 'mio-text-center'
    props.mark = true
    await flush()
    assert.equal(frames.size, 1)
    assert.equal(reads, count)
    advance(500)
    state.toggle()
    await nextTick()
    assert.equal(style.height, '120px')
})

test('Text Web 两次宽度取整结果相同，仍会在一个字刚好放下时撤销展开入口', async t => {
    const { state, props, find } = await expandableView(t)
    let width = 152.9
    const previous = globalThis.getComputedStyle
    globalThis.getComputedStyle = () => ({ width: width + 'px' })
    t.after(() => {
        if (previous) globalThis.getComputedStyle = previous
        else delete globalThis.getComputedStyle
    })
    Object.assign(state.ruler.value, { offsetWidth: 153, offsetHeight: 20 })
    state.sample.value.offsetWidth = 153
    Object.defineProperty(state.sample.value, 'offsetHeight', { get() {
        return heightOf(state.candidate.value, width < 153 ? 9 : 10)
    } })
    props.options = { ...defaults, lines: 1, text: '一二三四五六七八九十' }
    await flush()
    assert.equal(state.visible.value.action, '\u00a0展开')
    width = 153
    state.checkSize()
    await flush()
    assert.deepEqual(state.visible.value, { body: props.options.text, action: '' })
    assert.equal(find('mio-collapse'), null)
})

test('Text 首部和中间省略保留量测，只有需要行内操作时才挂载 Collapse', async t => {
    const { state, props, find, frames } = await expandableView(t, {
        options: { ...defaults, expandable: false, position: 'middle' }, mark: true, selectable: true
    })
    for (const position of ['middle', 'start']) {
        props.options = { ...props.options, position }
        await flush()
        assert.match(state.visible.value.body, /…/)
        assert.equal(state.visible.value.action, '')
        assert.ok(find('mio-text-mark'))
        assert.ok(find('mio-text-selectable'))
        assert.equal(find('mio-collapse'), null)
    }
    props.options = { ...defaults }
    props.expanded = true
    await flush()
    assert.equal(find('mio-collapse').style.height, '120px')
    assert.equal(frames.size, 0)
})

test('Text 折返中重新排版按新尺寸直接落位，收起文案和完整文案使用各自的实测高度', async t => {
    const { state, props, find, frames, advance } = await expandableView(t, { expanded: true })
    props.expanded = false
    await nextTick()
    advance(40)
    assert.equal(state.visible.value.body, fullText)
    let columns = 8
    state.ruler.value.getBoundingClientRectAsync = async () => ({ left: 0, top: 0, width: columns * 10, height: 20 })
    state.sample.value.getBoundingClientRectAsync = async () => ({
        left: 0, top: 0, width: columns * 10, height: heightOf(state.candidate.value, columns)
    })
    state.checkSize()
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.equal(find('mio-collapse').style.height, '60px')
    props.expanded = true
    await nextTick()
    advance(40)
    assert.equal(frames.size, 1)
    columns = 12
    state.checkSize()
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(find('mio-collapse').style.height, '100px')
    assert.equal(state.visible.value.body, fullText)
})

test('Text 极窄时展开入口比全文更高，切换时不裁掉操作或留白', async t => {
    const options = { ...defaults, text: fullText.slice(0, 11), lines: 1, expandText: '展开'.repeat(12), hideCollapse: true }
    const { state, props, style, frames } = await expandableView(t, { options, expanded: false })
    assert.equal(style.height, '60px')
    assert.ok(state.visible.value.action.endsWith(options.expandText))
    props.expanded = true
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(style.height, '40px')
    assert.equal(state.visible.value.body, options.text)
    props.expanded = false
    await nextTick()
    assert.equal(frames.size, 0)
    assert.equal(style.height, '60px')
    assert.ok(state.visible.value.action.endsWith(options.expandText))
})

test('Text 收起只淡出末尾，落位前省略号和展开入口已经渐显，保留共同字素且不重新量测', async t => {
    const icon = '👩🏽‍💻'
    const { state, props, style, frames, advance, reads, events } = await expandableView(t, {
        expanded: true, mark: true, selectable: true,
        options: { ...defaults, text: icon.repeat(50), expandText: '查看全文' }
    })
    const count = reads()
    props.expanded = false
    await nextTick()
    advance(145)
    await nextTick()
    assert.equal(state.prefix.value, icon.repeat(24))
    assert.equal(state.suffix.value, icon.repeat(26))
    assert.ok(state.opacity.value > 0 && state.opacity.value < 1)
    assert.equal(frames.size, 1)
    advance(100)
    await nextTick()
    assert.equal(state.prefix.value, icon.repeat(24))
    assert.equal(state.suffix.value, '…')
    assert.equal(state.visible.value.action, '\u00a0查看全文')
    assert.ok(state.opacity.value > 0 && state.opacity.value < 1)
    assert.ok(parseFloat(style.height) > 60)
    assert.equal(frames.size, 1)
    advance(150)
    await flush()
    assert.equal(state.opacity.value, 1)
    assert.equal(style.height, '60px')
    assert.equal(state.visible.value.action, '\u00a0查看全文')
    assert.equal(reads(), count)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [])
})

test('Text 中间省略收起时，原文已有的省略号和组合字素保留在共同前文中', async t => {
    const head = '甲…周六👩🏽‍💻' + '乙'.repeat(8)
    const text = head + '原'.repeat(24) + '尾'.repeat(13)
    const { state, props, advance } = await expandableView(t, {
        expanded: true, options: { ...defaults, text, position: 'middle' }
    })
    props.expanded = false
    await nextTick()
    advance(145)
    await nextTick()
    assert.equal(state.prefix.value, head)
    assert.equal(state.prefix.value + state.suffix.value, text)
    advance(100)
    await nextTick()
    assert.equal(state.prefix.value, head)
    assert.equal(state.suffix.value, '…' + '尾'.repeat(13))
})

test('Text 省略号渐显时可立即折返，收起途中换文不留下半透明样式', async t => {
    const { state, props, style, frames, advance, events } = await expandableView(t)
    state.toggle()
    await nextTick()
    advance(80)
    state.toggle()
    await nextTick()
    advance(255)
    await nextTick()
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.ok(state.opacity.value < 1)
    const current = style.height
    state.toggle()
    await nextTick()
    assert.equal(style.height, current)
    assert.equal(state.visible.value.body, fullText)
    assert.equal(state.opacity.value, 1)
    advance(500)
    await flush()
    state.toggle()
    await nextTick()
    advance(140)
    await nextTick()
    assert.ok(state.opacity.value < 1)
    props.options = { ...defaults, text: '新内容' }
    await flush()
    assert.equal(state.visible.value.body, '新内容')
    assert.equal(state.opacity.value, 1)
    assert.equal(frames.size, 0)
    assert.deepEqual(events, [['toggle', true], ['toggle', false], ['toggle', true], ['toggle', false]])
})

test('Text 长文接近末行才换字，渐隐中改为仅必要动效立即还原按钮', async t => {
    const { state, props, style, frames, preference, advance } = await expandableView(t, {
        expanded: true, options: { ...defaults, text: fullText.repeat(90) }
    })
    props.expanded = false
    await nextTick()
    advance(210)
    await nextTick()
    assert.ok(parseFloat(style.height) > 500)
    assert.equal(state.visible.value.action, '\u00a0收起')
    assert.equal(state.opacity.value, 1)
    advance(128)
    await nextTick()
    assert.ok(state.opacity.value > 0 && state.opacity.value < 1)
    preference.value = 'essential'
    await flush()
    assert.equal(style.height, '60px')
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.equal(state.opacity.value, 1)
    assert.equal(state.actionStyle.value, '')
    assert.equal(frames.size, 0)
})

test('Text iOS 切换明暗后首次收起，尾文只在当前主题的渐隐色就绪时拆出', async t => {
    const platform = new Set(['APP', 'APP-IOS', 'TEXT_THEME_CHANGE'])
    const { darkPalette, lightPalette, withOpacity } = await import(mioSource('utils/mio/components/color.ts', platform))
    const theme = (await import(mioSource('utils/mio/theme.ts', platform))).useMioTheme()
    const { state, props, advance, reads, frames } = await expandableView(t, { expanded: false }, platform)
    const count = reads()
    for (const palette of [lightPalette, darkPalette, lightPalette]) {
        theme.isDark = palette === darkPalette
        props.expanded = true
        await nextTick()
        assert.equal(state.actionStyle.value, 'color:var(--mio-primary-text)')
        advance(450)
        await flush()
        props.expanded = false
        await nextTick()
        advance(50)
        await nextTick()
        assert.equal(state.opacity.value, 1)
        assert.equal(state.prefix.value, fullText)
        assert.equal(state.suffix.value, '')
        advance(105)
        await nextTick()
        const fade = state.opacity.value
        assert.ok(fade > 0 && fade < 1)
        assert.ok(state.suffix.value.length > 0)
        assert.equal(state.prefix.value + state.suffix.value, fullText)
        assert.equal(state.tailStyle.value, 'color:' + withOpacity(palette.emphasisColor, fade) + ';')
        assert.equal(state.actionStyle.value, 'color:' + withOpacity(palette.primaryText, fade))
        advance(300)
        await flush()
        assert.equal(state.suffix.value, '')
        assert.equal(state.visible.value.action, '\u00a0展开')
        assert.equal(state.actionStyle.value, 'color:var(--mio-primary-text)')
        assert.equal(frames.size, 0)
        assert.equal(reads(), count)
    }
})

test('Text iOS 代码收起沿用正文与尾文的原生装饰线，行内操作不带线', async t => {
    const platform = new Set(['APP', 'APP-IOS', 'TEXT_CODE_FOLD'])
    const { state, props, find, advance, reads, frames } = await expandableView(t, {
        expanded: true, fontClass: 'mio-t-base mio-text-italic mio-text-code', boxClass: 'mio-text-fit mio-text-fit-start',
        decorationClass: 'mio-text-underline', color: 'success'
    }, platform)
    const count = reads()
    assert.ok(find('mio-text-code').class.includes('mio-text-underline'))
    props.expanded = false
    await nextTick()
    advance(155)
    await nextTick()
    assert.ok(state.opacity.value > 0 && state.opacity.value < 1)
    assert.ok(state.suffix.value.length > 0)
    assert.equal(state.prefix.value + state.suffix.value, fullText)
    assert.match(find('mio-text-tail').class, /mio-text-underline/)
    assert.doesNotMatch(find('mio-text-action').class, /mio-text-underline/)
    advance(320)
    await flush()
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.equal(state.suffix.value, '')
    assert.equal(reads(), count)
    assert.equal(frames.size, 0)
})

test('Text 原生行内末尾和标记使用带透明度的字色，沿用主题和半透明自定义色', async t => {
    const platform = new Set(['APP', 'APP-IOS', 'TEXT_TAIL'])
    const { darkPalette, lightPalette, withOpacity } = await import(mioSource('utils/mio/components/color.ts', platform))
    const theme = (await import(mioSource('utils/mio/theme.ts', platform))).useMioTheme()
    const { state, props, advance } = await expandableView(t, {
        expanded: true, mark: true, color: 'var(--mio-success-text)', colorStyle: 'color:var(--mio-success-text);'
    }, platform)
    props.expanded = false
    await nextTick()
    advance(155)
    await nextTick()
    const fade = state.opacity.value
    assert.ok(fade > 0 && fade < 1)
    for (const palette of [lightPalette, darkPalette]) {
        theme.isDark = palette === darkPalette
        assert.equal(state.tailStyle.value, 'color:' + withOpacity(palette.successText, fade)
            + ';background-color:' + withOpacity(palette.markBg, fade) + ';')
        assert.equal(state.actionStyle.value, 'color:' + withOpacity(palette.primaryText, fade))
    }
    props.mark = false
    props.color = 'rgba(20,30,40,.5)'
    props.colorStyle = 'color:' + props.color + ';'
    await nextTick()
    assert.equal(state.tailStyle.value, 'color:rgba(20, 30, 40, ' + fade / 2 + ');')
    advance(240)
    await flush()
    assert.equal(state.tailStyle.value, props.colorStyle)
    assert.equal(state.actionStyle.value, 'color:var(--mio-primary-text)')
})

test('Text 非受控收展复用量测，收起初段保留全文，换文复位、短文不触发', async t => {
    const { state, props, events, style, find, advance, frames, reads } = await expandableView(t)
    const initialReads = reads()
    assert.equal(state.visible.value.action, '\u00a0展开')
    state.toggle()
    await nextTick()
    assert.equal(state.visible.value.body, fullText)
    assert.equal(style.height, '60px')
    advance(500)
    assert.equal(style.height, '120px')
    state.toggle()
    await nextTick()
    assert.equal(style.height, '120px')
    advance(50)
    assert.equal(state.visible.value.action, '\u00a0收起')
    advance(500)
    await flush()
    assert.equal(style.height, '60px')
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.equal(reads(), initialReads)
    state.toggle()
    await nextTick()
    advance(30)
    props.options = { ...defaults, text: '短文' }
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(find('mio-collapse'), null)
    assert.equal(state.expanded.value, false)
    assert.deepEqual(state.visible.value, { body: '短文', action: '' })
    state.toggle()
    assert.deepEqual(events, [['toggle', true], ['toggle', false], ['toggle', true]])
})

test('Text 受控等待回写，必要动效立即落位，隐藏收起后仍可从外部收起', async t => {
    const { state, props, events, preference, frames } = await expandableView(t, {
        expanded: false, options: { ...defaults, hideCollapse: true }
    })
    state.toggle()
    await nextTick()
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.equal(state.expanded.value, false)
    preference.value = 'essential'
    props.expanded = true
    await flush()
    assert.equal(frames.size, 0)
    assert.deepEqual(state.visible.value, { body: fullText, action: '' })
    state.toggle()
    props.expanded = false
    await nextTick()
    assert.equal(state.visible.value.action, '\u00a0展开')
    assert.deepEqual(events, [['toggle', true]])
})

test('Text 动画中反向从当前高度接续，切换偏好或卸载时释放帧', async t => {
    const { state, props, style, frames, advance, preference, reads, unmount } = await expandableView(t)
    state.toggle()
    await nextTick()
    advance(70)
    const middle = parseFloat(style.height)
    assert.ok(middle > 60 && middle < 120)
    const count = reads()
    props.windowStyle = { backgroundColor: '#fff' }
    await flush()
    assert.equal(reads(), count)
    assert.equal(parseFloat(style.height), middle)
    state.toggle()
    await nextTick()
    assert.equal(parseFloat(style.height), middle)
    advance(40)
    assert.ok(parseFloat(style.height) < middle)
    preference.value = 'essential'
    await nextTick()
    assert.equal(style.height, '60px')
    assert.equal(frames.size, 0)
    assert.equal(state.visible.value.action, '\u00a0展开')
    preference.value = 'full'
    await nextTick()
    state.toggle()
    await nextTick()
    assert.ok(frames.size > 0)
    await unmount()
    assert.equal(frames.size, 0)
})

test('Text 隐藏时限制重试次数，量测不可用时显示原文，恢复宽度后重新省略', async t => {
    const { state } = await expandableView(t)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const ruler = state.ruler.value.getBoundingClientRectAsync
    let attempts = 0
    state.ruler.value.getBoundingClientRectAsync = async () => {
        attempts++
        return { left: 0, top: 0, width: 0, height: 0 }
    }
    state.checkSize()
    await flush()
    for (let i = 0; i < 4; i++) {
        t.mock.timers.tick(100)
        await flush()
    }
    assert.equal(attempts, 3)
    assert.equal(state.pending.value, false)
    assert.deepEqual(state.visible.value, { body: fullText, action: '' })
    assert.doesNotMatch(state.visibleStyle.value, /max-height/)
    state.ruler.value.getBoundingClientRectAsync = ruler
    state.checkSize()
    await flush()
    assert.equal(state.visible.value.action, '\u00a0展开')
})

test('Text 换文时忽略过期测量，卸载后不再写入', async t => {
    const { state, props, unmount } = await expandableView(t)
    const original = state.sample.value.getBoundingClientRectAsync
    let resume
    state.sample.value.getBoundingClientRectAsync = () => new Promise(resolve => { resume = resolve })
    props.fontClass = 'mio-t-base mio-text-strong'
    await flush()
    assert.ok(state.pending.value)
    state.sample.value.getBoundingClientRectAsync = original
    props.options = { ...defaults, text: '新内容' }
    await flush()
    resume({ left: 0, top: 0, width: 100, height: 120 })
    await flush()
    assert.deepEqual(state.visible.value, { body: '新内容', action: '' })
    assert.deepEqual(state.candidate.value, { body: '', action: '' })
    state.sample.value.getBoundingClientRectAsync = () => new Promise(resolve => { resume = resolve })
    props.options = { ...defaults, text: '离开' }
    await flush()
    await unmount()
    resume({ left: 0, top: 0, width: 100, height: 20 })
    await flush()
    assert.equal(state.layout.value, null)
})

test('Text 复制点击时原文，拦截重复提交，延迟回调、写入失败和卸载互不干扰', async t => {
    const calls = []
    const text = '甲\r\n' + fullText
    const { state, props, events, unmount } = await mount(t, 'components/mio-text/parts/copy.uvue', { text }, {
        uni: { setClipboardData(input) {
            if (input.data === '拒绝') throw new Error('无法写入')
            calls.push(input)
        } }
    }, {}, new Set(['WEB']))
    state.copy()
    state.copy()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].data, text)
    props.text = '新内容'
    await nextTick()
    calls[0].success()
    state.copy()
    calls[0].fail()
    calls[1].success()
    state.copy()
    calls[2].fail()
    props.text = '拒绝'
    await nextTick()
    state.copy()
    props.text = '离开'
    await nextTick()
    state.copy()
    unmount()
    calls[3].success()
    assert.deepEqual(events, [['copy', text], ['copy', '新内容'], ['copyError'], ['copyError']])
})
