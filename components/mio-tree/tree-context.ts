// 深度优先排列的常驻节点，结构变化时按 key 保留展开和动画状态。
import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { createTreeBake } from './core/tree-bake'
import { createTreeFilter } from './core/tree-filter'
import { createTreeModel } from './core/tree-model'
import type { TreeBake } from './core/tree-bake'
import type { TreeFilter } from './core/tree-filter'
import type { TreeModel } from './core/tree-model'

import type { TreeItem } from './types'
export type { TreeItem } from './types'

export interface TreeNode {
	item: TreeItem
	key: string
	level: number
	parentIndex: number
	hasChildren: boolean
}

export interface TreeState extends TreeNode {
	expanded: boolean
	shown: boolean
	// 首次布局前留空，新行直接进入稳态。
	nodeCls: string
	// 动画类至少保留到此时刻，单位 ms。
	animUntil: number
	// 标题三段（命中段高亮；非过滤态 segBefore=整段、其余空串）
	segBefore: string
	segHit: string
	segAfter: string
}

export type TreeProps = {
	data : TreeItem[]
	defaultExpandAll?: boolean
	current?: string
	filterable?: boolean
	searchPlaceholder?: string
	searchSize?: 'small' | 'default' | 'large'
	searchHeight?: number
	readonly?: boolean
	loading?: boolean
	loadingKey?: string
	maxHeight?: number
}

export type TreeEmit = {
	(e : 'update:current', key : string) : void
	(e : 'select', key : string, item : TreeItem) : void
}

export type TreeContext = {
	props : TreeProps
	emit : TreeEmit
	allStates : Ref<TreeState[]>
	keyword : Ref<string>
	filtering : ComputedRef<boolean>
	// 向外层同步滚动区高度增量（px）与过渡时长（ms）。
	notifyResize : (delta : number, duration : number) => void
	model : TreeModel
	filter : TreeFilter
	bake : TreeBake
}

/** 筛选仅改变显示范围，节点自身保留用户的展开选择。 */
export const createTreeContext = (props : TreeProps, emit : TreeEmit) : TreeContext => {
	const allStates = ref<TreeState[]>([])
	const keyword = ref<string>('')
	const filtering = computed(() : boolean => keyword.value !== '')
	const ctx : TreeContext = {
		props,
		emit,
		allStates,
		keyword,
		filtering,
		notifyResize : (_delta : number, _duration : number) : void => {},

		get model() : TreeModel { return model },

		get filter() : TreeFilter { return filter },

		get bake() : TreeBake { return bake }
	}
	const model = createTreeModel(ctx)
	watch(() => {
		const nodes : TreeNode[] = []
		model.buildNodes(props.data, 0, nodes)
		return nodes
	}, nodes => {
		const previous = new Map<string, TreeState>()
		for (const state of allStates.value) previous.set(state.key, state)
		allStates.value = nodes.map((node): TreeState => {
			const old = previous.get(node.key)
			const expanded = node.hasChildren && (old?.hasChildren ? old.expanded : props.defaultExpandAll === true)
			if (old) return { ...old, ...node, expanded }
			return { ...node, expanded, shown: true, nodeCls: '', animUntil: 0, segBefore: '', segHit: '', segAfter: '' }
		})
	}, { immediate: true })
	const filter = createTreeFilter(ctx)
	const bake = createTreeBake(ctx)
	return ctx
}
