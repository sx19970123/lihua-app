// 分段器各职责模块共用的上下文：属性与事件、响应式状态与烘焙类、组件实例，以及跨模块读写的普通状态。
// 实例按依赖顺序组装，职责模块共享上下文。
import { computed, onBeforeUpdate, ref } from 'vue'
import type { ComponentPublicInstance, ComputedRef, Ref } from 'vue'
import { createSegmentedTap } from './core/segmented-tap'
import { createSegmentedGesture } from './core/segmented-gesture'
import { createSegmentedMotion } from './core/segmented-motion'
import { createSegmentedLayout } from './core/segmented-layout'
import { createSegmentedSelection } from './core/segmented-selection'
import type { SegmentedGesture } from './core/segmented-gesture'
import type { SegmentedLayout } from './core/segmented-layout'
import type { SegmentedMotion } from './core/segmented-motion'
import type { SegmentedSelection } from './core/segmented-selection'
import type { SegmentedTap } from './core/segmented-tap'
import { rubber } from '@/utils/mio/damping'
import { createSliderMotion, type SliderFrame } from '@/utils/mio/slider-motion'

import type { SegmentedEmit, SegmentedOption, SegmentedProps, SegItem } from './types'

// 入口已为以下属性设置默认值。
type ResolvedSegmentedProps = SegmentedProps & Required<Pick<SegmentedProps, 'block' | 'hover' | 'elastic'>>

const FOLLOW_RATIO = 0.25

type SegmentedFrame = SliderFrame & { elasticRelease ?: boolean }

type SegmentedTransformStyle = { width ?: string, height ?: string, transform : string }

export type SegmentedContext = {
	props : ResolvedSegmentedProps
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
	animatedFrame : Ref<SegmentedFrame | null>
	thumbBounds : ComputedRef<{ start: number, end: number, pull: number, limit: number }>
	contentStyle : ComputedRef<{ transform: string }>
	trackStyle : ComputedRef<{ transform: string }>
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

export const createSegmentedContext = (props : ResolvedSegmentedProps, emit : SegmentedEmit, owner : ComponentPublicInstance | null) : SegmentedContext => {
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

	const rootCls = computed<string>(() => isBlock.value ? '' : 'mio-segmented--hug')
	const rowCls = computed<string>(() => {
		const direction = props.vertical ? 'mio-segmented-row--vertical' : ''
		return isBlock.value ? direction : direction + ' mio-segmented-row--hug'
	})
	// 尺寸档落段位（内距直构；default 档走基类）
	const itemCls = computed<string>(() => {
		let cls = props.size === 'small' ? 'mio-segmented-item--small'
			: (props.size === 'large' ? 'mio-segmented-item--large' : '')
		if (props.vertical || !isBlock.value) {
			cls += (cls === '' ? '' : ' ') + 'mio-segmented-item--hug'
		}
		return cls
	})
	// 图标槽行盒随档位
	const iconCls = computed<string>(() => (isSmall.value ? 'mio-segmented-icon-sm' : isLarge.value ? 'mio-segmented-icon-lg' : ''))
	const pointerCls = computed<string>(() => 'mio-segmented-pointer'
		+ (isRound.value ? ' mio-segmented-pointer--round' : '')
		+ (ready.value && index.value >= 0 ? '' : ' mio-segmented-pointer-hide'))

	// 滑块位移：拖动 dragOffset 1:1 跟手 / 弹簧 animatedFrame 逐帧 / 稳态=index×segmentLength（全 JS 驱动，走 :style 绑定）；
	const segmentLength = ref<number>(0)
	const dragOffset = ref<number | null>(null)
	const animatedFrame = ref<SegmentedFrame | null>(null)
	const springCtl = createSliderMotion({ stiffness: 300, damping: 27, compressionRatio: 0.32, maxCompressionRatio: 0.14 })
	// 滑块、按压高亮与涟漪共享同一段的尺寸和偏移。
	const segmentStyle = (offset : number, scale : number = 1, cross : number = 1) : SegmentedTransformStyle => {
		const count = items.value.length
		const extent = count > 0 ? (100 / count) + '%' : '0px'
		const axis = props.vertical ? 'Y' : 'X'
		const crossAxis = props.vertical ? 'X' : 'Y'
		const transform = `translate${axis}(${offset}px)` + (scale === 1 ? '' : ` scale${axis}(${scale})`)
			+ (cross === 1 ? '' : ` scale${crossAxis}(${cross})`)
		return props.vertical ? { height: extent, transform } : { width: extent, transform }
	}

	const thumbBounds = computed(() => {
		const length = segmentLength.value
		const end = Math.max(0, items.value.length - 1) * length
		const frame = dragOffset.value == null && animatedFrame.value != null ? animatedFrame.value
			: springCtl.project(dragOffset.value ?? Math.max(0, index.value) * length, end, length)
		// 手势已做一次线性阻尼。只对视觉位移限幅，保留原始弹簧速度与选段投影。
		const over = frame.raw - frame.position
		const limit = Math.min(14, length * 0.25)
		const elastic = props.elastic && (dragOffset.value != null || animatedFrame.value?.elasticRelease === true)
		const extra = elastic ? rubber(Math.abs(over), limit, 1) : 0
		// 越界量的 1/4 带动整体平移，剩余部分只延伸受力端。
		const pull = extra > 0 ? Math.sign(over) * extra : 0
		const shift = pull * FOLLOW_RATIO
		const stretch = pull - shift
		const cross = limit > 0 ? 1 - 0.08 * Math.abs(stretch) / limit : 1
		const compression = extra > 0 ? 0 : frame.compression
		const start = frame.position + shift + Math.min(0, stretch) + (frame.edge > 0 ? compression : 0)
		const delta = Math.abs(stretch) - compression
		return { start, end: start + length + delta, delta, pull, limit, cross }
	})

	// 背景单独延伸，组的量测、文字与触区不参与缩放。
	// 普通滑动只更新滑块。用数值隔离逐帧位置，避免为所有图文重复创建样式。
	const pull = computed(() => thumbBounds.value.pull)
	const shift = computed(() => pull.value * FOLLOW_RATIO)
	const crossScale = computed(() => thumbBounds.value.cross)
	const trackStyle = computed(() => {
		const cross = crossScale.value
		const start = Math.min(shift.value, pull.value) + 'px'
		const end = -Math.max(shift.value, pull.value) + 'px'
		return props.vertical
			? { top: start, bottom: end, transform: `scaleX(${cross})` }
			: { left: start, right: end, transform: `scaleY(${cross})` }
	})

	// 只平移图文，段位触区与 groupEl 的量测原点保持不变。
	const contentStyle = computed(() => ({
		transform: `translate${props.vertical ? 'Y' : 'X'}(${shift.value}px)`
	}))

	const pointerStyle = computed<SegmentedTransformStyle>(() => {
		const length = segmentLength.value
		const { start, delta, cross } = thumbBounds.value
		return segmentStyle(start + delta / 2, length > 0 ? 1 + delta / length : 1, cross)
	})

	const pressIdx = ref<number>(-1)
	const feedbackStyleAt = (index : number) : SegmentedTransformStyle => segmentStyle(Math.max(0, index) * segmentLength.value)
	const ghostStyle = computed<SegmentedTransformStyle>(() => feedbackStyleAt(pressIdx.value))

	const isItemDisabled = (item : SegItem) => item.disabled || isDisabledAll.value
	const labelCls = computed<string[]>(() => {
		const sizeClass = isSmall.value ? 'mio-segmented-label-sm ' : isLarge.value ? 'mio-segmented-label-lg ' : ''
		return items.value.map((item, i) => {
			if (isItemDisabled(item)) return sizeClass + 'mio-segmented-disabled'
			return sizeClass + (i === index.value ? 'mio-segmented-label-selected' : '')
		})
	})
	// 图标字形随档位，带文字时留间距
	const glyphCls = computed<string[]>(() => items.value.map((o : SegItem) : string => {
		let cls = isSmall.value ? 'mio-segmented-icon-glyph-sm ' : isLarge.value ? 'mio-segmented-icon-glyph-lg ' : ''
		if (o.label !== '') {
			cls += 'mio-segmented-icon-gap '
		}
		return isItemDisabled(o) ? cls + 'mio-segmented-disabled' : cls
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
		thumbBounds,
		trackStyle,
		contentStyle,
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
