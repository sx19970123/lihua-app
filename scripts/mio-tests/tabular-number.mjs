import { compile, h, proxyRefs } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { loadComponent, mioSource, preprocess } from './runtime.mjs'

// 用真实模板追踪传给等宽数字视图的文本，保留倒计时中间层的属性转换。
function template(file) {
    const { descriptor } = parse(preprocess(file))
    return compile(descriptor.template.content, {
        isCustomElement: tag => tag !== 'count-down-label' && tag !== 'tabular-number'
    })
}

const file = mioSource('shared/mio/count-down/count-down-label.uvue')
const source = await loadComponent(file, {})
// 模板单独编译，向渲染上下文暴露 setup 中的格式化函数。
const label = { ...source, render: template(file), setup: (props, ctx) => ({ ...source.setup(props, ctx) }) }

// 只替换最终的数字视图，读取本帧需要逐位等宽显示的文本段。
export async function tabularText(name, state) {
    const texts = []
    const render = template(mioSource(`components/mio-${name}/mio-${name}.uvue`))
    const number = { props: ['text'], setup({ text }) { texts.push(text); return () => null } }
    const components = { 'tabular-number': number }
    await renderToString(h({
        components: { ...components, 'count-down-label': { ...label, components } },
        render: () => render(proxyRefs({ ...state.props, ...state, $slots: {} }), [])
    }))
    return texts
}
