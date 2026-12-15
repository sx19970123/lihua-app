// 侧滑各职责模块共用的上下文：属性与事件、响应式状态（模板绑定与 style 载体）、跨模块读写的普通状态。
// 实例按依赖顺序组装，职责模块共享上下文。
import { MIO_ICON_SIZE } from '@/utils/mio/tokens'
import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { createSwipeGear } from './core/swipe-gear'
import { createSwipeGesture } from './core/swipe-gesture'
import { createSwipeConfirm } from './core/swipe-confirm'
import { createSwipeMotion } from './core/swipe-motion'
import { createSwipeSides } from './core/swipe-side'
import { createSwipeCarrier } from './core/swipe-carrier'
import type { SwipeCarrier } from './core/swipe-carrier'
import type { SwipePage } from './core/mutex'
import type { SwipeConfirm } from './core/swipe-confirm'
import type { SwipeGesture } from './core/swipe-gesture'
import type { SwipeGear } from './core/swipe-gear'
import type { SwipeMotion } from './core/swipe-motion'
import type { SwipeSide } from './core/swipe-side'
import type { SwipeButtonStyle, SwipeContentStyle, SwipePlatform, SwipeTextStyle } from './core/swipe-platform'
import { SIDE_L, SIDE_R } from './core/swipe-platform'

import type { SwipeAction } from './types'
export type { SwipeAction } from './types'

export type SwipeProps = {
	actions : SwipeAction[]
	disabled ?: boolean
	divider ?: boolean
	loading ?: boolean
}

export type SwipeEmit = {
	// 直接点击或二次确认成功后回传动作，删除由外部等待 remove() 完成。
	(e : 'action', action : SwipeAction) : void
	// 开始展开（side='left'|'right'，含程序化 open）
	(e : 'open', side : string) : void
	// 开始收起，惯性收起在落位后通知。
	(e : 'close') : void
}

export type SwipeContext = {
	page : SwipePage
	elementId : (side : number, event : string, kind : string) => string
	props : SwipeProps
	emit : SwipeEmit
	// ---- 响应式状态 ----
	// 左右两组按钮（左组渲染序已反转：数组序=贴行界→贴内容）
	leftList : ComputedRef<SwipeAction[]>
	rightList : ComputedRef<SwipeAction[]>
	// 元素引用（app/鸿蒙/H5 写层与量测用；MP 端不读）
	contentEl : Ref<UniElement | null>
	btnElsL : Ref<UniElement[]>
	btnElsR : Ref<UniElement[]>
	textElsL : Ref<UniElement[]>
	textElsR : Ref<UniElement[]>
	// 响应式 style 载体（:style 绑定）：MP 的写通道；app 只取首帧初值
	btnStyleL : Ref<SwipeButtonStyle[]>
	btnStyleR : Ref<SwipeButtonStyle[]>
	textStyleL : Ref<SwipeTextStyle[]>
	textStyleR : Ref<SwipeTextStyle[]>
	contentStyle : Ref<SwipeContentStyle>
	// 确认条：文案、被确认的钮序号（-1=无）、所在侧
	confirmLabel : Ref<string>
	confirmIndex : Ref<number>
	confirmSide : Ref<number>
	// 直点冻结：是否在等 loading、被点钮所在侧与序号
	directBusy : Ref<boolean>
	directSide : Ref<number>
	directIndex : Ref<number>
	// spinner 落点：该侧被冻结钮的序号（-1=不显示）、左偏移（px）与样式
	spinnerAtL : ComputedRef<number>
	spinnerAtR : ComputedRef<number>
	spinnerStyleL : ComputedRef<{ left : string }>
	spinnerStyleR : ComputedRef<{ left : string }>
	// 确认态：二次确认条已滑出
	confirming : Ref<boolean>
	// 行消失动画进行中
	removing : Ref<boolean>
	// ---- 跨模块读写的普通状态：只能经 ctx.xxx 读写，不能解构出来 ----
	// 状态：当前内容位移档（0 收起 / -W 展开）
	actionsReady : boolean
	currentX : number
	// 确认补间当前进度（打断后新补间从当前位起跳）
	confirmW : number
	confirmM : number
	// 进确认时的 item 顶开量
	confirmExtra : number
	// 确认形态滑出后的宽度残留侧（-1=无），下次交互前复位
	confirmResidueSide : number
	// 当前跟踪的触点标识；null=没有。标识由系统分配、可为任意整数（iOS Safari 为负数），不能拿具体数值表示「没有」
	dragTouchId : number | null
	// 拖拽被互斥打断：后续 move/end 全忽略直到抬手
	dragCancelled : boolean
	// 跨域阻尼侧：开态域起拖时记对侧（SIDE_L/SIDE_R），该侧域自中线起整段受阻尼；-1=无，仅拖拽期间有效
	crossDamp : number
	// ---- 组装时挂上的模块 ----
	platform : SwipePlatform
	carrier : SwipeCarrier
	// 左右两个侧实体（下标=SIDE_L / SIDE_R）
	sides : SwipeSide[]
	motion : SwipeMotion
	confirm : SwipeConfirm
	gesture : SwipeGesture
	gear : SwipeGear
}

let swipeSequence = 0

// 装配单行的手势、动画与平台写入通道。
export const createSwipeContext = (props : SwipeProps, emit : SwipeEmit, createPlatform : (ctx : SwipeContext) => SwipePlatform, page : SwipePage = null) : SwipeContext => {
	const sideListOf = (s : string) => props.actions.filter((a : SwipeAction) => (a.side ?? 'right') === s)
	// 左组渲染序反转：反转后数组序=贴行界→贴内容，与右组层序语义一致
	const leftList = computed<SwipeAction[]>(() => sideListOf('left').slice().reverse())
	const rightList = computed<SwipeAction[]>(() => sideListOf('right'))

	const confirmLabel = ref<string>('')
	const confirmIndex = ref<number>(-1)
	const confirmSide = ref<number>(SIDE_R)

	// loading spinner（常驻零销毁，显隐烘焙类）：absolute 不入流，居中替换文字
	const directBusy = ref<boolean>(false)
	const directSide = ref<number>(SIDE_R)
	const directIndex = ref<number>(-1)
	// spinner 落点=被冻结的钮（确认链优先）
	const spinnerTarget = (sideId : number) : number => {
		if (props.loading !== true) {
			return -1
		}
		if (confirming.value && confirmSide.value === sideId) {
			return confirmIndex.value
		}
		if (directBusy.value && directSide.value === sideId) {
			return directIndex.value
		}
		return -1
	}
	const spinnerAtL = computed<number>(() => spinnerTarget(SIDE_L))
	const spinnerAtR = computed<number>(() => spinnerTarget(SIDE_R))
	const spinnerStyleFor = (sideId : number, target : ComputedRef<number>) => computed(() => {
		const index = target.value
		if (index < 0) return { left: '0px' }
		const geom = ctx.sides[sideId].g
		const center = confirming.value ? (ctx.confirmW >= 0 ? ctx.confirmW : geom.fan[index]) / 2
			: (geom.centers[index] ?? 0)
		return { left: `${Math.max(0, center - MIO_ICON_SIZE.large / 2)}px` }
	})
	const spinnerStyleL = spinnerStyleFor(SIDE_L, spinnerAtL)
	const spinnerStyleR = spinnerStyleFor(SIDE_R, spinnerAtR)

	const confirming = ref<boolean>(false)
	const prefix = 'swipe-' + (++swipeSequence) + '-'
	const ctx : SwipeContext = {
		page,
		// 元素 ID 只与实例、侧别、操作和节点角色有关。
		elementId: (side, event, kind) => prefix + side + '-' + kind + '-' + encodeURIComponent(event),
		props,
		emit,
		leftList,
		rightList,
		contentEl : ref<UniElement | null>(null),
		btnElsL : ref<UniElement[]>([]),
		btnElsR : ref<UniElement[]>([]),
		textElsL : ref<UniElement[]>([]),
		textElsR : ref<UniElement[]>([]),
		btnStyleL : ref<SwipeButtonStyle[]>([]),
		btnStyleR : ref<SwipeButtonStyle[]>([]),
		textStyleL : ref<SwipeTextStyle[]>([]),
		textStyleR : ref<SwipeTextStyle[]>([]),
		contentStyle : ref<SwipeContentStyle>({}),
		confirmLabel,
		confirmIndex,
		confirmSide,
		directBusy,
		directSide,
		directIndex,
		spinnerAtL,
		spinnerAtR,
		spinnerStyleL,
		spinnerStyleR,
		confirming,
		removing : ref<boolean>(false),
		actionsReady : false,
		currentX : 0,
		confirmW : 0,
		confirmM : 0,
		confirmExtra : 0,
		confirmResidueSide : -1,
		dragTouchId : null,
		dragCancelled : false,
		crossDamp : -1,
		// ---- 组装时挂上的模块 ----

		get platform() : SwipePlatform { return platform },

		get carrier() : SwipeCarrier { return carrier },

		get sides() : SwipeSide[] { return sides },

		get motion() : SwipeMotion { return motion },

		get confirm() : SwipeConfirm { return confirm },

		get gesture() : SwipeGesture { return gesture },

		get gear() : SwipeGear { return gear }
	}
	const platform = createPlatform(ctx)
	const carrier = createSwipeCarrier(ctx)
	carrier.syncCarriers()
	const sides = createSwipeSides(ctx)
	const motion = createSwipeMotion(ctx)
	const confirm = createSwipeConfirm(ctx)
	const gesture = createSwipeGesture(ctx)
	const gear = createSwipeGear(ctx)
	return ctx
}
