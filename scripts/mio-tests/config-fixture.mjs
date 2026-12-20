import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, createRenderer, h, reactive } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { loadComponent, mioSource } from './runtime.mjs'

const { createMio } = await import(mioSource('shared/mio/config/index.ts'))
const file = mioSource('components/mio-config-provider/mio-config-provider.uvue')
export const Provider = await loadComponent(file, {})
// 同时运行实际 setup 和模板，检查插槽子节点的注入与额外布局元素。
Provider.render = compile(parse(readFileSync(file, 'utf8')).descriptor.template.content)

/** 保留组件的真实 Props 归一化、setup 和插槽层级，记录提交给父级的事件。 */
export function configNode(component, input = {}, children) {
    const props = reactive(input)
    const events = []
    let state
    const node = {
        ...component,
        setup(values, context) {
            state = component.setup(values, { ...context, emit: (...args) => events.push(args) })
            return () => h('view', context.slots.default?.())
        }
    }
    return { props, events, render: () => h(node, { ...props }, children), get state() { return state } }
}

/** 只替代宿主节点操作，挂载、缓存、更新与卸载由 Vue 处理。 */
export function mountConfigTree(t, render, options) {
    const elements = [], warnings = []
    // 插槽返回 Fragment，Vue 移动或卸载时需要沿兄弟节点找到结束锚点。
    function remove(node) {
        if (!node.parent) return
        const children = node.parent.children
        children.splice(children.indexOf(node), 1)
        node.parent = null
    }
    const renderer = createRenderer({
        createElement(tag) { elements.push(tag); return {} },
        createText: () => ({}), createComment: () => ({}), remove,
        insert(node, parent, anchor) {
            remove(node)
            node.parent = parent
            const children = parent.children ??= []
            children.splice(anchor ? children.indexOf(anchor) : children.length, 0, node)
        },
        parentNode: node => node.parent,
        nextSibling(node) {
            const children = node.parent.children
            return children[children.indexOf(node) + 1] ?? null
        },
        setText() {}, setElementText() {}, patchProp() {}
    })
    const app = renderer.createApp({ render })
    app.config.warnHandler = message => warnings.push(message)
    if (options) app.use(createMio(options))
    app.mount({})
    t.after(() => {
        app.unmount()
        assert.deepEqual(warnings, [])
    })
    return elements
}
