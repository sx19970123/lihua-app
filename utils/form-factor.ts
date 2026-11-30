// 形态感知：窗口尺寸与设备类型 → 宽窗口、平板形态；页面与组件经 useFormFactor 共用同一份状态
import { computed, getCurrentInstance, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { onResize } from '@dcloudio/uni-app'

// 宽窗口的最小短边（px）：两边都不小于它才是宽窗口
export const WIDE_MIN = 600

// 形态：phone=手机，pad=平板
export type FormFactor = 'phone' | 'pad'

// 窗口尺寸（px）
export type WindowSize = {
	windowWidth : number
	windowHeight : number
}

export type FormFactorState = {
	// 当前窗口宽高（px）
	width : Ref<number>
	height : Ref<number>
	// 当前设备类型（uni.getSystemInfoSync().deviceType）
	deviceType : Ref<string>
	// 宽窗口：两边都不小于 WIDE_MIN
	isWide : ComputedRef<boolean>
	// 平板形态：平板设备或宽窗口
	isPad : ComputedRef<boolean>
	// 重读设备类型与窗口宽高；给了窗口尺寸就不再读窗口
	refresh : (win ?: WindowSize | null) => void
}

// 宽窗口：两边都不小于 WIDE_MIN
export const isWideWindow = (width : number, height : number) : boolean => {
	return width >= WIDE_MIN && height >= WIDE_MIN
}

// 平板形态：平板设备或宽窗口
export const resolveFormFactor = (width : number, height : number, deviceType : string) : FormFactor => {
	return deviceType === 'pad' || isWideWindow(width, height) ? 'pad' : 'phone'
}

// 页面尺寸变化事件里的尺寸部分（px）
type ResizeSize = {
	windowWidth : number
	windowHeight : number
}

let state : FormFactorState | null = null

const createFormFactorState = () : FormFactorState => {
	const width = ref<number>(0)
	const height = ref<number>(0)
	const deviceType = ref<string>('')
	const refresh = (win : WindowSize | null = null) => {
		if (win == null) {
			try {
				const info = uni.getWindowInfo()
				width.value = info.windowWidth
				height.value = info.windowHeight
			} catch (e) {
				// 读不到窗口时保留上次的值
			}
		} else {
			width.value = win.windowWidth
			height.value = win.windowHeight
		}
		try {
			deviceType.value = uni.getSystemInfoSync().deviceType ?? ''
		} catch (e) {
			deviceType.value = ''
		}
	}
	refresh()
	return {
		width,
		height,
		deviceType,
		isWide : computed<boolean>(() => isWideWindow(width.value, height.value)),
		isPad : computed<boolean>(() => resolveFormFactor(width.value, height.value, deviceType.value) === 'pad'),
		refresh
	}
}

// 形态感知的共享状态：全应用一份；在页面或组件的 setup 里调用时随页面尺寸变化自动刷新
export const useFormFactor = () : FormFactorState => {
	if (state == null) {
		state = createFormFactorState()
	}
	// 页面尺寸变化的监听只能在 setup 内注册
	if (getCurrentInstance() != null) {
		onResize((options : { size : ResizeSize }) => {
			state?.refresh(options.size)
		})
	}
	return state
}
