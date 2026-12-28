import { setImmediate as flush } from 'node:timers/promises'
import { compile, createRenderer } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { loadComponent, mioSource, preprocess } from './runtime.mjs'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))

// 运行真实模板和 setup，未登记的子组件只保留节点与属性。
export async function view(path, mocks = {}, components = {}, targets) {
    const file = mioSource('components/' + path + '.uvue', targets)
    const source = await loadComponent(file, mocks, targets)
    const { descriptor } = parse(preprocess(file, targets))
    // Vue 的编译缓存只比较函数源码。让同一模板按实际注册的子组件区分缓存。
    const render = compile(descriptor.template.content, {
        filename: file.pathname + '?components=' + Object.keys(components).sort().join(','),
        isCustomElement: tag => !(tag in components)
    })
    return { ...source, components, render, setup: (props, ctx) => ({ ...source.setup(props, ctx) }) }
}

export function frameClock() {
    let now = 0
    const frames = new Set()
    const clock = {
        now: () => now,
        subscribe(tick) { frames.add(tick); return () => frames.delete(tick) }
    }
    function advance(ms) {
        now += ms
        for (const tick of [...frames]) if (frames.has(tick)) tick(now)
    }
    return { clock, frames, advance }
}

// 只模拟节点和帧时钟，由父组件的模板驱动过渡及其完成事件。
export async function mountMotionView(t, build) {
    const { clock, frames, advance: tick } = frameClock()
    async function advance(ms) {
        tick(ms)
        await flush()
    }
    // 让宿主自身的动画和插槽过渡共用同一个模拟时钟。
    const createMotion = options => createMotionEngine(options, undefined, clock)
    const transition = await view('mio-motion-transition/mio-motion-transition', {
        createMotion, onPageHide() {}, onPageShow() {}
    })
    const root = {}
    const renderer = createRenderer({
        createElement(tag) {
            const node = { tag, style: { setProperty(key, value) { this[key] = value } } }
            if (tag === 'scroll-view') Object.assign(node, { tagName: 'SCROLL-VIEW', scrollLeft: 0, scrollTop: 0 })
            return node
        },
        createComment: () => ({}), createText: () => ({}),
        insert(node, parent, anchor) {
            node.parent = parent
            const children = parent.children ??= []
            children.splice(anchor == null ? children.length : children.indexOf(anchor), 0, node)
        },
        remove(node) {
            const { children } = node.parent
            children.splice(children.indexOf(node), 1)
        },
        parentNode: node => node.parent,
        nextSibling(node) {
            const { children } = node.parent
            return children[children.indexOf(node) + 1] ?? null
        },
        setText() {}, setElementText() {},
        patchProp(node, key, _, value) { if (key !== 'style') node[key] = value }
    })
    const app = renderer.createApp(await build(transition, createMotion))
    app.mount(root)
    t.after(() => app.unmount())
    function find(name, node = root) {
        if (node.tag === name || node.class?.split(' ').includes(name)) return node
        for (const child of node.children ?? []) {
            const match = find(name, child)
            if (match) return match
        }
        return null
    }
    return { find, frames, advance }
}
