import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, computed, h, nextTick, proxyRefs, reactive } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { mioSource, mount, preprocess } from './runtime.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { Provider } from './config-fixture.mjs'

const { registerIconFamily } = await import(mioSource('components/mio-icon/index.ts'))
const { AVATAR_GROUP_KEY } = await import(mioSource('shared/mio/avatar-context.ts'))
const {
    formatAvatarText,
    resolveAvatarBorderWidth,
    resolveAvatarIconSize,
    resolveAvatarInnerRadius,
    resolveAvatarRadius,
    resolveAvatarSize,
    resolveAvatarTextMetrics
} = await import(mioSource('components/mio-avatar/core/avatar-layout.ts'))
const { resolveAvatarBorderColor, resolveAvatarSurfaceColors } = await import(mioSource('components/mio-avatar/core/avatar-colors.ts'))
const { fallbackGraphemes } = await import(mioSource('utils/mio/components/graphemes.ts'))

const { descriptor } = parse(preprocess(mioSource('components/mio-avatar/mio-avatar.uvue')))
const render = compile(descriptor.template.content, { comments: false, isCustomElement: () => true })

async function mountAvatar(t, props = {}, slots = {}, injected = null, mocks = {}) {
    const noopFx = { fromTo() {}, dispose() {} }
    const host = await mount(t, 'avatar', props, {
        createMotion: () => noopFx,
        inject: key => (key === AVATAR_GROUP_KEY ? injected : null),
        ...mocks
    }, slots)
    const context = proxyRefs({ ...host.state, $slots: host.state.slots })
    let tree
    return {
        ...host,
        async draw(changes = {}) {
            Object.assign(host.props, changes)
            await nextTick()
            return renderToString(h(() => {
                tree = render(context, [])
                return tree
            }))
        },
        findNode(type) {
            const queue = [tree]
            for (const node of queue) {
                if (node?.type === type) return node
                if (Array.isArray(node?.children)) queue.push(...node.children)
            }
            return null
        }
    }
}

test('Avatar 尺寸、同心圆角、描边钳制与文本/图标自动比例计算', () => {
    assert.equal(resolveAvatarSize(), 64)
    assert.equal(resolveAvatarSize('xs'), 64)
    assert.equal(resolveAvatarSize(24), 24)
    assert.equal(resolveAvatarSize('small'), 48)
    assert.equal(resolveAvatarSize('medium'), 64)
    assert.equal(resolveAvatarSize('default'), 64)
    assert.equal(resolveAvatarSize('large'), 80)
    assert.equal(resolveAvatarSize('xl'), 96)
    assert.equal(resolveAvatarSize(72), 72)
    assert.equal(resolveAvatarSize(NaN), 64)
    assert.equal(resolveAvatarSize(-10), 64)
    assert.equal(resolveAvatarSize(0), 64)

    assert.equal(resolveAvatarBorderWidth(undefined, 40), 0)
    assert.equal(resolveAvatarBorderWidth(-3, 40), 0)
    assert.equal(resolveAvatarBorderWidth(3, 40), 3)
    assert.equal(resolveAvatarBorderWidth(50, 40), 20)

    assert.equal(resolveAvatarRadius(40, 'circle'), 20)
    assert.equal(resolveAvatarRadius(40, 'rounded'), 11)
    assert.equal(resolveAvatarRadius(40, 'square'), 0)
    assert.equal(resolveAvatarRadius(40, 'circle', 6), 6)
    assert.equal(resolveAvatarRadius(40, 'square', 99), 20)
    assert.equal(resolveAvatarRadius(40, 'rounded', 0), 0)
    assert.equal(resolveAvatarInnerRadius(11, 3), 8)
    assert.equal(resolveAvatarInnerRadius(2, 5), 0)

    assert.equal(resolveAvatarIconSize(24), 17)
    assert.equal(resolveAvatarIconSize(32), 23)
    assert.equal(resolveAvatarIconSize(40), 29)
    assert.equal(resolveAvatarIconSize(48), 35)
    assert.equal(resolveAvatarIconSize(64), 46)
    assert.equal(resolveAvatarIconSize(0), 0)

    // maxLength 截断（按完整字素计数），无效值回退默认 2。
    assert.equal(formatAvatarText('  欧阳上官婉儿  '), '欧阳')
    assert.equal(formatAvatarText('林小葵', 3), '林小葵')
    assert.equal(formatAvatarText('欧阳上官婉儿', 4), '欧阳上官')
    assert.equal(formatAvatarText('AB', 2), 'AB')
    assert.equal(formatAvatarText('林小葵', 0), '林小')
    assert.equal(formatAvatarText('   ', 3), '')

    // 字号与行高随尺寸连续成对缩放，单字与双字比例协调，无溢出。
    const sizes = [24, 32, 40, 48, 64, 80, 96]
    let prevSingle = 0
    let prevDouble = 0
    for (const s of sizes) {
        const one = resolveAvatarTextMetrics(s, '林')
        const two = resolveAvatarTextMetrics(s, '阿栗')
        assert.ok(one.fontSize > prevSingle, `单字在 ${s}px 应增大`)
        assert.ok(two.fontSize > prevDouble, `双字在 ${s}px 应增大`)
        assert.ok(one.lineHeight >= one.fontSize)
        assert.ok(two.lineHeight >= two.fontSize)
        assert.ok(two.fontSize * 2 <= s - two.padX * 2)
        prevSingle = one.fontSize
        prevDouble = two.fontSize
    }
    const three = resolveAvatarTextMetrics(40, '林小葵')
    assert.ok(three.fontSize < resolveAvatarTextMetrics(40, '阿栗').fontSize)
    assert.ok(three.fontSize * 3 <= 40 - three.padX * 2)
})

test('Avatar 颜色经 color.ts 自动换算亮暗主题，饱和实底优选白色，描边忽略渐变', () => {
    const emptyLight = resolveAvatarSurfaceColors(undefined, undefined, false)
    assert.equal(emptyLight.background, '')
    assert.equal(emptyLight.foreground, '')

    const primaryLight = resolveAvatarSurfaceColors('primary', undefined, false)
    const primaryDark = resolveAvatarSurfaceColors('primary', undefined, true)
    assert.equal(primaryLight.background, '#3472d8')
    assert.equal(primaryLight.foreground, '#ffffff')
    assert.equal(primaryDark.background, '#3774d7')
    assert.equal(primaryDark.foreground, '#ffffff')

    // 饱和预设背景均优选白色文字/图标（与 color.ts solidText 规则一致）。
    for (const name of ['blue', 'orange', 'volcano', 'cyan', 'green', 'purple', 'success', 'warning', 'danger']) {
        assert.equal(resolveAvatarSurfaceColors(name, undefined, false).foreground, '#ffffff', `${name} light`)
        assert.equal(resolveAvatarSurfaceColors(name, undefined, true).foreground, '#ffffff', `${name} dark`)
    }
    // 极浅底色回落黑色保证可读性。
    assert.equal(resolveAvatarSurfaceColors('yellow', undefined, false).foreground, '#000000')
    assert.equal(resolveAvatarSurfaceColors('#e9edff', undefined, false).foreground, '#000000')

    // 显式纯白前景色在暗色主色底上仍保持白色可读。
    const whiteFgDark = resolveAvatarSurfaceColors('primary', '#ffffff', true)
    assert.equal(whiteFgDark.foreground, '#ffffff')

    // 仅传前景色时，按当前主题中性底自动校正对比度。
    const fgOnlyLight = resolveAvatarSurfaceColors(undefined, 'blue', false)
    const fgOnlyDark = resolveAvatarSurfaceColors(undefined, 'blue', true)
    assert.equal(fgOnlyLight.background, '')
    assert.notEqual(fgOnlyLight.foreground, fgOnlyDark.foreground)

    // 渐变背景支持，渐变描边被忽略，CSS 变量描边原样透传。
    const grad = resolveAvatarSurfaceColors('linear-gradient(to right,#123,#abc)', undefined, false)
    assert.match(grad.backgroundImage, /linear-gradient/)
    assert.equal(resolveAvatarBorderColor('linear-gradient(to right,#123,#abc)', false), '')
    assert.equal(resolveAvatarBorderColor('var(--mio-emphasis-bg)', true), 'var(--mio-emphasis-bg)')
    assert.notEqual(resolveAvatarBorderColor('primary', false), resolveAvatarBorderColor('primary', true))
})

test('Avatar 渐变撤销时移除绘制层，保留已加载的图片、内容和装饰', async t => {
    const gradient = 'linear-gradient(to right,#ff1818,#0011dd)'
    const direct = await mountAvatar(t, { background: gradient })
    assert.match(await direct.draw(), /class="mio-avatar-gradient"[^>]*background-image:linear-gradient\(/)
    assert.equal(direct.state.frameStyle.value.backgroundImage, undefined)

    const config = reactive({ avatar: {} })
    const loaded = t.mock.fn()
    const { find, frames } = await mountMotionView(t, async (_, createMotion) => {
        const Avatar = await view('mio-avatar/mio-avatar', { createMotion })
        return { render: () => h(Provider, { config }, () => h(Avatar,
            { src: '/person.png', text: '林', onLoad: loaded }, { decoration: () => h('ring') })) }
    })
    const image = find('image'), content = find('mio-avatar-content'), ring = find('ring')
    assert.ok(image && content && ring)
    image.onLoad({})
    await nextTick()
    for (const background of ['purple', undefined]) {
        config.avatar.background = gradient
        await nextTick()
        const layer = find('mio-avatar-gradient')
        assert.ok(layer)
        assert.equal(layer.parent, find('mio-avatar-clip'))
        config.avatar.background = background
        await nextTick()
        assert.equal(find('mio-avatar-gradient'), null)
        assert.equal(find('mio-avatar-content'), content)
        assert.equal(find('ring'), ring)
        assert.equal(find('image'), image)
        assert.equal(find('mio-avatar-pending'), null)
    }
    assert.equal(loaded.mock.callCount(), 1)
    assert.equal(frames.size, 0)
})

test('Avatar 同地址重试、重复事件与卸载后的回调隔离', async t => {
    const avatar = await mountAvatar(t, { src: '/a.png' })
    await avatar.draw()
    const old = avatar.findNode('image').props
    await avatar.draw({ src: '/b.png' })
    await avatar.draw({ src: '/a.png' })
    old.onLoad({})
    old.onError({})
    const current = avatar.findNode('image').props
    current.onError({})
    current.onLoad({})
    current.onError({})
    assert.doesNotMatch(await avatar.draw(), /<image/)
    assert.deepEqual(avatar.events.map(event => event[0]), ['error'])
    await avatar.draw({ src: '/c.png' })
    const pending = avatar.findNode('image').props
    avatar.unmount()
    pending.onLoad({})
    assert.equal(avatar.events.length, 1)
})

test('Avatar 内容优先级、回退、恢复、旧回调过滤及装饰插槽参数', async t => {
    const slotHtml = await (await mountAvatar(t, { src: '/a.png', text: '阿栗', icon: 'star' }, {
        default: () => h('span', '自定义'),
        decoration: ({ size, radius }) => h('span', { class: 'decor' }, `${size}:${radius}`)
    })).draw()
    assert.match(slotHtml, /自定义/)
    assert.doesNotMatch(slotHtml, /<image|阿栗|name="star"/)
    assert.match(slotHtml, /class="decor">64:32/)

    const avatar = await mountAvatar(t, { src: '/a.png', text: '阿栗', icon: 'star' })
    assert.match(await avatar.draw(), /<image[^>]+src="\/a.png"/)
    const staleError = avatar.findNode('image').props.onError
    const staleLoad = avatar.findNode('image').props.onLoad

    // 切到 B 后触发 A 的迟到回调：状态不变且不派发过期事件。
    assert.match(await avatar.draw({ src: '/b.png' }), /<image[^>]+src="\/b.png"/)
    staleError({ type: 'error' })
    staleLoad({ type: 'load' })
    assert.match(await avatar.draw(), /<image[^>]+src="\/b.png"/)
    assert.deepEqual(avatar.events, [])

    // 当前图片 B 失败 → 回退到 text（默认 maxLength=2 裁剪为「欧阳」）→ 清空 text 回退到 icon → 未知 icon 回退到 person。
    avatar.findNode('image').props.onError({ type: 'error' })
    assert.match(await avatar.draw({ text: '欧阳上官婉儿' }), />欧阳</)
    assert.match(await avatar.draw({ maxLength: 3 }), />欧阳上</)
    assert.deepEqual(avatar.events, [['error', { type: 'error' }]])
    assert.match(await avatar.draw({ text: '   ' }), /<mio-icon name="star"/)
    assert.match(await avatar.draw({ icon: 'missing-family:ghost' }), /<mio-icon name="person"/)

    // 切回有效 src 恢复加载，并触发 load。
    assert.match(await avatar.draw({ src: '/c.png' }), /<image[^>]+src="\/c.png"/)
    avatar.findNode('image').props.onLoad({ type: 'load' })
    assert.equal(avatar.events.length, 2)
    assert.deepEqual(avatar.events[1], ['load', { type: 'load' }])

    // 自定义图标库注册后可正常解析。
    registerIconFamily('avatar-test', { fontFamily: 'AvatarTest', glyphs: { badge: '★' } })
    assert.match(await avatar.draw({ src: '', icon: 'avatar-test:badge' }), /name="avatar-test:badge"/)
})

test('Avatar 组上下文提供默认值，单项显式属性（含 default/0）优先', async t => {
    const group = {
        size: computed(() => 'xl'),
        shape: computed(() => 'rounded'),
        radius: computed(() => 10),
        borderColor: computed(() => '#1677ff'),
        borderWidth: computed(() => 3)
    }
    const inherited = await mountAvatar(t, { text: '组' }, {
        decoration: ({ size, radius }) => h('span', `${size}:${radius}`)
    }, group)
    assert.match(await inherited.draw(), /width:96px;height:96px/)
    assert.match(await inherited.draw(), /border-width:3px/)
    assert.match(await inherited.draw(), />96:10</)

    const circle = await mountAvatar(t, { shape: 'circle' }, {}, group)
    assert.equal(circle.state.outerRadius.value, 48)

    const overridden = await mountAvatar(t, { size: 'default', shape: 'circle', radius: 0, borderWidth: 0 }, {
        decoration: ({ size, radius }) => h('span', `${size}:${radius}`)
    }, group)
    assert.match(await overridden.draw(), /width:64px;height:64px/)
    assert.match(await overridden.draw(), /border-width:0px/)
    assert.match(await overridden.draw(), />64:0</)
})

test('Avatar 仅在稳定内容类型切换时播放轻微动效，首次挂载与同类型换图不触发', async t => {
    const calls = []
    const fx = {
        fromTo(node, from, to) { calls.push({ node, from, to }) },
        dispose() { calls.push('dispose') }
    }
    const avatar = await mountAvatar(t, { src: '/a.png', text: '阿栗' }, {}, null, {
        createMotion: () => fx,
        prefersReducedMotion: () => false
    })
    avatar.state.contentEl.value = { id: 'content' }
    await avatar.draw()
    assert.equal(calls.length, 0)

    avatar.findNode('image').props.onLoad({})
    await avatar.draw()
    assert.equal(calls.length, 0)

    // 同类型换图不触发动画。
    await avatar.draw({ src: '/b.png' })
    assert.equal(calls.length, 0)

    avatar.findNode('image').props.onLoad({})
    await avatar.draw()
    assert.equal(calls.length, 0)
    await avatar.draw({ src: '/broken.png' })
    // 图片失败切换到文本：内容类型 image → text，触发一次轻微动效。
    avatar.findNode('image').props.onError({ type: 'error' })
    await avatar.draw()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].to.opacity, 1)
    assert.equal(calls[0].to.scale, 1)

    // 同类型改文本不触发动画。
    await avatar.draw({ text: '小麦' })
    assert.equal(calls.length, 1)

    // 卸载释放 Motion。
    avatar.unmount()
    assert.equal(calls.at(-1), 'dispose')
})

test('Avatar 遵从减少动态效果设置，切换内容类型时不播放动画', async t => {
    const calls = []
    const avatar = await mountAvatar(t, { src: '/a.png', text: '阿栗' }, {}, null, {
        createMotion: () => ({
            fromTo(...args) { calls.push(args) },
            dispose() {}
        }),
        prefersReducedMotion: () => true
    })
    avatar.state.contentEl.value = { id: 'content' }
    await avatar.draw()
    avatar.findNode('image').props.onLoad({})
    await avatar.draw({ src: '/broken.png' })
    avatar.findNode('image').props.onError({ type: 'error' })
    await avatar.draw()
    assert.equal(calls.length, 0)
})

test('Avatar 点击外层触发 click，根样式合并不丢失尺寸约束，默认描边跟随主题表面色', async t => {
    const avatar = await mountAvatar(t, { rootClass: 'extra-cls', rootStyle: { opacity: 0.72 }, borderWidth: 2 })
    const html = await avatar.draw()
    assert.match(html, /class="mio-avatar extra-cls"/)
    assert.match(html, /width:64px;height:64px;opacity:0\.72/)
    assert.match(html, /border-color:var\(--mio-emphasis-bg\)/)
    avatar.state.onClick({ type: 'click' })
    assert.deepEqual(avatar.events, [['click', { type: 'click' }]])
})

test('Avatar 未传文字的坏图回退到默认人物图标', async t => {
    const avatar = await mountAvatar(t, { src: '/bad.png' })
    assert.doesNotMatch(await avatar.draw(), /<mio-icon/)
    avatar.findNode('image').props.onError({})
    const html = await avatar.draw()
    assert.match(html, /<mio-icon name="person" size="46"/)
    assert.doesNotMatch(html, /<image|mio-avatar-text-box/)
})

test('Avatar 待加载隐藏破图，失败保留文本，成功清除占位且不接受迟到的错误', async t => {
    const avatar = await mountAvatar(t, { src: '/bad.png', text: '小麦' })
    const pending = await avatar.draw()
    assert.match(pending, /mio-avatar-pending/)
    assert.match(pending, />小麦</)
    avatar.findNode('image').props.onError({})
    assert.doesNotMatch(await avatar.draw(), /<image/)
    await avatar.draw({ src: '/valid.png' })
    const image = avatar.findNode('image')
    image.props.onLoad({})
    image.props.onError({})
    const loaded = await avatar.draw()
    assert.match(loaded, /<image/)
    assert.doesNotMatch(loaded, /小麦|mio-avatar-pending/)
    assert.deepEqual(avatar.events.map(event => event[0]), ['error', 'load'])
})

test('Avatar 圆角轨道同步内外轮廓与装饰，反向从中间帧接管，减少动效和卸载取消轨道', async t => {
    const { clock } = await import(mioSource('shared/mio/motion/core/clock.ts'))
    const callbacks = new Set()
    let now = 0, reduced = false
    t.mock.method(clock, 'now', () => now)
    t.mock.method(clock, 'subscribe', tick => {
        callbacks.add(tick)
        return () => callbacks.delete(tick)
    })
    const advance = ms => {
        now += ms
        for (const tick of [...callbacks]) tick(now)
    }
    const avatar = await mountAvatar(t, { shape: 'circle', size: 40, borderWidth: 2 }, {
        decoration: ({ radius }) => h('span', String(radius))
    }, null, { prefersReducedMotion: () => reduced })
    await avatar.draw()
    await avatar.draw({ shape: 'square' })
    advance(100)
    const mid = avatar.state.visibleRadius.value
    assert.ok(mid > 2 && mid < 20)
    assert.equal(avatar.state.animatedInnerRadius.value, mid - 2)
    assert.ok((await avatar.draw()).includes('<span>' + mid + '</span>'))
    await avatar.draw({ shape: 'circle' })
    assert.equal(avatar.state.visibleRadius.value, mid)
    advance(90)
    assert.ok(avatar.state.visibleRadius.value > mid)
    reduced = true
    await avatar.draw({ shape: 'rounded' })
    advance(400)
    assert.equal(avatar.state.visibleRadius.value, 11)
    assert.equal(callbacks.size, 0)
    reduced = false
    await avatar.draw({ shape: 'square' })
    assert.equal(callbacks.size, 1)
    avatar.unmount()
    assert.equal(callbacks.size, 0)
})

test('Avatar 按完整字素截取并计算组合表情宽度', () => {
    for (const glyph of ['👩‍💻', '👨‍👩‍👧‍👦', '🏳️‍🌈', '👍🏽', '🇯🇵', '1️⃣', 'e\u0301']) {
        assert.deepEqual(fallbackGraphemes(glyph + '林雪', 2), [glyph, '林'])
        assert.equal(formatAvatarText(glyph + '林雪'), glyph + '林')
        assert.equal(formatAvatarText(glyph + '林', 1), glyph)
    }
    assert.deepEqual(resolveAvatarTextMetrics(64, '👩‍💻林'), resolveAvatarTextMetrics(64, '雪林'))
    for (const letter of ['W', 'm']) {
        assert.deepEqual(resolveAvatarTextMetrics(64, (letter + '\u0301').repeat(3)), resolveAvatarTextMetrics(64, letter.repeat(3)))
    }
    assert.deepEqual(resolveAvatarTextMetrics(64, 'W%W'), resolveAvatarTextMetrics(64, 'W@W'))
})

test('Avatar 文字可用完整内容宽度，保留字号、行高和描边内缩', async t => {
    const avatar = await mountAvatar(t, { text: 'WW' })
    await avatar.draw()
    const style = () => avatar.findNode('text').props.style
    assert.deepEqual(style(), { width: '64px', fontSize: '30px', lineHeight: '36px' })
    await avatar.draw({ text: 'WWW', maxLength: 3 })
    assert.equal(style().fontSize, '24px')
    assert.equal(style().lineHeight, '29px')
    const scale = Number(style().transform?.match(/^scaleX\((.+)\)$/)?.[1])
    assert.ok(parseFloat(style().width) >= 68 && scale > 0 && parseFloat(style().width) * scale <= 64)
    await avatar.draw({ borderWidth: 2, text: '👩‍💻林' })
    assert.deepEqual(style(), { width: '60px', fontSize: '24px', lineHeight: '29px' })
})

test('Avatar 纯尺寸更新保持圆形并且静态头像不初始化 Motion', async t => {
    let created = 0
    const avatar = await mountAvatar(t, { size: 48, borderWidth: 3 }, {}, null, {
        createMotion() { created++; return { dispose() {} } },
        createNumberTrack() { created++; return { cancel() {}, tween() {} } }
    })
    await avatar.draw()
    await avatar.draw({ size: 96 })
    assert.equal(avatar.state.visibleRadius.value, 48)
    assert.equal(avatar.state.animatedInnerRadius.value, 45)
    assert.equal(created, 0)
})

test('Avatar 默认插槽可动态插入和撤销，已卸载图片的迟到事件失效', async t => {
    const slots = {}
    const avatar = await mountAvatar(t, { src: '/same.png' }, slots)
    await avatar.draw()
    const stale = avatar.findNode('image').props.onLoad
    slots.default = () => h('span', 'VIP')
    assert.match(await avatar.draw({ text: '林' }), /VIP/)
    stale({})
    assert.deepEqual(avatar.events, [])
    delete slots.default
    assert.match(await avatar.draw({ text: '雪' }), /mio-avatar-pending/)
    avatar.findNode('image').props.onLoad({})
    assert.equal(avatar.events.length, 1)
})

test('Avatar 恢复原插槽并撤销待加载图片时跳过临时文本，不重复淡入', async t => {
    let plays = 0
    const content = () => h('span', '自定义')
    const slots = { default: content }
    const avatar = await mountAvatar(t, { text: '备用' }, slots, null, {
        createMotion: () => ({ fromTo() { plays++ }, dispose() {} })
    })
    avatar.state.contentEl.value = {}
    delete slots.default
    assert.match(await avatar.draw({ src: '/pending.png' }), /mio-avatar-pending/)
    slots.default = content
    assert.match(await avatar.draw({ src: '' }), /自定义/)
    assert.equal(plays, 0)
    delete slots.default
    assert.match(await avatar.draw({ text: '文字' }), />文字</)
    assert.equal(plays, 1)
})

test('Avatar 图片和插槽优先时不处理备用文本，回退时读取最新值', async t => {
    const format = t.mock.fn(formatAvatarText)
    const slots = {}
    const avatar = await mountAvatar(t, { src: '/a.png', text: '林' }, slots, null, { formatAvatarText: format })
    await avatar.draw()
    avatar.findNode('image').props.onLoad({})
    await avatar.draw()
    format.mock.resetCalls()
    await avatar.draw({ text: '顾' })
    slots.default = () => h('span', '自定义')
    await avatar.draw({ text: '周' })
    await avatar.draw({ text: '欧阳雪' })
    assert.equal(format.mock.callCount(), 0)
    delete slots.default
    assert.match(await avatar.draw({ src: '' }), />欧阳</)
    assert.equal(format.mock.callCount(), 1)
})

test('Avatar 文本切换到坏图再回退同一文本不播放动效，正常图片就绪后仅播放一次', async t => {
    let plays = 0
    const avatar = await mountAvatar(t, { text: '林' }, {}, null, {
        createMotion: () => ({ fromTo() { plays++ }, dispose() {} })
    })
    avatar.state.contentEl.value = {}
    await avatar.draw({ src: '/broken.png' })
    avatar.findNode('image').props.onError({})
    await avatar.draw()
    assert.equal(plays, 0)
    await avatar.draw({ src: '/good.png' })
    assert.equal(plays, 0)
    avatar.findNode('image').props.onLoad({})
    await avatar.draw()
    assert.equal(plays, 1)
})

test('Avatar 内容快速从图标切到文本再到图片时复用正在播放的淡入，开启减少动效后立即完成', async t => {
    let started = 0, reduced = false
    const job = { state: 'running', finish() { this.state = 'finished' } }
    const avatar = await mountAvatar(t, {}, {}, null, {
        createMotion: () => ({ fromTo() { started++; job.state = 'running'; return job }, dispose() {} }),
        prefersReducedMotion: () => reduced
    })
    avatar.state.contentEl.value = {}
    await avatar.draw({ text: '林' })
    await avatar.draw({ src: '/person.png' })
    avatar.findNode('image').props.onLoad({})
    await avatar.draw()
    assert.equal(started, 1)
    job.finish()
    await avatar.draw({ src: '' })
    assert.equal(started, 2)
    reduced = true
    await avatar.draw({ text: '' })
    assert.equal(job.state, 'finished')
    assert.equal(started, 2)
})
