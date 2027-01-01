import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { nextTick, reactive, ref } from 'vue'
import { mioSource, mount, preprocess } from './runtime.mjs'

const { tagAppearance } = await import(mioSource('components/mio-tag/core/appearance.ts'))

const tagLifecycle = { onPageShow() {}, onPageHide() {} }
const { lightPalette, darkPalette, resolveColors } = await import(mioSource('utils/mio/components/color.ts'))
const { useButtonStyle } = await import(mioSource('components/mio-button/core/button-style.ts'))
const { stepColors } = await import(mioSource('components/mio-steps/core/model.ts'))
const { swipePalette } = await import(mioSource('components/mio-swipe-action/core/swipe-appearance.ts'))
const tokens = await import(mioSource('utils/mio/tokens.ts'))

function readStyles(path) {
    return readFileSync(mioSource(path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
}

test('公共尺度在样式、原生属性和布局计算中保持一致', () => {
    const row = readStyles('styles/mio/metrics.scss').match(/\$mio-row-height:\s*([\d.]+px);/)?.[1]
    assert.equal(row, tokens.MIO_ROW_HEIGHT + 'px')
    const css = readStyles('styles/mio/tokens.scss').replace('#{$mio-row-height}', row)
    const values = new Map(Array.from(css.matchAll(/--mio-([\w-]+):\s*([^;]+);/g), m => [m[1], m[2].trim()]))
    assert.equal(values.get('row-height'), row)
    assert.equal(values.get('on-color'), tokens.MIO_ON_COLOR)
    const icons = { 'icon-sm': 'small', 'icon-base': 'default', 'icon-lg': 'large' }
    for (const [name, value] of values) {
        if (!value.endsWith('px')) continue
        const key = 'MIO_' + name.toUpperCase().replaceAll('-', '_')
        const size = icons[name] ? tokens.MIO_ICON_SIZE[icons[name]] : tokens[key]
        assert.equal(value, size + 'px', '--mio-' + name)
    }
})

test('主题默认保留 page，只有 Vapor 宿主可以启用根作用域，明暗色和公共尺度同域', () => {
    const file = mioSource('styles/mio/tokens.scss')
    for (const vapor of [false, true]) {
        const source = preprocess(file, new Set(vapor ? ['WEB', 'VUE3-VAPOR'] : ['WEB']))
        assert.match(source, /\$mio-global-tokens: false !default;/)
        assert.match(source, /\$mio-token-scope: page;/)
        assert.equal(source.includes("':root'"), vapor)
        if (vapor) assert.match(source, /@if \$mio-global-tokens\s*{\s*\$mio-token-scope: ':root';/)
        assert.match(source, /#\{\$mio-token-scope\} \{\s*--mio-on-color:/)
    }
    const colors = readStyles('styles/mio/theme-colors.generated.scss')
    assert.equal(colors.split('#{$mio-token-scope} {').length, 3)
})

test('内置控件配色须显式启用，两套主题都输出色板原值，避免嵌套 var()', () => {
    assert.match(readStyles('styles/mio/tokens.scss'), /\$mio-uni-colors: false !default;/)
    const colors = readStyles('styles/mio/theme-colors.generated.scss')
    const blocks = [...colors.matchAll(/@if \$mio-uni-colors\s*\{([^}]+)\}/g)]
    assert.equal(blocks.length, 2)
    assert.doesNotMatch(colors.replace(/@if \$mio-uni-colors\s*\{[^}]+\}/g, ''), /--uni-/)
    for (const [i, palette] of [lightPalette, darkPalette].entries()) {
        const values = Object.fromEntries([...blocks[i][1].matchAll(/--uni-([\w-]+): ([^;]+);/g)].map(m => m.slice(1)))
        assert.deepEqual(values, {
            'primary-color': palette.primary, text: palette.emphasisColor,
            'secondary-text': palette.secondaryColor, 'tertiary-text': palette.tertiaryColor
        })
    }
})

test('淡入淡出、弹窗和底部滑入的动画时长与脚本计时一致', async () => {
    const { transitionEnterMs, transitionLeaveMs } = await import(mioSource('components/mio-transition/presets.ts'))
    for (const name of ['fade', 'modal', 'slide-bottom']) {
        const path = name === 'fade' ? 'styles/mio/motion.scss' : 'components/mio-transition/effects/' + name + '.scss'
        const prefix = name === 'fade' ? 'mio-fade' : name
        const durations = new Map(Array.from(readStyles(path).matchAll(/\$([\w-]+)-duration:\s*(\d+)ms;/g), m => [m[1], Number(m[2])]))
        assert.equal(durations.get(prefix + '-enter'), transitionEnterMs[name], name + ' enter')
        assert.equal(durations.get(prefix + '-leave'), transitionLeaveMs[name], name + ' leave')
    }
})

// 独立按 sRGB 相对亮度核对实际输出，不复用被测的校色函数。
function luminance(hex) {
    assert.match(hex, /^#[0-9a-f]{6}$/i)
    const [r, g, b] = hex.slice(1).match(/../g).map(part => {
        const v = parseInt(part, 16) / 255
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function readable(foreground, background) {
    const a = luminance(foreground)
    const b = luminance(background)
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    assert.ok(ratio >= 4.5, foreground + ' on ' + background + ' = ' + ratio)
}

// 彩色实底优先白字，按实际背景单独核对分界，淡底和普通文字仍需 4.5∶1。
function solidText(background) {
    return 1.05 / (luminance(background) + 0.05) >= 2.1 ? '#ffffff' : '#000000'
}

test('实底按亮度分界，同色渐变、双色渐变及反向渐变取字一致', () => {
    for (let channel = 0; channel <= 255; channel++) {
        const color = '#' + channel.toString(16).padStart(2, '0').repeat(3)
        const expected = solidText(color)
        assert.equal(resolveColors(color).solidText, expected, color)
        assert.equal(resolveColors(`linear-gradient(to right, ${color}, ${color})`).text, expected, color)
    }
    for (const [a, b, expected] of [
        ['#639af7', '#a37ff7', '#ffffff'], // Button 示例的边界 C
        ['#67c23a', '#e6a23c', '#ffffff'],
        ['#639af7', '#b2b2b2', '#ffffff'],
        ['#639af7', '#b3b3b3', '#000000'],
        ['#bfdbfe', '#ddd6fe', '#000000'],
        ['#000000', '#dddddd', '#ffffff'], // 两种字都不达标，保留较高的最低对比度
        ['#333333', '#ffffff', '#000000']
    ]) {
        for (const [from, to] of [[a, b], [b, a]]) {
            const color = `linear-gradient(to right, ${from}, ${to})`
            const button = useButtonStyle({ color, variant: 'solid' }, { isDark: false }, ref(false))
            const tag = tagAppearance(color, 'solid', false, true, false).frame(1, 0)
            assert.equal(button.foreground.value, expected, color)
            assert.equal(tag.text, button.labelStyle.value, color)
        }
    }
})

for (const isDark of [false, true]) {
    const theme = isDark ? darkPalette : lightPalette
    const mode = isDark ? '暗色' : '亮色'
    test(mode + '的输入提示和禁用色分开，文字和实底各自满足可读性', () => {
        assert.notEqual(theme.placeholderColor, theme.disabledColor)
        readable(theme.placeholderColor, theme.emphasisBg)
        for (const surface of [theme.pageBg, theme.emphasisBg]) {
            for (const text of [theme.primaryText, theme.successText, theme.warningText, theme.dangerText, theme.tertiaryColor]) {
                readable(text, surface)
            }
        }
        assert.equal(theme.primary, resolveColors('primary', isDark).base)
        readable('#ffffff', theme.primarySolid)
        readable('#ffffff', theme.dangerSolid)
    })

    test(mode + '文字标记和代码透出底色，默认文字在页面与卡片上可读', () => {
        for (const tint of [theme.markBg, theme.codeBg]) {
            const [r, g, b, alpha] = tint.match(/[\d.]+/g).map(Number)
            assert.ok(alpha > 0 && alpha < 1)
            for (const surface of [theme.pageBg, theme.emphasisBg]) {
                const bg = surface.slice(1).match(/../g).map(channel => parseInt(channel, 16))
                const blended = [r, g, b].map((value, i) => Math.round(value * alpha + bg[i] * (1 - alpha)))
                const hex = '#' + blended.map(n => n.toString(16).padStart(2, '0')).join('')
                readable(theme.emphasisColor, hex)
                readable(theme.secondaryColor, hex)
            }
        }
    })

    test(mode + '按钮、侧滑操作和标签使用相同的实底、淡底色对，按下时仍能读清', async t => {
        const props = reactive({ color: 'primary', variant: 'solid' })
        const button = useButtonStyle(props, { isDark }, ref(false))
        const tag = await mount(t, 'tag', { ...props, text: '待处理' }, { ...tagLifecycle, useMioTheme: () => ({ isDark }) })
        for (const color of ['primary', 'processing', 'success', 'warning', 'danger', 'error', 'purple', 'orange', 'cyan',
            '#67c23a', '#e6a23c', '#3b82f6', '#b2b2b2', '#b3b3b3', '#ffff00', '#000000']) {
            const swipe = swipePalette({ color }, isDark)
            for (const variant of ['solid', 'filled']) {
                Object.assign(props, { color, variant })
                Object.assign(tag.props, props)
                await nextTick()
                assert.equal(tag.state.surfaceStyle.value, button.fillStyle.value)
                assert.equal(tag.state.textStyle.value, button.labelStyle.value)
                assert.ok(tag.state.iconStyle.value.endsWith(button.labelStyle.value))
                const down = tagAppearance(color, variant, false, true, isDark).frame(1, 1)
                readable(down.text.split(':')[1], down.surface.split(':')[1])
                const fill = button.fillStyle.value.split(':')[1]
                const solid = variant === 'solid'
                assert.equal(solid ? swipe.base : swipe.tint, fill, color)
                assert.equal(solid ? swipe.text : swipe.tintText, button.foreground.value, color)
                assert.equal('background-color:' + (solid ? swipe.press : swipe.tintPress), button.feedbackStyle.value, color)
                if (variant === 'solid') {
                    assert.equal(button.foreground.value, solidText(fill), color)
                    if (color === 'success' || color === 'warning') assert.equal(fill, theme[color])
                } else readable(button.foreground.value, fill)
                readable(button.foreground.value, button.feedbackStyle.value.split(':')[1])
                if (variant === 'solid' && color.startsWith('#')) assert.equal(fill, resolveColors(color, isDark).base)
                if (variant === 'solid' && color === 'primary') assert.equal(fill, theme.primarySolid)
            }
        }
    })

    test(mode + '步骤条沿用按钮的实底、黑白前景和文字色，光环使用同色板的选中描边', () => {
        const props = reactive({ color: 'primary', variant: 'solid' })
        const button = useButtonStyle(props, { isDark }, ref(false))
        for (const color of ['primary', 'processing', 'warning', 'success', 'danger', 'purple',
            '#008276', '#b2b2b2', '#b3b3b3', '#ffd43b', '#ffffff', '#000000']) {
            const steps = stepColors(color, isDark)
            Object.assign(props, { color, variant: 'solid' })
            assert.equal('background-color:' + steps.accent, button.fillStyle.value, color)
            assert.equal(steps.foreground, button.foreground.value, color)
            assert.equal(steps.ring, resolveColors(color, isDark).tintBorder, color)
            props.variant = 'text'
            assert.equal(steps.title, button.foreground.value, color)
            readable(steps.title, theme.emphasisBg)
        }
        const standard = stepColors('primary', isDark)
        for (const input of [undefined, '', 'invalid', 'linear-gradient(to right,#ffd43b,#008276)']) {
            assert.deepEqual(stepColors(input, isDark), standard)
        }
        Object.assign(props, { color: 'danger', variant: 'solid' })
        assert.equal('background-color:' + standard.danger, button.fillStyle.value)
        assert.equal(standard.errorForeground, button.foreground.value)
        assert.equal(standard.errorRing, resolveColors('danger', isDark).tintBorder)
    })

    test(mode + '侧滑操作沿用按钮的禁用色与渐变按压叠层', () => {
        const disabled = useButtonStyle({ variant: 'filled', disabled: true }, { isDark }, ref(true))
        const swipe = swipePalette({ type: 'danger' }, isDark)
        assert.equal(swipe.disabledText, disabled.foreground.value)
        assert.equal(swipe.disabled, theme.disabledShallowBg)
        assert.equal(disabled.fillStyle.value, 'background-color:var(--mio-disabled-shallow-bg)')
        const color = 'linear-gradient(to right,#625be5,#eb2f96)'
        const gradient = swipePalette({ color }, isDark)
        const button = useButtonStyle({ color, variant: 'solid' }, { isDark }, ref(false))
        assert.equal(gradient.text, button.foreground.value)
        assert.equal('background-color:' + gradient.press, button.feedbackStyle.value)
    })

    test(mode + '实底标签选择动画按当前底色取字，临近终点不闪回旧字色', () => {
        for (const color of ['success', 'warning', '#b2b2b2', '#fff2a0', 'purple']) {
            const appearance = tagAppearance(color, 'solid', false, true, isDark)
            for (const p of [.01, .25, .5, .75, .99, 1]) {
                const frame = appearance.frame(p, 0)
                assert.equal(frame.text, 'color:' + solidText(frame.surface.split(':')[1]), color + ' ' + p)
            }
        }
    })
}

test('可选择标签有按压反馈，滑动取消，静态标签不响应', async t => {
    const { props, state } = await mount(t, 'tag', { text: '关注', checkable: false }, tagLifecycle)
    const touch = x => {
        const point = { identifier: 1, screenX: x, screenY: 0 }
        return { touches: [point], changedTouches: [point] }
    }
    const down = () => [state.bodyDown.value, state.closeDown.value]
    state.startPress(touch(0))
    assert.deepEqual(down(), [false, false])
    props.checkable = true
    await nextTick()
    state.startPress(touch(0))
    assert.deepEqual(down(), [true, false])
    state.movePress(touch(10))
    assert.deepEqual(down(), [false, false])
})

test('自绘开关禁用后，开和关仍有不同的轨道底色', async t => {
    const { state } = await mount(t, 'switch', { disabled: true }, { onPageHide() {}, onPageShow() {} })
    const [off, on] = state.sides.value
    assert.notEqual(off.background, on.background)
})
