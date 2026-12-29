// 形态感知：窗口宽高、屏幕宽高与方向、软键盘高度；页面与组件经 useFormFactor 共用同一份状态
import { computed, getCurrentInstance, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { onResize } from '@dcloudio/uni-app'
import { pageHookTarget } from './components/page-hooks'

// 宽窗口的最小短边（px）：两边都不小于它才是宽窗口
export const WIDE_MIN = 600

// 窗口尺寸（px）
export type WindowSize = {
	windowWidth : number
	windowHeight : number
}

export type FormFactorState = {
	// 当前窗口宽高（px）
	width : Ref<number>
	height : Ref<number>
	// 当前屏幕宽、高（px）：设备定了就不随窗口拖动变（App 在浮窗、分屏时读到的仍是设备屏幕）
	screenWidth : Ref<number>
	screenHeight : Ref<number>
	// 当前屏幕方向（portrait / landscape；取不到为空串）
	orientation : Ref<string>
	// 软键盘高度（px）：大于 0 即弹出中。只变窗口高时靠它区分「拖窗口底边」与「键盘弹收」
	keyboardH : Ref<number>
	// 窗口变化事件的计数：每收到一次 onResize 加一。调用方按它安排重量——事件当下读到的尺寸可能还是变化前的，
	// 不能靠「读到的数变了」来触发
	events : Ref<number>
	// 最近一次窗口变化事件自带的窗口宽高（px）： getWindowInfo 的读数滞后时按它算
	eventSize : { width : number, height : number } | null
	// 宽窗口：两边都不小于 WIDE_MIN
	isWide : ComputedRef<boolean>
	// 重读窗口尺寸；给了窗口尺寸就不再读窗口，给了方向就不再读方向
	refresh : (win ?: WindowSize | null, orientation ?: string | null) => void
}

// 宽窗口：两边都不小于 WIDE_MIN
export const isWideWindow = (width : number, height : number) : boolean => {
	return width >= WIDE_MIN && height >= WIDE_MIN
}

let state : FormFactorState | null = null
const resizePages = new WeakSet<object>()
// 软键盘高度的监听只挂一次：状态是全应用一份
let keyboardWatched = false

const createFormFactorState = () : FormFactorState => {
	const width = ref<number>(0)
	const height = ref<number>(0)
	const screenWidth = ref<number>(0)
	const screenHeight = ref<number>(0)
	const orientation = ref<string>('')
	const keyboardH = ref<number>(0)
	const events = ref<number>(0)
	const eventSize : { width : number, height : number } | null = null
	const refresh = (win : WindowSize | null = null, dir : string | null = null) => {
		if (win == null) {
			try {
				const info = uni.getWindowInfo()
				width.value = info.windowWidth
				height.value = info.windowHeight
				screenWidth.value = info.screenWidth ?? 0
				screenHeight.value = info.screenHeight
			} catch (e) {
				// 读不到窗口时保留上次的值
			}
		} else {
			width.value = win.windowWidth
			height.value = win.windowHeight
		}
		if (dir != null) {
			orientation.value = dir
		}
	}
	refresh()
	// 起始方向只读这一次，之后随窗口变化事件更新
	try {
		orientation.value = uni.getSystemInfoSync().deviceOrientation ?? ''
	} catch (e) {
		orientation.value = ''
	}
	return {
		width,
		height,
		screenWidth,
		screenHeight,
		orientation,
		keyboardH,
		events,
		eventSize,
		isWide : computed<boolean>(() => isWideWindow(width.value, height.value)),
		refresh
	}
}

// 形态感知的共享状态：全应用一份；在页面或组件的 setup 里调用时随页面尺寸变化自动刷新
export const useFormFactor = () : FormFactorState => {
	if (state == null) {
		state = createFormFactorState()
	}
	if (!keyboardWatched) {
		keyboardWatched = true
		// #ifdef APP
		// Web 与小程序的软键盘不改窗口高，不用监听
		uni.onKeyboardHeightChange((res : { height : number }) => {
			if (state != null) {
				state.keyboardH.value = res.height
			}
		})
		// #endif
	}
	// onResize 随页面存活。Web 的根实例跨页共享，按页面区分注册。
	const instance = getCurrentInstance()
	let page : object | null | undefined = instance?.root
	// #ifdef WEB
	page = (instance?.proxy as { $page ?: UniPage } | null | undefined)?.$page
	// #endif
	if (instance != null && (page == null || !resizePages.has(page))) {
		if (page != null) resizePages.add(page)
		onResize((options : { deviceOrientation ?: string | null, size ?: { windowWidth : number, windowHeight : number } | null }) => {
			state?.refresh(null, options.deviceOrientation ?? '')
			if (state != null) {
				// 方向变化可能没有尺寸，不能沿用上一次或另一页面的读数。
				const size = options.size
				state.eventSize = size == null ? null : { width: size.windowWidth, height: size.windowHeight }
				state.events.value = state.events.value + 1
			}
		}, pageHookTarget())
	}
	return state
}
