import { compileStyle, parse } from 'vue/compiler-sfc'
import { preprocess } from './runtime.mjs'

const root = new URL('../../', import.meta.url)

const controls = new Set([
    'mio-segmented', 'mio-slider', 'mio-switch', 'mio-stepper', 'mio-rate', 'mio-reaction',
    'mio-badge', 'mio-avatar-group', 'mio-tag-group', 'mio-tooltip', 'mio-popover', 'mio-popover-trigger', 'mio-button-menu'
])

export function needsOverflow(node) {
    if (controls.has(node.tag)) return true
    return (node.tag === 'mio-button' || node.tag === 'mio-tag') &&
        node.props.some(p => p.name === 'glass' || p.arg?.content === 'glass')
}

// 仅解析扁平单类选择器。按当前平台展开实际引入的样式，保留同名类的声明顺序。
function expandImports(source, file, targets) {
    return source.replace(/^\s*\/\/.*$/gm, '').replace(/@import\s+['"]([^'"]+)['"];/g, (_, path) => {
        const url = path.startsWith('@/') ? new URL(path.slice(2), root) : new URL(path, file)
        return expandImports(preprocess(url, targets), url, targets)
    })
}

function overflowRules(styles, file, targets) {
    const source = styles.map(style => expandImports(style.src ? `@import '${style.src}';` : style.content, file, targets)).join('\n')
        .replace(/#\{[^}]*\}/g, '0') // Sass 插值只用于尺寸，避免 CSS 解析器把花括号当成规则。
    const result = compileStyle({ source, filename: file.pathname, id: 'overflow' })
    if (result.errors.length) throw result.errors[0]
    const rules = []
    result.rawResult.root.walkDecls('overflow', decl => {
        rules.push({ selectors: decl.parent.selectors, value: decl.value })
    })
    return rules
}

export function attr(node, key) {
    return node.props?.find(p => p.name === key)?.value?.content ?? ''
}

function overflow(view, rules) {
    const inline = attr(view, 'style').match(/(?:^|;)\s*overflow\s*:\s*(\w+)/)?.[1]
    if (inline) return inline
    const classes = attr(view, 'class').split(/\s+/)
    return rules.findLast(r => classes.some(c => r.selectors.includes('.' + c)))?.value
}

export function layout(path, targets) {
    const file = new URL(path, root)
    const source = preprocess(file, targets).replace(/<script\b[^>]*\blang="wxs"[^>]*>\s*<\/script>/g, '')
    const { descriptor, errors } = parse(source, { filename: path })
    if (errors.length) throw errors[0]
    let rules
    return {
        template: descriptor.template.ast,
        overflow: node => overflow(node, rules ??= overflowRules(descriptor.styles, file, targets))
    }
}
