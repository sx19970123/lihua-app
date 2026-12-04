import type { BackBehavior } from '@/utils/components/back-manager'
// 抽屉各职责模块共用的上下文：属性与事件、响应式状态、宿主实例，以及跨模块读写的普通状态。
// 模块之间不互相引用，一律经 ctx 读写；几何、内容、运动、手势、写层、曲率在 createSheetContext 里装配
import { computed, inject, ref, shallowRef } from 'vue'
import type { ComponentPublicInstance, ComputedRef, Ref } from 'vue'
import type { SheetForm } from './form/sheet-form'
import { MAX_LIFT } from './form/sheet-form'
import { phoneFormOf, resolveForm } from './form/resolve-sheet-form'
import { getUUID } from '@/utils/uuid'
import type { FormFactorState } from '@/utils/form-factor'
import type { AppMaskExpose } from '@/components/app-mask/types'
import type { SheetWindow } from './core/sheet-window'
import { createSheetLayout } from './core/sheet-layout'
import { createSheetContent } from './core/sheet-content'
import { createSheetMotion } from './core/sheet-motion'
import { createSheetGesture } from './core/sheet-gesture'
import { createSheetCorner } from './sheet-corner'
import type { SheetLayout } from './core/sheet-layout'
import type { SheetContent } from './core/sheet-content'
import type { SheetMotion } from './core/sheet-motion'
import type { SheetGesture } from './core/sheet-gesture'
import type { SheetPlatform } from './core/sheet-platform'
import type { SheetCorner } from './sheet-corner'
import { SHEET_STACK_KEY } from '@/components/app-sheet-stack/sheet-stack'
import type { SheetStack, SheetStackEntry } from '@/components/app-sheet-stack/sheet-stack'
// #ifdef MP-WEIXIN
import { createPlatform } from './core/platform/mp'
// #endif
// #ifndef MP-WEIXIN
import { createPlatform } from './core/platform/app'
// #endif
// #ifdef APP-IOS || APP-ANDROID
import { hasNativeCorner } from '@/uni_modules/lihua-corner'
// #endif

export type SheetProps = {
	visible?: boolean
	overlay?: boolean
	closable?: boolean
	backBehavior?: BackBehavior
	draggable?: boolean
	closeOnContentDrag?: boolean
	bodyAtTop?: boolean
	bodyAtBottom?: boolean
	bodyScrollable?: boolean
	liftEnabled?: boolean
	// 面板高度：不传=默认高度；0~1=内容区高度的比例；大于 1=像素（超过可用高度时取可用高度）。居中形态不生效
	// height=1 且开启上提时，顶部预留阻尼行程。
	height?: number
	// 自动高度：面板高度按头部+默认插槽内容的自然高度；忽略 height，滚动内容请由调用方定高。居中形态不生效
	autoHeight?: boolean
	// 头部形态：handle / header / none；不传时露头为 handle，其余为 header
	head?: string
	// 形态：drawer=抽屉（缺省），peek=露头，card=卡片。宽窗口上放得下卡片时换成居中
	mode?: string
	// 边界距（px）：卡片是面板与页面边缘的距离，缺省 8
	inset?: number
	// 卡片的顶部圆角（px）：居中形态四角同值，不传取主圆角；手机上不传时与底角对齐，底角超过 32 时取 32
	radius?: number
	// 手机票卡的底角取不到屏幕圆角时的兜底半径（px），覆盖全局兜底
	radiusBottom?: number
}

export type SheetEmit = {
	(e : 'update:visible', value : boolean) : void
	(e : 'open') : void
	(e : 'close') : void
}

// closed 停在关闭位 / enter 展开中（外部触发） / open 停在展开位 / drag 拖动中 / settle 回位中 / leave 收起中
export type SheetPhase = 'closed' | 'enter' | 'open' | 'drag' | 'settle' | 'leave'

export type SheetContext = {
	props : SheetProps
	emit : SheetEmit
	// 宿主页（App 端用于取内容区几何与安全区）与组件实例（量测用）
	page : UniPage | null
	owner : ComponentPublicInstance | null | undefined
	// 形态感知：宽窗口与平板判定、窗口宽高
	formFactor : FormFactorState
	// ---- 响应式状态 ----
	// 当前形态：按量到的窗口（win）选，放得下卡片时居中，否则手机形态按 mode；还没量过窗口时为手机形态
	form : ComputedRef<SheetForm>
	// 自动高度：按默认插槽内容的自然高度定面板高度
	autoFit : ComputedRef<boolean>
	// 可拖动：closable 为 false 时恒不可拖
	canDrag : ComputedRef<boolean>
	// 露头：关闭位露出头部
	peek : ComputedRef<boolean>
	preparingPeek : Ref<boolean>
	peekShadowVisible : Ref<boolean>
	// 头部形态：把手行 / 标题行是否显示
	showHandle : ComputedRef<boolean>
	showHeader : ComputedRef<boolean>
	// 面板的修饰类：未显示时隐藏，显示中为当前形态的类
	panelCls : ComputedRef<string>
	// 平台有原生圆角能力（iOS 26+ 的 UIKit 圆角、安卓底色层）；没有的端按样式表圆角渲染
	nativeCorner : boolean
	// 当前形态在这个平台上用原生圆角；false 的端或形态按样式表圆角裁切
	usesNative : ComputedRef<boolean>
	// 遮罩组件
	maskEl : Ref<AppMaskExpose | null>
	// 面板几何（页面内容区坐标）：panelTop=面板顶；panelH=面板高度
	panelTop : Ref<number>
	panelH : Ref<number>
	lift : ComputedRef<number>
	contentLift : ComputedRef<number>
	liftLimit : ComputedRef<number>
	liftOffset : Ref<number>
	opened : Ref<boolean>
	shown : Ref<boolean>
	mounted : Ref<boolean>
	// 可选的页面内叠层状态。
	stack : SheetStack | null
	stackEntry : SheetStackEntry
	stackIndex : ComputedRef<number>
	stackCovered : ComputedRef<boolean>
	stackTouchBlocked : ComputedRef<boolean>
	stackScale : ComputedRef<number>
	stackScaleY : ComputedRef<number>
	stackOffset : ComputedRef<number>
	stackTop : ComputedRef<number | null>
	// 面板元素 id（同页多个抽屉互不相同）
	panelId : string
	// 连续曲率底色层（安卓）的元素 id
	layerId : string
	// ---- 跨模块读写的普通状态：读写一律经 ctx.xxx ----
	phase : SheetPhase
	// 当前面板位移（px）；全开为 0
	sheetY : number
	// none=还没带动面板 / sheet=抽屉拖动中
	mode : 'none' | 'sheet'
	// 当前跟踪的触点标识；null=没有。标识是系统分配的任意整数，只用 null 表示没有
	dragTouchId : number | null
	// 露头时关闭位的高度（px）=头部行高+底部安全区：以实测头部高度为准
	headH : number
	// 关闭位的露出高度（px）：露头时为头部高度，否则为 0
	closedH : number
	// 动画/拖动中收到的内容变化：收尾后再补量
	fitPending : boolean
	// 开合目标变化或卸载后，上一轮量测失效。
	visibilityRevision : number
	// ---- 组装时挂上的模块 ----
	layout : SheetLayout
	// 最近一次量到的窗口（同 layout.win）；还没量过为 null。形态按它选
	win : Ref<SheetWindow | null>
	content : SheetContent
	platform : SheetPlatform
	motion : SheetMotion
	gesture : SheetGesture
	corner : SheetCorner
}

export const createSheetContext = (props : SheetProps, emit : SheetEmit, page : UniPage | null, owner : ComponentPublicInstance | null | undefined, formFactor : FormFactorState, allowGlassOverflow : (hasTitleBar : boolean) => boolean) : SheetContext => {
	// 上一次的判定是不是居中：放不放得下的迟滞用；null=还没判过（首次判定不带迟滞量）
	let wasCenter : boolean | null = null
	// 当前形态：按量到的窗口选，窗口变化时随之切换。不直接跟形态感知的实时宽高走——事件当下读到的是变化前的尺寸；
	// 量定之前先按手机形态
	const form = computed<SheetForm>(() => {
		const w = ctx.win.value
		if (w == null) {
			return phoneFormOf(props)
		}
		const next = resolveForm(props, w, wasCenter)
		wasCenter = next.centered
		return next
	})
	const autoFit = computed<boolean>(() => props.autoHeight === true && form.value.autoHeight)
	// 可拖动：closable 为 false 时恒不可拖
	const canDrag = computed<boolean>(() => props.closable === true && props.draggable === true)
	// 露头：关闭位露出头部
	const peek = computed<boolean>(() => form.value.peek)
	// 头部形态互斥。未指定时露头用把手，其余用标题栏。
	const headMode = computed<string>(() => {
		const head = props.head
		if (head === 'handle' || head === 'header' || head === 'none') return head
		return peek.value ? 'handle' : 'header'
	})
	const showHandle = computed<boolean>(() => headMode.value === 'handle')
	const showHeader = computed<boolean>(() => headMode.value === 'header')
	// 卡片四角有原生连续曲率：只有 App 端有
	let nativeCorner = false
	// #ifdef APP-IOS || APP-ANDROID
	try {
		nativeCorner = hasNativeCorner()
	} catch (error) {
		console.warn('[app-sheet] 原生圆角插件不可用，使用 CSS 圆角', error)
	}
	// #endif
	// 当前形态在这个平台上用原生曲率
	const usesNative = computed<boolean>(() => {
		if (!nativeCorner) {
			return false
		}
		const w = ctx.win.value
		return w != null && form.value.corner(w, props) != null
	})
	// 进度大于 0 才创建页面内层，归零即销毁（不显示时不占元素、不拦触摸）
	const shown = ref<boolean>(false)
	const opened = ref<boolean>(false)
	const panelTop = ref<number>(0)
	const panelH = ref<number>(1)
	const liftOffset = ref<number>(0)
	const liftLimit = computed<number>(() => {
		// 露头可在同一次拖动中跨过展开位，松手时才提交 opened。
		if (props.liftEnabled !== true || (!opened.value && !form.value.peek)) {
			return 0
		}
		const available = Math.max(0, panelTop.value - (ctx.win.value?.areaTop ?? 0))
		return Math.min(available, MAX_LIFT)
	})
	const lift = computed<number>(() => Math.min(liftOffset.value, liftLimit.value))
	// 居中卡片整体上移，内容视口与列表末尾留白保持原尺寸。
	const contentLift = computed<number>(() => form.value.centered ? 0 : lift.value)
	// 面板修饰类：未显示时隐藏；显示中为当前形态的类
	const panelCls = computed<string>(() => {
		if (!shown.value) {
			return 'app-sheet-panel-hide'
		}
		const formClass = form.value.cls(usesNative.value)
		return stackIndex.value > 0 ? formClass + ' app-sheet-panel-stacked-front' : formClass
	})
	const stack = inject(SHEET_STACK_KEY, null) as SheetStack | null
	const stackEntry : SheetStackEntry = {
		progress : ref<number>(0),
		leaving : ref<boolean>(false),
		panelTop,
		lift,
		overlay : () => props.overlay === true,
		backBehavior : () => props.backBehavior ?? (props.overlay !== true ? 'navigate' : props.closable === true ? 'close' : 'block'),
		close : () => ctx.motion.close(),
		dismiss : () => {
			if (props.closable === true) {
				ctx.motion.close()
			}
		}
	}
	const stackIndex = computed<number>(() => stack?.entries.value.indexOf(stackEntry) ?? -1)
	const stackCovered = computed<boolean>(() => {
		return stack != null && stack.entries.value.length > stackIndex.value + 1
	})
	const stackTouchBlocked = computed<boolean>(() => {
		if (stack == null) return false
		if (stackIndex.value < 0) return stackCovered.value
		return stack.touchTop.value !== stackEntry
	})
	const stackedLift = computed<number>(() => {
		const index = stackIndex.value
		if (stack == null || index < 0) return 0
		let lift = 0
		for (let i = index + 1; i < stack.entries.value.length; i++) {
			lift = Math.max(lift, stack.entries.value[i].lift.value)
		}
		return lift
	})
	const scaleReduction = 0.04
	const stackScale = computed<number>(() => {
		const index = stackIndex.value
		if (stack == null || index < 0) return 1
		let scale = 1
		for (let i = index + 1; i < stack.entries.value.length; i++) {
			scale *= 1 - stack.entries.value[i].progress.value * scaleReduction
		}
		const frontLift = stackedLift.value
		if (frontLift <= 0) return scale
		// 相邻后层约分担一半上提量，更深层随前方各层的展开进度增加收窄幅度。
		const retreat = frontLift * Math.min(1, (1 + (1 - scale) / scaleReduction) / 4)
		const win = ctx.win.value
		const extent = form.value.centered || win == null ? panelH.value
			: Math.max(1, form.value.corner(win, props)?.width ?? win.width)
		return Math.max(Math.min(scale, 1 / extent), scale - retreat / extent)
	})
	const stackScaleY = computed<number>(() => {
		if (form.value.centered || stackedLift.value <= 0) return 1
		// 从固定的底边向上延展，不改变滚动内容的布局高度。
		const room = Math.max(0, panelTop.value - lift.value - (ctx.win.value?.areaTop ?? 0))
		return 1 + Math.min(room, stackedLift.value) / panelH.value
	})
	const stackOffset = computed<number>(() => {
		// 贴底面板以底边为缩放原点，位移无需额外补偿。
		if (!form.value.centered) return 0
		const scaleOffset = -panelH.value * (1 - stackScale.value)
		const index = stackIndex.value
		if (stack == null || index < 0) return scaleOffset
		const panels = stack.entries.value
		if (index >= panels.length - 1) return scaleOffset
		const topLimit = ctx.win.value?.areaTop ?? 0
		const gap = stack.edgeOffset()
		// 从前向后按相邻面板的实际顶边留缝，不改变居中卡片的内容尺寸。
		let frontTop = panels[panels.length - 1].panelTop.value
		for (let i = panels.length - 2; i >= index; i--) {
			const top = panels[i].panelTop.value
			const limit = i === index ? topLimit + lift.value : topLimit
			const target = Math.min(top, Math.max(limit, frontTop - gap))
			const progress = panels[i + 1].progress.value
			frontTop = top + (target - top) * progress
		}
		const room = Math.max(0, frontTop - lift.value - topLimit)
		return scaleOffset + frontTop - panelTop.value - Math.min(room, stackedLift.value)
	})
	const stackTop = computed<number | null>(() => {
		if (stack == null || stackIndex.value === 0 || form.value.centered) {
			return null
		}
		// 新面板在入栈前先布局，此时当前栈顶就是它的后层。
		const previousIndex = stackIndex.value < 0 ? stack.entries.value.length - 1 : stackIndex.value - 1
		const previous = stack.entries.value[previousIndex]
		return previous == null ? null : previous.panelTop.value + stack.edgeOffset()
	})
	const nodeKey = getUUID()
	const ctx : SheetContext = {
		props,
		emit,
		page,
		owner,
		formFactor,
		form,
		autoFit,
		canDrag,
		peek,
		preparingPeek : ref<boolean>(false),
		peekShadowVisible : ref<boolean>(true),
		showHandle,
		showHeader,
		panelCls,
		nativeCorner,
		usesNative,
		maskEl : ref<AppMaskExpose | null>(null),
		// 面板高度与位移的初值同为 1：挂载量过几何之前面板不显示
		panelTop,
		panelH,
		lift,
		contentLift,
		liftLimit,
		liftOffset,
		opened,
		shown,
		mounted : ref<boolean>(false),
		stack,
		stackEntry,
		stackIndex,
		stackCovered,
		stackTouchBlocked,
		stackScale,
		stackScaleY,
		stackOffset,
		stackTop,
		panelId : `app-sheet-panel-${nodeKey}`,
		layerId : `app-sheet-layer-${nodeKey}`,
		phase : 'closed',
		sheetY : 1,
		mode : 'none',
		dragTouchId : null,
		headH : 1,
		closedH : 0,
		fitPending : false,
		visibilityRevision : 0,

		get layout() : SheetLayout { return layout },
		win : shallowRef<SheetWindow | null>(null),

		get content() : SheetContent { return content },

		get platform() : SheetPlatform { return platform },

		get motion() : SheetMotion { return motion },

		get gesture() : SheetGesture { return gesture },

		get corner() : SheetCorner { return corner }
	}
	// 装配：模块只在调用时经 ctx 互调，创建顺序不影响
	const platform = createPlatform(ctx)
	const motion = createSheetMotion(ctx)
	const gesture = createSheetGesture(ctx)
	const layout = createSheetLayout(ctx)
	const content = createSheetContent(ctx)
	const corner = createSheetCorner(ctx, () => allowGlassOverflow(ctx.showHeader.value))
	return ctx
}
