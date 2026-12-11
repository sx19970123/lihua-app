// 分段器各职责模块共用的上下文：属性与事件、响应式状态与烘焙类、组件实例，以及跨模块读写的普通状态。
// 实例按依赖顺序组装，职责模块共享上下文。
import { computed, onBeforeUpdate, ref } from 'vue'
import type { ComponentPublicInstance, ComputedRef, Ref } from 'vue'
import { createSegmentedTap } from './segmented-tap'
import { createSegmentedGesture } from './segmented-gesture'
import { createSegmentedMotion } from './segmented-motion'
import { createSegmentedLayout } from './segmented-layout'
import { createSegmentedSelection } from './segmented-selection'
import type { SegmentedGesture } from './segmented-gesture'
import type { SegmentedLayout } from './segmented-layout'
import type { SegmentedMotion } from './segmented-motion'
import type { SegmentedSelection } from './segmented-selection'
import type { SegmentedTap } from './segmented-tap'
import { createSliderMotion, type SliderFrame } from '@/utils/slider-motion'

import type { SegmentedOption, SegItem } from './types'
export type { SegmentedOption, SegItem } from './types'

export type SegmentedProps = {
	options : (string | SegmentedOption)[]
	modelValue ?: string
	size ?: 'small' | 'default' | 'large'
	shape ?: 'default' | 'round'
	vertical ?: boolean
	disabled ?: boolean
	block : boolean
	hover : boolean
}

export type SegmentedEmit = {
	(e : 'update:modelValue', value : string) : void
	(e : 'change', value : string) : void
}

type SegmentedTransformStyle = { width ?: string, height ?: string, transform : string }

export type SegmentedContext = {
	props : SegmentedProps
	emit : SegmentedEmit
	// 组件实例（段位量测用）
	owner : ComponentPublicInstance | null
	// ---- 响应式状态 ----
	// 选项归一（烘焙源）
	items : ComputedRef<SegItem[]>
	// 选中索引（单一响应式真源：滑块位置和文字选中态同源）
	index : Ref<number>
	// 胶囊形态 / 全局禁用 / 占满父容器宽度
	isRound : ComputedRef<boolean>
	isDisabledAll : ComputedRef<boolean>
	isBlock : ComputedRef<boolean>
	// 内容宽模式：段位先按自然宽排版，量到最宽者后统一等宽；量到之前滑块不显示
	cellW : Ref<number>
	ready : ComputedRef<boolean>
	cellStyle : ComputedRef<{ width ?: string }>
	// 模板用的类名：根、内容行、段位、图标槽、图标槽渲染条件、滑块
	rootCls : ComputedRef<string>
	rowCls : ComputedRef<string>
	itemCls : ComputedRef<string>
	iconCls : ComputedRef<string>
	hasIcon : ComputedRef<boolean>
	hasIconSlot : Ref<boolean>
	pointerCls : ComputedRef<string>
	// 每段沿排列方向的长度（px）；拖动位移 dragOffset 与弹簧位移 animatedFrame 是 :style 载体，null=该通道没有在用
	segmentLength : Ref<number>
	dragOffset : Ref<number | null>
	animatedFrame : Ref<SliderFrame | null>
	pointerStyle : ComputedRef<SegmentedTransformStyle>
	// 按压高亮的段序号；-1=没有
	pressIdx : Ref<number>
	// 滑块影子（按压高亮）的位移样式
	ghostStyle : ComputedRef<SegmentedTransformStyle>
	feedbackStyleAt : (index : number) => SegmentedTransformStyle
	// 各段文字类、图标类（含状态色）
	labelCls : ComputedRef<string[]>
	glyphCls : ComputedRef<string[]>
	// 组元素引用（量测用）
	groupEl : Ref<UniElement | null>
	// ---- 跨模块读写的普通状态：只能经 ctx.xxx 读写，不能解构出来 ----
	// 当前跟踪的触点标识；null=没有。标识由系统分配、可为任意整数（iOS Safari 为负数），不能拿具体数值表示「没有」
	dragTouchId : number | null
	// 组主轴起点（页面可显示区域坐标），判触点是否落在滑块上
	groupStart : number | null
	// 滑块落位的物理弹簧
	springCtl : ReturnType<typeof createSliderMotion>
	// ---- 组装时挂上的模块 ----
	selection : SegmentedSelection
	layout : SegmentedLayout
	motion : SegmentedMotion
	gesture : SegmentedGesture
	tap : SegmentedTap
}

export const createSegmentedContext = (props : SegmentedProps, emit : SegmentedEmit, owner : ComponentPublicInstance | null) : SegmentedContext => {
	// 选项归一（烘焙源）
	const items = computed<SegItem[]>(() => {
		return (props.options ?? []).map((o : string | SegmentedOption) : SegItem => {
			if (typeof o === 'string') {
				return { label: o, value: o, disabled: false, icon: '' }
			}
			return { label: o.label, value: o.value, disabled: o.disabled === true, icon: o.icon ?? '' }
		})
	})

	// 选中索引（单一响应式真源：滑块位置和文字选中态同源）
	const index = ref<number>(-1)

	// 图标区在任一选项带图标或页面提供图标插槽时显示；纯图标要求每项都有图标且没有标签。
	// Vue 会原地更新 slots。只在插槽增减时通知原生分支和宽度量测。
	const hasIconSlot = ref(owner?.$slots.icon != null)
	onBeforeUpdate(() => { hasIconSlot.value = owner?.$slots.icon != null })
	const hasIcon = computed(() => hasIconSlot.value || items.value.some(item => item.icon !== ''))
	const iconOnly = computed(() => {
		return items.value.length > 0 && items.value.every(item =>
			item.label === '' && (item.icon !== '' || hasIconSlot.value))
	})
	const isBlock = computed<boolean>(() => props.block)
	// 纵向胶囊仅用于按内容定宽的纯图标组。
	const isRound = computed(() => props.shape === 'round'
		&& (!props.vertical || (!isBlock.value && iconOnly.value)))
	const isDisabledAll = computed<boolean>(() => props.disabled === true)
	const isSmall = computed<boolean>(() => props.size === 'small')
	const isLarge = computed<boolean>(() => props.size === 'large')

	// 内容宽模式：段位先按自然宽排版，量到最宽者后统一等宽；量到之前滑块不显示
	const cellW = ref<number>(0)
	const ready = computed<boolean>(() => props.vertical || isBlock.value || cellW.value > 0)
	const cellStyle = computed<{ width ?: string }>(() => {
		return (!props.vertical && !isBlock.value && cellW.value > 0) ? { width: cellW.value + 'px' } : {}
	})

	const rootCls = computed<string>(() => isBlock.value ? '' : 'app-segmented--hug')
	const rowCls = computed<string>(() => {
		const direction = props.vertical ? 'app-segmented-row--vertical' : ''
		return isBlock.value ? direction : direction + ' app-segmented-row--hug'
	})
	// 尺寸档落段位（内距直构；default 档走基类）
	const itemCls = computed<string>(() => {
		let cls = props.size === 'small' ? 'app-segmented-item--small'
			: (props.size === 'large' ? 'app-segmented-item--large' : '')
		if (props.vertical || !isBlock.value) {
			cls += (cls === '' ? '' : ' ') + 'app-segmented-item--hug'
		}
		return cls
	})
	// 图标槽行盒随档位
	const iconCls = computed<string>(() => (isSmall.value ? 'app-segmented-icon-sm' : isLarge.value ? 'app-segmented-icon-lg' : ''))
	const pointerCls = computed<string>(() => 'app-segmented-pointer'
		+ (isRound.value ? ' app-segmented-pointer--round' : '')
		+ (ready.value && index.value >= 0 ? '' : ' app-segmented-pointer-hide'))

	// 滑块位移：拖动 dragOffset 1:1 跟手 / 弹簧 animatedFrame 逐帧 / 稳态=index×segmentLength（全 JS 驱动，走 :style 绑定）；
	// 越过两端时外缘钉在端点，越界量转成宽度压缩（缩放原点居中，平移量=压缩量的一半）
	const segmentLength = ref<number>(0)
	const dragOffset = ref<number | null>(null)
	const animatedFrame = ref<SliderFrame | null>(null)
	const springCtl = createSliderMotion({ stiffness: 170, damping: 18, compressionRatio: 0.32, maxCompressionRatio: 0.14 })
	// 滑块、按压高亮与涟漪共享同一段的尺寸和偏移。
	const segmentStyle = (offset : number, scale : number = 1) : SegmentedTransformStyle => {
		const count = items.value.length
		const extent = count > 0 ? (100 / count) + '%' : '0px'
		const axis = props.vertical ? 'Y' : 'X'
		const transform = `translate${axis}(${offset}px)` + (scale === 1 ? '' : ` scale${axis}(${scale})`)
		return props.vertical ? { height: extent, transform } : { width: extent, transform }
	}

	const pointerStyle = computed<SegmentedTransformStyle>(() => {
		const length = segmentLength.value
		const end = Math.max(0, items.value.length - 1) * length
		const frame = dragOffset.value == null && animatedFrame.value != null ? animatedFrame.value
			: springCtl.project(dragOffset.value ?? Math.max(0, index.value) * length, end, length)
		if (length <= 0 || frame.compression === 0) return segmentStyle(frame.position)
		return segmentStyle(frame.position + frame.edge * frame.compression / 2, 1 - frame.compression / length)
	})

	const pressIdx = ref<number>(-1)
	const feedbackStyleAt = (index : number) : SegmentedTransformStyle => segmentStyle(Math.max(0, index) * segmentLength.value)
	const ghostStyle = computed<SegmentedTransformStyle>(() => feedbackStyleAt(pressIdx.value))

	const isItemDisabled = (item : SegItem) => item.disabled || isDisabledAll.value
	const labelCls = computed<string[]>(() => {
		const sizeClass = isSmall.value ? 'app-segmented-label-sm ' : isLarge.value ? 'app-segmented-label-lg ' : ''
		return items.value.map((item, i) => {
			if (isItemDisabled(item)) return sizeClass + 'app-segmented-disabled'
			return sizeClass + (i === index.value ? 'app-segmented-label-selected' : '')
		})
	})
	// 图标字形随档位，带文字时留间距
	const glyphCls = computed<string[]>(() => items.value.map((o : SegItem) : string => {
		let cls = isSmall.value ? 'app-segmented-icon-glyph-sm ' : isLarge.value ? 'app-segmented-icon-glyph-lg ' : ''
		if (o.label !== '') {
			cls += 'app-segmented-icon-gap '
		}
		return isItemDisabled(o) ? cls + 'app-segmented-disabled' : cls
	}))

	// 组元素引用（量测用）
	const groupEl = ref<UniElement | null>(null)
	const ctx : SegmentedContext = {
		props,
		emit,
		owner,
		items,
		index,
		isRound,
		isDisabledAll,
		isBlock,
		cellW,
		ready,
		cellStyle,
		rootCls,
		rowCls,
		itemCls,
		iconCls,
		hasIcon,
		hasIconSlot,
		pointerCls,
		segmentLength,
		dragOffset,
		animatedFrame,
		pointerStyle,
		pressIdx,
		ghostStyle,
		feedbackStyleAt,
		labelCls,
		glyphCls,
		groupEl,
		dragTouchId : null,
		groupStart : null,
		springCtl,

		get selection() : SegmentedSelection { return selection },

		get layout() : SegmentedLayout { return layout },

		get motion() : SegmentedMotion { return motion },

		get gesture() : SegmentedGesture { return gesture },

		get tap() : SegmentedTap { return tap }
	}
	const selection = createSegmentedSelection(ctx)
	const layout = createSegmentedLayout(ctx)
	const motion = createSegmentedMotion(ctx)
	const gesture = createSegmentedGesture(ctx)
	const tap = createSegmentedTap(ctx)
	return ctx
}
