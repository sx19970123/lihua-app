// 树·数据拍平与展开选中：全量状态一次拍平、展开态切换、单选事件
import type { TreeContext, TreeState } from '../tree-context'
import type { TreeItem } from '../types'

export type TreeModel = {
	buildStates : (items : TreeItem[], level : number, out : TreeState[], parentIndex ?: number) => void
	// 是否有子节点（箭头显隐与可展开判定）
	hasChildren : (item : TreeItem) => boolean
	// 箭头点击：切换展开态（过滤中、叶子不动）
	toggleByItem : (item : TreeItem) => void
	// 整行点击：选中并发事件（只读或行内加载中拒绝）
	onSelect : (item : TreeItem) => void
}

export const createTreeModel = (ctx : TreeContext) : TreeModel => {
	const buildStates = (items : TreeItem[], level : number, out : TreeState[], parentIndex : number = -1) => {
		items.forEach(item => {
			const index = out.length
			const children = item.children
			out.push({item, key: item.key, level, parentIndex, hasChildren: children != null && children.length > 0,
				shown: true, arrowCls: '', showLine: false, firstVisible: false,
				nodeCls: 'mio-tree-node', hitCls: 'mio-tree-hit', animUntil: 0, segBefore: '', segHit: '', segAfter: ''})
			if (children != null && children.length > 0) buildStates(children, level + 1, out, index)
		})
	}

	const hasChildren = (item : TreeItem) : boolean => !!item.children && item.children.length > 0

	const toggleByItem = (item : TreeItem) => {
		if (!hasChildren(item) || ctx.filtering.value) {
			return
		}
		const index = ctx.expandedKeys.value.indexOf(item.key)
		if (index >= 0) {
			ctx.expandedKeys.value.splice(index, 1)
		} else {
			ctx.expandedKeys.value.push(item.key)
		}
	}

	// 行内 loading 兼任操作锁：loading 期间拒绝新选中
	const onSelect = (item : TreeItem) => {
		if (ctx.props.readonly || ctx.props.loading) {
			return
		}
		ctx.emit('update:current', item.key)
		ctx.emit('select', item.key, item)
	}

	return { buildStates, hasChildren, toggleByItem, onSelect }
}
