// 树各职责模块共用的上下文：属性与事件、响应式状态，以及组装时挂上的模块。
// 实例按依赖顺序组装，职责模块共享上下文。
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

export interface TreeState {
	item: TreeItem
	key: string
	level: number
	parentIndex: number
	hasChildren: boolean
	// 行可见性（烘焙中间量：cls/showLine/firstVisible 都由它派生）与箭头朝向类
	shown: boolean
	arrowCls: string
	// 行底分隔线显隐（末个可见行下方无线，含过滤态；同样烘焙）
	showLine: boolean
	// 首个可见行（上方无线，hit 不上探；过滤态重算）
	firstVisible: boolean
	// 行/按压块的完整 class（模板纯读；x 端仅单类选择器）
	nodeCls: string
	hitCls: string
	// 行动画变体类的保持截止时刻（Date.now 毫秒时间戳）：早于它不切回稳态类；0=没有在保持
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
	// ---- 响应式状态 ----
	// 深度优先拍平，结构变化时按 key 保留行状态。
	allStates : Ref<TreeState[]>
	// 展开态（key 集合；树规模小，数组 includes 足够）
	expandedKeys : Ref<string[]>
	// 过滤关键字（经 filter 方法置入）
	keyword : Ref<string>
	// 过滤中：关键字非空
	filtering : ComputedRef<boolean>
	// 动画收尾重烘焙触发器：收起/展开动画播完后自增，把动画变体切回静态类
	animEpoch : Ref<number>
	// 滚动区高度变化时调用：delta=变化量（px），duration=行这段动画的时长（ms；0=容器补间中的一帧）。
	// 入口换成外层 mio-resize-transition 注入的处理；外面包着它时外层才跟得上
	notifyResize : (delta : number, duration : number) => void
	// ---- 组装时挂上的模块 ----
	model : TreeModel
	filter : TreeFilter
	bake : TreeBake
}

export const createTreeContext = (props : TreeProps, emit : TreeEmit) : TreeContext => {
	// 深度优先拍平，结构变化时按 key 保留行状态。
	const allStates = ref<TreeState[]>([])
	// 展开态（key 集合；树规模小，数组 includes 足够）
	const expandedKeys = ref<string[]>([])
	// 过滤关键字（经 filter 方法置入）
	const keyword = ref<string>('')
	const filtering = computed(() : boolean => keyword.value !== '')
	// 动画收尾重烘焙触发器：收起/展开动画播完后自增，把动画变体切回静态类
	const animEpoch = ref(0)
	const ctx : TreeContext = {
		props,
		emit,
		allStates,
		expandedKeys,
		keyword,
		filtering,
		animEpoch,
		// 滚动区高度变化时调用：delta=变化量（px），duration=行这段动画的时长（ms；0=容器补间中的一帧）。
		// 入口换成外层 mio-resize-transition 注入的处理；外面包着它时外层才跟得上
		notifyResize : (_delta : number, _duration : number) : void => {},

		get model() : TreeModel { return model },

		get filter() : TreeFilter { return filter },

		get bake() : TreeBake { return bake }
	}
	const model = createTreeModel(ctx)
	const filter = createTreeFilter(ctx)
	watch(() => {
		const states : TreeState[] = []
		model.buildStates(props.data, 0, states)
		return states
	}, (states) => {
		const previous = new Map<string, TreeState>()
		for (const state of allStates.value) previous.set(state.key, state)
		const expanded = new Set(expandedKeys.value)
		const nextExpanded : string[] = []
		const next = states.map((state : TreeState) : TreeState => {
			const old = previous.get(state.key)
			if (state.hasChildren && (expanded.has(state.key) || (props.defaultExpandAll && !old?.hasChildren))) {
				nextExpanded.push(state.key)
			}
			if (old == null) return state
			return { ...old, item: state.item, level: state.level, parentIndex: state.parentIndex, hasChildren: state.hasChildren }
		})
		expandedKeys.value = nextExpanded
		allStates.value = next
	}, { immediate: true })
	const bake = createTreeBake(ctx)
	return ctx
}
