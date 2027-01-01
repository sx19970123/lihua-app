import { computed, shallowRef, watch, type ComputedRef } from 'vue'
import { MIO_GAP_SM, MIO_GAP_XL, MIO_HIT_SIZE_COMPACT } from '@/utils/mio/tokens'
import type { TreeContext } from '../tree-context'

// 常驻行坐标用于排版，可见行号用于相邻分割线和按压。
type TreeRows = {
	indices: Map<string, number>
	positions: number[]
	dividers: number[]
}

export type TreeFilter = {
	rows: ComputedRef<TreeRows>
	titles: ComputedRef<string[]>
	filter: (value: string) => void
}

type SearchPath = ('hit' | 'ancestor' | undefined)[]

/** 反向分段标题时一并标出命中路径，收展和动画收尾不再读取标题。 */
export const createTreeFilter = (ctx: TreeContext): TreeFilter => {
	// 只缓存标题引用，连续输入直接匹配字符串，不反复读取响应式节点。
	const titles = computed(() => ctx.allStates.value.map(state => state.item.title))
	const search = shallowRef<SearchPath | null>(null)
	watch([titles, ctx.keyword], ([text, keyword]) => {
		const states = ctx.allStates.value
		const path: SearchPath | null = keyword ? [] : null
		for (let i = states.length - 1; i >= 0; i--) {
			const state = states[i]
			const title = text[i]
			const at = keyword ? title.indexOf(keyword) : -1
			if (at >= 0) {
				state.segBefore = title.slice(0, at)
				state.segHit = keyword
				state.segAfter = title.slice(at + keyword.length)
			} else {
				if (state.segBefore !== title) state.segBefore = title
				if (state.segHit) {
					state.segHit = ''
					state.segAfter = ''
				}
			}
			if (path) {
				if (at >= 0) path[i] = 'hit'
				if (path[i] && state.parentIndex >= 0) path[state.parentIndex] = 'ancestor'
			}
		}
		search.value = path
	}, { immediate: true })

	const rows = computed<TreeRows>(previous => {
		const states = ctx.allStates.value
		const path = search.value
		const positions: number[] = []
		const dividers: number[] = []
		const indices = new Map<string, number>()
		// 深度优先的子树连续。平时跳过折叠分支的后代，搜索时保留命中项的全部后代。
		let branch = Infinity
		let same = previous
		for (let i = 0; i < states.length; i++) {
			const state = states[i]
			const level = state.level
			if (level > branch) {
				if (!path) continue
			} else if (path) {
				branch = path[i] === 'hit' ? level : Infinity
				if (!path[i]) continue
			} else {
				branch = state.hasChildren && !state.expanded ? level : Infinity
			}

			const index = positions.length
			const inset = level * MIO_GAP_XL + MIO_GAP_SM * 2 + MIO_HIT_SIZE_COMPACT
			if (same && (same.positions[index] !== i || same.dividers[index] !== inset ||
				same.indices.get(state.key) !== index)) same = undefined
			indices.set(state.key, index)
			positions.push(i)
			dividers.push(inset)
		}
		// 连续输入只改变命中分段时，保留原有分割线布局。
		return same?.positions.length === positions.length ? same : { indices, positions, dividers }
	})

	// 空串清除过滤，恢复用户的展开态。
	const filter = (value: string) => { ctx.keyword.value = value }
	return { rows, titles, filter }
}
