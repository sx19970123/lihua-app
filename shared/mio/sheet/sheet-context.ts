import { computed, onBeforeUpdate, ref, shallowRef } from 'vue'
import type { ComponentPublicInstance, ComputedRef, Ref, Slots } from 'vue'
import { onPageHide, onPageShow } from '@dcloudio/uni-app'
import { usePageHidden } from '@/shared/mio/page-hidden'
import type { SheetForm, SheetFormProps } from './form/sheet-form'
import type { MioMotion } from '@/shared/mio/config/types/base'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import { MAX_LIFT } from './form/sheet-form'
import type { FormFactorState } from '@/utils/mio/form-factor'
import type { MioMaskExpose } from '@/components/mio-mask/types'
import type { SheetWindow } from './core/sheet-window'
import { createSheetAnchors } from './core/sheet-anchors'
import { createSheetLayout } from './core/sheet-layout'
import { createSheetContent } from './core/sheet-content'
import { createSheetMotion } from './core/sheet-motion'
import { createSheetGesture } from './core/sheet-gesture'
// #ifdef APP-ANDROID
import { hasSheetBackdrop } from './core/sheet-surface'
// #endif
import type { SheetLayout } from './core/sheet-layout'
import type { SheetContent } from './core/sheet-content'
import type { SheetMotion } from './core/sheet-motion'
import type { SheetGesture } from './core/sheet-gesture'
import type { SheetPlatform } from './core/sheet-platform'
import type { SheetStack, SheetStackEntry } from '@/shared/mio/sheet/stack'
// #ifdef MP-WEIXIN
import { createPlatform } from './core/platform/mp'
// #endif
// #ifndef MP-WEIXIN
import { createPlatform } from './core/platform/app'
// #endif
import type { MioSheetProps } from '@/components/mio-sheet/types'
import type { MioFloatingPanelProps } from '@/components/mio-floating-panel/types'

// 面板和背景元素只需在当前应用实例内区分。
let nextSheetId = 0

// 引擎只读取两个入口已有的属性。形态选择、弹层注册和对外事件由入口决定。
export type SheetProps = MioSheetProps & Pick<MioFloatingPanelProps, 'peekHeight' | 'dragFromContent'>
export type SheetHost = {
	motion ?: MioMotion
	formProps ?: SheetFormProps
	form : (win : SheetWindow | null, wasCenter : boolean | null) => SheetForm
	stack ?: SheetStack | null
	nativeCorners ?: boolean
	anchor : (value : number) => void
	visible ?: (value : boolean) => void
	open ?: () => void
	close ?: () => void
	settled ?: (value : number) => void
}

// closed 停在关闭位 / enter 展开中（外部触发） / open 停在展开位 / drag 拖动中 / settle 回位中 / leave 收起中
export type SheetPhase = 'closed' | 'enter' | 'open' | 'drag' | 'settle' | 'leave'

export type SheetContext = {
	props : SheetProps
	formProps : SheetFormProps
	essential : ComputedRef<boolean>
	host : SheetHost
	// 宿主页（App 端用于取内容区几何与安全区）与组件实例（量测用）
	page : UniPage | null
	pageHidden : Readonly<Ref<boolean>>
	owner : ComponentPublicInstance | null | undefined
	// 形态感知：宽窗口与平板判定、窗口宽高
	formFactor : FormFactorState
	// ---- 响应式状态 ----
	// 当前形态：按量到的窗口（win）选，放得下卡片时居中，否则手机形态按 mode；还没量过窗口时为手机形态
	form : ComputedRef<SheetForm>
	// 自定义正文占用头部以下的空间，滚动和安全区交给调用方。
	hasBody : Ref<boolean>
	builtinScroll : ComputedRef<boolean>
	autoFit : ComputedRef<boolean>
	// 可拖动：closable 为 false 时恒不可拖
	canDrag : ComputedRef<boolean>
	// 浮动面板收起时保留挂载
	peek : ComputedRef<boolean>
	preparingPeek : Ref<boolean>
	peekShadowVisible : Ref<boolean>
	// 头部形态：把手行 / 标题行是否显示
	showHandle : ComputedRef<boolean>
	showHeader : ComputedRef<boolean>
	// 面板的修饰类：未显示时隐藏，显示中为当前形态的类
	panelCls : ComputedRef<string>
	// 本轮挂载失败后退回样式表圆角。
	cornerFailed : Ref<boolean>
	// 当前形态在这个平台上用原生圆角；false 的端或形态按样式表圆角裁切
	customCorners : ComputedRef<boolean>
	// 遮罩组件
	maskEl : Ref<MioMaskExpose | null>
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
	panelScaleY : ComputedRef<number>
	panelOffset : ComputedRef<number>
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
	// 收起后实际露出高度（px）
	closedH : number
	// 动画/拖动中收到的内容变化：收尾后再补量
	fitPending : boolean
	// 普通面板开合或组件卸载后，使上一轮量测失效。
	visibilityRevision : number
	// ---- 组装时挂上的模块 ----
	anchors : ReturnType<typeof createSheetAnchors>
	layout : SheetLayout
	// 最近一次量到的窗口，还没量过为 null。形态按它选
	win : Ref<SheetWindow | null>
	// 键盘动画中略过的临时高度，收起后不能当作待应用的窗口尺寸。
	keyboardResizeEvent : number
	content : SheetContent
	platform : SheetPlatform
	motion : SheetMotion
	gesture : SheetGesture
}

export const createSheetContext = (
	props : SheetProps, host : SheetHost, page : UniPage | null, owner : ComponentPublicInstance | null | undefined,
	formFactor : FormFactorState, slots : Slots
) : SheetContext => {
	const formProps = host.formProps ?? props
	const reduced = useReducedMotion()
	const essential = computed(() => reduced.value || host.motion === 'essential')
	// 上一次的判定是不是居中：放不放得下的迟滞用；null=还没判过（首次判定不带迟滞量）
	let wasCenter : boolean | null = null
	// 浮动面板在宽屏仍保留贴底形态。
	const form = computed<SheetForm>(() => {
		const next = host.form(ctx.win.value, wasCenter)
		wasCenter = next.centered
		return next
	})
	const stack = host.stack ?? null
	// 插槽本身不具备响应性，条件插槽变化时在渲染前同步。
	const hasBody = ref(!!slots.body)
	onBeforeUpdate(() => { hasBody.value = !!slots.body })
	const autoFit = computed(() => !hasBody.value && stack == null && props.height == null && !form.value.centered && !anchors.enabled.value)
	// 默认正文始终由同一个容器滚动。定高且明确声明为静态的正文保留直接拖动。
	const builtinScroll = computed(() => !hasBody.value && (props.bodyScrollable !== false || autoFit.value))
	// 可拖动：closable 为 false 时恒不可拖
	const canDrag = computed<boolean>(() => props.closable !== false && props.draggable === true)
	// 浮动面板收起时保留挂载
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
	const supportsCorners = host.nativeCorners === true
	const cornerFailed = ref(false)
	// 当前形态在这个平台上用原生曲率
	const customCorners = computed<boolean>(() => {
		if (!supportsCorners || cornerFailed.value) {
			return false
		}
		const w = ctx.win.value
		if (w == null || form.value.corner(w, formProps) == null) return false
		// #ifdef APP-ANDROID
		// 原生底色层只绘制实色。自定义背景交给面板，沿用按屏幕圆角算出的四角半径。
		return !hasSheetBackdrop(props)
		// #endif
		// #ifndef APP-ANDROID
		return true
		// #endif
	})
	// 首次打开后保留面板，收起时隐藏。露头面板常驻。
	const shown = ref<boolean>(false)
	const opened = ref<boolean>(false)
	// 首次量窗前，已创建的空面板停在屏幕上方，避免顶端露出 1px 的底色。
	const panelTop = ref<number>(-1)
	const panelH = ref<number>(1)
	const liftOffset = ref<number>(0)
	const liftLimit = computed<number>(() => {
		// 露头可在同一次拖动中跨过展开位，松手时才提交 opened。
		if (essential.value || props.liftEnabled !== true || (!opened.value && !form.value.peek)) {
			return 0
		}
		// 后层跟着上提，按整组最靠上的顶边限制行程，保留层间露边。
		let top = panelTop.value
		if (stack != null) {
			const gap = stack.edgeOffset()
			for (let i = ctx.stackIndex.value - 1; i >= 0; i--) {
				top = Math.min(stack.entries.value[i].panelTop.value, top - gap)
			}
		}
		return Math.max(0, Math.min(MAX_LIFT, top - (ctx.win.value?.areaTop ?? 0)))
	})
	const lift = computed<number>(() => Math.min(liftOffset.value, liftLimit.value))
	// 插槽可读取贴底面板的上提距离。居中卡片只做整体平移。
	const contentLift = computed<number>(() => form.value.centered ? 0 : lift.value)
	// 面板修饰类：未显示时隐藏；显示中为当前形态的类
	const panelCls = computed<string>(() => {
		if (!shown.value) {
			return 'mio-sheet-panel-hide'
		}
		const formClass = form.value.cls(customCorners.value)
		return stackIndex.value > 0 ? formClass + ' mio-sheet-panel-stacked-front' : formClass
	})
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
	// 未入栈的面板不跟踪层序，也无需创建触摸拦截层。退场中的面板保留到动画结束。
	const stackIndex = computed<number>(() => {
		if (stack == null || (!shown.value && !opened.value)) return -1
		return stack.entries.value.indexOf(stackEntry)
	})
	const stackCovered = computed(() => stack != null && stackIndex.value >= 0 && stackIndex.value < stack.entries.value.length - 1)
	const stackTouchBlocked = computed(() => stack != null && stackIndex.value >= 0 && stack.touchTop.value !== stackEntry)
	const stackedLift = computed<number>(() => {
		if (essential.value) return 0
		const index = stackIndex.value
		if (stack == null || index < 0) return 0
		let lift = 0
		for (let i = index + 1; i < stack.entries.value.length; i++) {
			lift = Math.max(lift, stack.entries.value[i].lift.value)
		}
		return lift
	})
	// 后层宽度只跟随前层的开合进度。上提时只做纵向跟随。
	const stackScale = computed<number>(() => {
		const index = stackIndex.value
		if (stack == null || index < 0) return 1
		let scale = 1
		for (let i = index + 1; i < stack.entries.value.length; i++) {
			scale *= 1 - stack.entries.value[i].progress.value * 0.04
		}
		return scale
	})
	const panelScaleY = computed<number>(() => {
		// 贴底面板只从底边向上延展。后层跟随前层，整组都不越过内容区顶部。
		if (form.value.centered) return 1
		const own = lift.value
		const follow = stackedLift.value
		if (own === 0 && follow === 0) return 1
		const room = Math.max(0, panelTop.value - (ctx.win.value?.areaTop ?? 0))
		return 1 + Math.min(room, own + follow) / panelH.value
	})
	const panelOffset = computed<number>(() => {
		// 贴底面板以底边为缩放原点，位移无需额外补偿。
		if (!form.value.centered) return 0
		const scaleOffset = -panelH.value * (1 - stackScale.value) - lift.value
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
	const nodeKey = ++nextSheetId
	const ctx : SheetContext = {
		props,
		formProps,
		essential,
		host,
		page,
		pageHidden : usePageHidden(onPageHide, onPageShow),
		owner,
		formFactor,
		form,
		hasBody,
		builtinScroll,
		autoFit,
		canDrag,
		peek,
		preparingPeek : ref<boolean>(false),
		peekShadowVisible : ref<boolean>(false),
		showHandle,
		showHeader,
		panelCls,
		cornerFailed,
		customCorners,
		maskEl : ref<MioMaskExpose | null>(null),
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
		panelScaleY,
		panelOffset,
		stackTop,
		panelId : `mio-sheet-panel-${nodeKey}`,
		layerId : `mio-sheet-layer-${nodeKey}`,
		phase : 'closed',
		sheetY : 1,
		mode : 'none',
		dragTouchId : null,
		headH : 1,
		closedH : 0,
		fitPending : false,
		visibilityRevision : 0,

		get anchors() : ReturnType<typeof createSheetAnchors> { return anchors },
		get layout() : SheetLayout { return layout },
		win : shallowRef<SheetWindow | null>(null),
		keyboardResizeEvent : -1,

		get content() : SheetContent { return content },

		get platform() : SheetPlatform { return platform },

		get motion() : SheetMotion { return motion },

		get gesture() : SheetGesture { return gesture }
	}
	// 装配：模块只在调用时经 ctx 互调，创建顺序不影响
	const anchors = createSheetAnchors(ctx)
	const platform = createPlatform(ctx)
	const motion = createSheetMotion(ctx)
	const gesture = createSheetGesture(ctx)
	const layout = createSheetLayout(ctx)
	const content = createSheetContent(ctx, slots)
	return ctx
}
