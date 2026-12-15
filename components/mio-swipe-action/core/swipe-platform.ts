// 侧滑平台适配器契约：mio-swipe-action.uvue 只认这张表，platform/ 各平台文件须实现全部成员
import { MIO_TEXT_BASE } from '@/utils/mio/tokens'
import type { Ref, ComputedRef } from 'vue'
import type { SwipeAction } from '../types'

// 侧标识：0=左组（藏左外）/ 1=右组（藏右外）
export const SIDE_L = 0
export const SIDE_R = 1

// 字符宽估算（CJK≈1em / 其余 0.55em × 字号 15）
export const estimateWidth = (label : string) : number => {
	let units = 0
	for (let i = 0; i < label.length; i++) {
		units += label.charCodeAt(i) > 255 ? 1 : 0.55
	}
	return Math.ceil(units * MIO_TEXT_BASE)
}

// 核心交给适配器的句柄：元素引用（app/鸿蒙/H5）+ 响应式 style 载体（MP）
export type SwipeButtonStyle = { width ?: string, transform ?: string }
export type SwipeTextStyle = { marginLeft ?: string }
export type SwipeContentStyle = { transform ?: string }
export type SwipeButtonProperty = 'width' | 'transform'
export type SwipeTextProperty = 'margin-left'

export type SwipeHandles = {
	elementId : (side : number, event : string, kind : string) => string
	leftList : ComputedRef<SwipeAction[]>
	rightList : ComputedRef<SwipeAction[]>
	contentEl : Ref<UniElement | null>
	btnElsL : Ref<UniElement[]>
	btnElsR : Ref<UniElement[]>
	textElsL : Ref<UniElement[]>
	textElsR : Ref<UniElement[]>
	btnStyleL : Ref<SwipeButtonStyle[]>
	btnStyleR : Ref<SwipeButtonStyle[]>
	textStyleL : Ref<SwipeTextStyle[]>
	textStyleR : Ref<SwipeTextStyle[]>
	contentStyle : Ref<SwipeContentStyle>
}

export type SwipePlatform = {
	// 在动作变更后的渲染完成时，按业务标识重新建立节点索引。
	bindElements ?: () => void
	// 写内容层属性（transform）
	content : (prop : 'transform', val : string) => void
	// 写彩带属性（width / transform）
	btn : (side : number, index : number, prop : SwipeButtonProperty, val : string) => void
	// 写彩带文字属性（margin-left）
	text : (side : number, index : number, prop : SwipeTextProperty, val : string) => void
	// 文字宽（按钮量测用）
	textWidth : (side : number, index : number, label : string) => number
	// 触摸兜底：点中确认条置标 / 根触摸读并清（true=让行）/ 抬手清位；app 端空实现
	markConfirmBarHit : () => void
	takeConfirmBarHit : () => boolean
	clearConfirmBarHit : () => void
	// style 载体初始值（模板 :style 首帧）：彩带底色；MP 另带首帧藏外位移（sign=-1 左组 / 1 右组）
	initBtnStyle : (sign : number) => SwipeButtonStyle
	initTextStyle : () => SwipeTextStyle
	initContentStyle : () => SwipeContentStyle
}
