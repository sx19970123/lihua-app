// 卡片：贴底，左右与底部与页面边缘留出边界；顶部圆角 radius，底角贴合屏幕圆角
import { CARD_TOP_MAX, DRAG_MAX } from './sheet-form'
import type { SheetCornerShape, SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import { fitRadiusOf } from '@/utils/corner-curve'
import { stackGeometry } from './form-drawer'

// 边界距（px）：面板与页面边缘的距离，缺省 8
export const cardInsetOf = (props : any) : number => {
	return Math.max(0, props.inset ?? 8)
}

// 卡片四角半径（px）：顶部传了用传的，没传与底角对齐、底角超过上限时取上限；底部贴合屏幕圆角（屏幕圆角 − 边界距），
// 取不到时用 radius-bottom 兜底，再取不到用主圆角。iOS 26+ 的原生形态两个底角由 UIKit 按容器在布局时解析，不经这里
export const cardRadiiOf = (props : any, inset : number) : { top : number, bottom : number } => {
	const given = Math.max(0, props.radius ?? 0)
	const bottom = fitRadiusOf(inset, props.radiusBottom ?? 0)
	return { top: given > 0 ? given : Math.min(bottom, CARD_TOP_MAX), bottom }
}

export const cardForm : SheetForm = {
	name : 'card',
	centered : false,
	peek : false,
	autoHeight : true,
	reserve : 0,
	dragMax : DRAG_MAX,
	cardWidth : (_props : any) : number => {
		return 0
	},
	enterCap : false,
	layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
		const g = stackGeometry(win, input, cardInsetOf(input.props), false, true)
		// 卡片底边与内容区底之间还留着边界距，关闭位要退到内容区底
		return { top: g.top, height: g.height, closedH: 0, yClosed: win.areaTop + win.areaH - g.top, room: g.room }
	},
	style : (_win : SheetWindow, props : any) : any => {
		const inset = cardInsetOf(props) + 'px'
		return { left: inset, right: inset }
	},
	cls : (nativeCorner : boolean) : string => {
		return nativeCorner ? 'app-sheet-panel-native' : 'app-sheet-panel-card'
	},
	radii : (_win : SheetWindow, props : any) : { top : number, bottom : number } => {
		return cardRadiiOf(props, cardInsetOf(props))
	},
	corner : (win : SheetWindow, props : any) : SheetCornerShape => {
		const inset = cardInsetOf(props)
		const r = cardRadiiOf(props, inset)
		return { width: win.width - inset * 2, top: r.top, bottom: r.bottom }
	}
}
