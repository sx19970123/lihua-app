// 形态感知：窗口宽高、屏幕高与方向；页面与组件经 useFormFactor 共用同一份状态
import { computed, getCurrentInstance, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { onResize } from '@dcloudio/uni-app'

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
	// 当前屏幕高（px）
	screenHeight : Ref<number>
	// 当前屏幕方向（portrait / landscape；取不到为空串）
	orientation : Ref<string>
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

const createFormFactorState = () : FormFactorState => {
	const width = ref<number>(0)
	const height = ref<number>(0)
	const screenHeight = ref<number>(0)
	const orientation = ref<string>('')
	const refresh = (win : WindowSize | null = null, dir : string | null = null) => {
		if (win == null) {
			try {
				const info = uni.getWindowInfo()
				width.value = info.windowWidth
				height.value = info.windowHeight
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
		screenHeight,
		orientation,
		isWide : computed<boolean>(() => isWideWindow(width.value, height.value)),
		refresh
	}
}

// 形态感知的共享状态：全应用一份；在页面或组件的 setup 里调用时随页面尺寸变化自动刷新
export const useFormFactor = () : FormFactorState => {
	if (state == null) {
		state = createFormFactorState()
	}
	// 页面尺寸变化的监听只能在 setup 内注册。事件自带的尺寸不直接采信，收到后重读
	if (getCurrentInstance() != null) {
		onResize((options : { deviceOrientation ?: string | null }) => {
			state?.refresh(null, options.deviceOrientation ?? '')
		})
	}
	return state
}
