import { view } from './motion-view.mjs'

// 运行真实 CellGroup 模板。模拟渲染器的 children 还包括 Vue 插槽锚点，UniElement 只暴露元素。
export async function listView(targets) {
    const cell = await view('../shared/mio/cell/cell-group', {}, {}, targets)
    const CellGroup = { ...cell, setup(props, context) {
        const state = cell.setup(props, { ...context, expose() {} })
        context.expose({ grid: { get children() {
            return (state.grid.value?.children ?? []).filter(node => node.tag && !node.class?.includes('mio-cell-track'))
        } } })
        return state
    } }
    const VirtualCell = await view('mio-list/parts/virtual-cell', {}, {}, targets)
    return view('mio-list/mio-list', {}, { CellGroup, VirtualCell }, targets)
}
