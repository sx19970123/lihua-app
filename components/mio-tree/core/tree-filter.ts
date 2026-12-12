// 树·过滤：关键字与可见 key 集（非过滤按展开态，过滤走宽松匹配）
import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import type { TreeContext } from '../tree-context'

export type TreeFilter = {
	// 可见 key 集（非过滤=祖先全展开；过滤=宽松语义：自身命中→整棵子树全显、后代命中→可见并下探）
	visibleKeySet : ComputedRef<Set<string>>
	// 过滤入口（空串=清除过滤，恢复展开态视图）
	filter : (value : string) => void
}

export const createTreeFilter = (ctx : TreeContext) : TreeFilter => {
	const visibleKeySet = computed(() : Set<string> => {
		const states = ctx.allStates.value
		const visible = new Set<string>()
		const expanded = new Set(ctx.expandedKeys.value)
		const keyword = ctx.keyword.value
		const matchingSubtrees = new Set<number>()
		const matchingRows = new Set<number>()
		if (keyword !== '') {
			for (let i = states.length - 1; i >= 0; i--) {
				const state = states[i]
				if (state.item.title.includes(keyword)) {
					matchingRows.add(i)
					matchingSubtrees.add(i)
				}
				if (state.parentIndex >= 0 && matchingSubtrees.has(i)) matchingSubtrees.add(state.parentIndex)
			}
		}

		const matchedAncestors = new Set<number>()
		for (let i = 0; i < states.length; i++) {
			const state = states[i]
			const parent = state.parentIndex
			if (keyword === '') {
				if (parent < 0 || (visible.has(states[parent].key) && expanded.has(states[parent].key))) visible.add(state.key)
			} else {
				if (matchingRows.has(i) || matchedAncestors.has(parent)) matchedAncestors.add(i)
				if (matchedAncestors.has(i) || matchingSubtrees.has(i)) visible.add(state.key)
			}
		}
		return visible
	})

	// 过滤入口（空串=清除过滤，恢复展开态视图）
	const filter = (value : string) => {
		ctx.keyword.value = value
	}

	return { visibleKeySet, filter }
}
