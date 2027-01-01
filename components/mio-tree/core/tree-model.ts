import type { TreeContext, TreeNode } from '../tree-context'
import type { TreeItem } from '../types'

export type TreeModel = {
	buildNodes : (items : TreeItem[], level : number, out : TreeNode[], parentIndex ?: number) => void
	onSelect : (item : TreeItem) => void
}

/** 数据结构和选择事件共用原始节点，业务字段随选择事件原样返回。 */
export const createTreeModel = (ctx : TreeContext) : TreeModel => {
	// 这里只订阅层级和键，改标题和业务字段不重建树。
	const buildNodes = (items : TreeItem[], level : number, out : TreeNode[], parentIndex : number = -1) => {
		for (const item of items) {
			const index = out.length
			const children = item.children
			const hasChildren = children != null && children.length > 0
			out.push({ item, key: item.key, level, parentIndex, hasChildren })
			if (hasChildren) buildNodes(children, level + 1, out, index)
		}
	}

	// 行内加载期间锁定选择，箭头仍能收展。
	const onSelect = (item : TreeItem) => {
		if (ctx.props.readonly || ctx.props.loading) return
		ctx.emit('update:current', item.key)
		ctx.emit('select', item.key, item)
	}

	return { buildNodes, onSelect }
}
