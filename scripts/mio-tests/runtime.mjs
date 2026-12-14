// Node 22.18+。在内存中运行实际的 TS 模块和 Vue setup，保留 Vue 的默认值、监听和卸载语义。
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { fileURLToPath } from 'node:url'
import * as vue from 'vue'
import { babelParse, compileScript, MagicString, parse, registerTS } from 'vue/compiler-sfc'

const root = new URL('../../', import.meta.url)
const platform = new Set(['APP', 'APP-IOS'])

// 直接运行单个用例文件时也提供主题、设备信息和触感接口。
globalThis.uni ??= {
    getDeviceInfo: () => ({ osVersion: '26.0' }), vibrateShort() {},
    getAppBaseInfo: () => ({ appTheme: 'light', hostTheme: 'light' }), onAppThemeChange() {}, onHostThemeChange() {},
    onOsThemeChange: () => 1, offOsThemeChange() {}
}

// 开发源码与业务代码共用项目根目录。仅允许组件库内部模块和 Vue 参与实际执行。
function isMioSource(url) {
    if (!url?.startsWith(root.href)) return false
    return /^(?:components\/mio-[\w-]+|shared\/mio|utils\/mio|styles\/mio)\//.test(url.slice(root.href.length))
}

// 平台标记随模块 URL 传递，避免同一个 TS 模块的不同条件编译结果共用缓存。
function targetUrl(path, targets) {
    const url = new URL(path, root)
    if (targets !== platform) url.searchParams.set('targets', [...targets].sort().join(','))
    return url
}

export function mioSource(path, targets = platform) {
    const url = targetUrl(path, targets)
    if (!isMioSource(url.href)) throw new Error('超出组件源码目录 ' + path)
    return url
}

// 只展开测试脚本涉及的单行条件编译指令。
export function preprocess(file, targets = platform) {
    const active = [true]
    const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter(line => {
        const directive = line.match(/^\s*(?:\/\/|<!--|\/\*)\s*#(ifdef|ifndef|endif)\b(.*?)(?:-->|\*\/)?\s*$/)
        if (!directive) return active.at(-1)
        const [, kind, expression] = directive
        if (kind === 'endif') active.pop()
        else {
            const enabled = expression.trim().split(/\s*\|\|\s*/).some(name => targets.has(name))
            active.push(active.at(-1) && (kind === 'ifdef' ? enabled : !enabled))
        }
        return false
    })
    if (active.length !== 1) throw new Error('未配对的条件编译指令 ' + file)
    return lines.join('\n')
}

// 支持工程的 @/ 别名和不写扩展名的 TypeScript 导入。
function sourceUrl(id, parent) {
    const url = id.startsWith('@/') ? new URL(id.slice(2), root) : new URL(id, parent)
    if (existsSync(new URL(url.href + '.ts'))) url.pathname += '.ts'
    url.search = new URL(parent).search
    return url.href
}

registerHooks({
    resolve(id, context, next) {
        if (isMioSource(context.parentURL) && id !== 'vue') {
            const url = sourceUrl(id, context.parentURL)
            if (!isMioSource(url)) throw new Error('组件依赖超出源码目录 ' + id)
            return { url, shortCircuit: true }
        }
        return next(id, context)
    },
    load(url, context, next) {
        if (isMioSource(url) && new URL(url).pathname.endsWith('.ts')) {
            const file = new URL(url)
            const flags = file.searchParams.get('targets')
            const targets = flags == null ? platform : new Set(flags.split(','))
            const source = stripTypeScriptTypes(preprocess(file, targets), { sourceUrl: url })
            return { format: 'module', source, shortCircuit: true }
        }
        return next(url, context)
    }
})

// Vue 通过本地文件系统解析相对导入的 Props 类型，无需安装 TypeScript。
registerTS(() => undefined)
const fs = { fileExists: existsSync, readFile: file => readFileSync(file, 'utf8') }

// 由 Vue 展开编译宏，按语法树注入依赖。业务调用必须显式提供替身，不能触发真实请求。
export async function loadComponent(file, mocks, targets) {
    const filename = fileURLToPath(file)
    // Vue 只编译逻辑层，微信视图层的独立 WXS 模块由手势用例加载。
    const source = preprocess(file, targets).replace(/<script\b[^>]*\blang="wxs"[^>]*>\s*<\/script>/g, '')
    const { descriptor, errors } = parse(source, { filename })
    if (errors.length) throw errors[0]
    const script = compileScript(descriptor, { id: filename, genDefaultAs: 'component', fs })
    const js = stripTypeScriptTypes(script.content)
    const code = new MagicString(js)
    const scope = { ...vue, ...mocks }
    // Node 24 为 CommonJS 命名空间添加的导出名不能作为 Function 形参。
    delete scope['module.exports']
    for (const node of babelParse(js, { sourceType: 'module' }).program.body) {
        if (node.type !== 'ImportDeclaration') continue
        code.remove(node.start, node.end)
        for (const binding of node.specifiers) {
            const name = binding.local.name
            if (Object.hasOwn(mocks, name)) continue
            const id = node.source.value
            if (id.endsWith('.uvue')) {
                scope[name] = {}
                continue
            }
            const url = id === 'vue' ? id : sourceUrl(id, file)
            if (url !== 'vue' && !isMioSource(url)) throw new Error('缺少业务替身 ' + name)
            const module = await import(url)
            const key = binding.imported?.name ?? 'default'
            if (!(key in module)) throw new Error('缺少导出 ' + key + ' in ' + id)
            scope[name] = module[key]
        }
    }
    return Function(...Object.keys(scope), '"use strict";\n' + code + '\nreturn component\n//# sourceURL=' + file.href)(...Object.values(scope))
}

// 无界面的宿主只负责组件生命周期，布局读数在各场景中给出。
const noop = () => {}
const renderer = vue.createRenderer({
    createElement: () => ({}), createComment: () => ({}), createText: () => ({}),
    insert: noop, remove: noop, patchProp: noop, setText: noop, setElementText: noop,
    parentNode: () => null, nextSibling: () => null
})

export async function mount(t, source, values = {}, mocks = {}, slots = {}, targets = platform) {
    const file = source.endsWith('.uvue') ? targetUrl(source, targets) : mioSource(`components/mio-${source}/mio-${source}.uvue`, targets)
    const component = await loadComponent(file, mocks, targets)
    const props = vue.reactive(values)
    const events = []
    let state, active = true
    const child = { ...component, setup(input, context) {
        state = component.setup(input, { ...context, emit: (...args) => events.push(args) })
        return () => vue.h('view')
    } }
    const app = renderer.createApp({ render: () => vue.h(child, { ...props }, slots) })
    app.mount({})
    const unmount = () => {
        if (active) app.unmount()
        active = false
    }
    t.after(unmount)
    return { state, props, events, unmount }
}
