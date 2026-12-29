import type { ComputedRef, Ref } from 'vue'
import type { MioMaskProps } from '../types'
import { MIO_MASK_ALPHA } from '@/utils/mio/tokens'

/** 页内绘制和原生条带共用同一上限。透明度为零时仍由遮罩进度决定触摸拦截。 */
export function maskAlpha(value?: number): number {
	return value == null || !Number.isFinite(value) ? MIO_MASK_ALPHA : Math.max(0, Math.min(1, value))
}

// 窗口坐标系下的纵向区间，单位为逻辑 px。
export type MaskStrip = { top: number, bottom: number }

export type MaskStrips = {
	// 状态栏和导航栏截至内容区顶边。窗口条带覆盖 tabBar。
	contentTop: number
	window: MaskStrip[]
	// 悬浮 tabBar 与页内遮罩重叠的高度，不含占位栏。
	inset: number
	pending?: boolean
}

export type MaskHandles = {
	props: MioMaskProps
	page: UniPage | null
	// 页面隐藏后，停止自动渐变。原生条带的摘除时机由平台决定。
	hidden: Readonly<Ref<boolean>>
	// 页内绘制节点。iOS 的命中区域由不参与渐变的父节点承载。
	rootEl: Ref<UniElement | null>
}

export type MaskStyle = { opacity?: number, bottom?: string }

export type MaskPlatform = {
	// 小程序绑定透明度，iOS 绑定外层底边。
	carrierStyle: ComputedRef<MaskStyle>
	write: (opacity: number) => void
	syncBottom: (inset: number) => void
	buildStrips: () => MaskStrips
	isCovered: () => boolean
	pageId: () => string | null
}
