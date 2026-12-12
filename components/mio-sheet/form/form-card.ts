// 卡片：贴底，左右与底部与页面边缘留出边界；顶部圆角 radius，底角贴合屏幕圆角
import { CARD_TOP_MAX, positiveRadius } from './sheet-form'
import type { SheetCornerShape, SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import type { SheetProps } from '../sheet-context'
import { fitRadiusOf } from '@/utils/mio/corner-curve'
import { stackGeometry } from './form-drawer'

// 边界距（px）：面板与页面边缘的距离，缺省 8
const cardInsetOf = (win : SheetWindow, props : SheetProps) : number => {
	const inset = props.inset != null && Number.isFinite(props.inset) ? props.inset : 8
	const maxInset = Math.min((win.width - 1) / 2, win.areaH - 1)
	return Math.max(0, Math.min(inset, maxInset))
}

// 卡片四角半径（px）：顶部传了用传的，没传与底角对齐、底角超过上限时取上限；底部贴合屏幕圆角（屏幕圆角 − 边界距），
// 取不到时用 radius-bottom 兜底，再取不到用主圆角。iOS 26+ 的原生形态两个底角由 UIKit 按容器在布局时解析，不经这里
const cardRadiiOf = (props : SheetProps, inset : number) : { top : number, bottom : number } => {
	const given = positiveRadius(props.radius)
	const bottom = fitRadiusOf(inset, positiveRadius(props.radiusBottom))
	return { top: given > 0 ? given : Math.min(bottom, CARD_TOP_MAX), bottom }
}

export const cardForm : SheetForm = {
	name : 'card',
	centered : false,
	peek : false,
	autoHeight : true,
	cardWidth : (_props : SheetProps) : number => {
		return 0
	},
	enterCap : false,
	layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
		const g = stackGeometry(win, input, cardInsetOf(win, input.props), false)
		// 卡片底边与内容区底之间还留着边界距，关闭位要退到内容区底
		return { top: g.top, height: g.height, closedH: 0, yClosed: win.areaTop + win.areaH - g.top }
	},
	style : (win : SheetWindow, props : SheetProps) => {
		const inset = cardInsetOf(win, props) + 'px'
		return { left: inset, right: inset }
	},
	cls : (customCorners : boolean) : string => {
		// @mio:standard
		return customCorners ? 'mio-sheet-panel-native' : 'mio-sheet-panel-card'
		// @mio:end
		// @mio:lite return 'mio-sheet-panel-card'
	},
	radii : (win : SheetWindow, props : SheetProps) : { top : number, bottom : number } => {
		return cardRadiiOf(props, cardInsetOf(win, props))
	},
	corner : (win : SheetWindow, props : SheetProps) : SheetCornerShape => {
		const inset = cardInsetOf(win, props)
		const r = cardRadiiOf(props, inset)
		return { width: win.width - inset * 2, top: r.top, bottom: r.bottom }
	}
}
