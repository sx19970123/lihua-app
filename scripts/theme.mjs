// Node 22.18+. HBuilderX 和小程序在 JS 启动前就需要读取原生主题。
import { readFileSync, writeFileSync } from 'node:fs'
import { lightPalette, darkPalette } from '../utils/mio/components/color.ts'

const check = process.argv.includes('--check')
function output(path, value) {
    const file = new URL('../' + path, import.meta.url)
    if (check) {
        if (readFileSync(file, 'utf8') !== value) throw new Error('主题产物需要更新 ' + path)
    } else {
        writeFileSync(file, value)
    }
}

const header = '// 由 npm run theme 生成，取色规则见 color.ts。\n'
function css(palette, indent) {
    const skip = ['subtleBg', 'insetPress', 'blockPress', 'dividerPress', 'rowRippleColor']
    const tokens = Object.entries(palette).filter(([key]) => !skip.includes(key)).map(([key, value]) => {
        const name = key.replace(/[A-Z]/g, char => '-' + char.toLowerCase())
        return indent + '--mio-' + name + ': ' + value + ';'
    })
    // App 变量值不能再引用 var()。由同一份色板生成可选的内置控件配色。
    const uni = {
        'primary-color': palette.primary, text: palette.emphasisColor,
        'secondary-text': palette.secondaryColor, 'tertiary-text': palette.tertiaryColor
    }
    tokens.push(indent + '@if $mio-uni-colors {')
    for (const [name, value] of Object.entries(uni)) tokens.push(indent + '\t--uni-' + name + ': ' + value + ';')
    tokens.push(indent + '}')
    return tokens.join('\n')
}
const scope = '#{$mio-token-scope} {\n'
output('styles/mio/theme-colors.generated.scss', header + scope + css(lightPalette, '\t') +
    '\n\t--mio-active-opacity: 0.5;\n\t--mio-mask: rgba(0, 0, 0, 0.35);\n}\n' +
    '@media (prefers-color-scheme: dark) {\n\t' + scope + css(darkPalette, '\t\t') + '\n\t}\n}\n')
let press = header
for (const level of ['row', 'block', 'inset', 'divider']) {
    press += '$press-' + level + ': ' + lightPalette[level + 'Press'] + ';\n'
    press += '$press-' + level + '-dark: ' + darkPalette[level + 'Press'] + ';\n'
}
press += '$press-divider-tint: ' + lightPalette.rowDividerColor + ';\n'
press += '$press-divider-tint-dark: ' + darkPalette.rowDividerColor + ';\n'
output('styles/mio/theme-press.generated.scss', press)

function nativeTheme(palette, dark) {
    const style = dark ? 'white' : 'black'
    const icon = name => 'static/tabbar/' + name + (dark ? '-dark' : '') + '.png'
    return {
        navBgColor: palette.subtleBg, navTxtStyle: style, bgColor: palette.pageBg,
        tabColor: palette.tertiaryColor, tabSelectedColor: palette.primary,
        tabBgColor: palette.subtleBg, tabBorderStyle: style,
        tabHomeIcon: icon('home-inactive'), tabHomeIconSel: icon('home-active'),
        tabMineIcon: icon('person-inactive'), tabMineIconSel: icon('person-active')
    }
}
output('theme.json', JSON.stringify({
    light: nativeTheme(lightPalette, false), dark: nativeTheme(darkPalette, true)
}, null, '\t') + '\n')
