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
    const skip = ['navBg', 'cropShade', 'cropToolbarShade', 'wheelMaskEdge', 'wheelMaskInner', 'sheetGlass', 'insetPress', 'blockPress', 'rowRippleColor']
    return Object.entries(palette).filter(([key]) => !skip.includes(key)).map(([key, value]) => {
        const name = key.replace(/[A-Z]/g, char => '-' + char.toLowerCase())
        const declaration = indent + '--mio-' + name + ': ' + value + ';'
        return key === 'glassPress'
            ? indent + '/* @mio:standard */\n' + declaration + '\n' + indent + '/* @mio:end */'
            : declaration
    }).join('\n')
}
output('styles/mio/theme-colors.generated.scss', header + 'page {\n' + css(lightPalette, '\t') +
    '\n\t--mio-active-opacity: 0.5;\n\t--mio-mask: rgba(0, 0, 0, 0.35);\n}\n' +
    '@media (prefers-color-scheme: dark) {\n\tpage {\n' + css(darkPalette, '\t\t') + '\n\t}\n}\n')
let press = header
for (const level of ['row', 'block', 'inset']) {
    press += '$press-' + level + ': ' + lightPalette[level + 'Press'] + ';\n'
    press += '$press-' + level + '-dark: ' + darkPalette[level + 'Press'] + ';\n'
}
output('styles/mio/theme-press.generated.scss', press)

function nativeTheme(palette, dark) {
    const style = dark ? 'white' : 'black'
    const icon = name => 'static/tabbar/' + name + (dark ? '-dark' : '') + '.png'
    return {
        navBgColor: palette.navBg, navTxtStyle: style, bgColor: palette.pageBg,
        tabColor: palette.tertiaryColor, tabSelectedColor: palette.primary,
        tabBgColor: palette.navBg, tabBorderStyle: style,
        tabHomeIcon: icon('home-inactive'), tabHomeIconSel: icon('home-active'),
        tabMineIcon: icon('person-inactive'), tabMineIconSel: icon('person-active')
    }
}
output('theme.json', JSON.stringify({
    light: nativeTheme(lightPalette, false), dark: nativeTheme(darkPalette, true)
}, null, '\t') + '\n')
