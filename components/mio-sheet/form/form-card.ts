// 卡片：贴底，左右与底部与页面边缘留出边界；顶部圆角 radius，底角贴合屏幕圆角
import { CARD_TOP_MAX, positiveRadius } from '@/shared/mio/sheet/form/sheet-form'
import type { SheetCornerShape, SheetForm, SheetFormProps, SheetGeometry, SheetLayoutInput } from '@/shared/mio/sheet/form/sheet-form'
import type { SheetWindow } from '@/shared/mio/sheet/core/sheet-window'
import { fitRadiusOf } from '@/utils/mio/corner-curve'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import { stackGeometry } from '@/shared/mio/sheet/form/form-drawer'

// 边界距（px）：面板与页面边缘的距离，缺省用小间距
const cardInsetOf = (win : SheetWindow, props : SheetFormProps) : number => {
	const given = props.inset
	const inset = given != null && Number.isFinite(given) ? given : MIO_GAP_SM
	const maxInset = Math.min((win.width - 1) / 2, win.areaH - 1)
	return Math.max(0, Math.min(inset, maxInset))
}

// 卡片四角半径（px）：顶部传了用传的，没传与底角对齐、底角超过上限时取上限；底部贴合屏幕圆角（屏幕圆角 − 边界距），
// 取不到时用 radius-bottom 兜底，再取不到用主圆角。iOS 26+ 的原生形态两个底角由 UIKit 按容器在布局时解析，不经这里
const cardRadiiOf = (props : SheetFormProps, inset : number) : { top : number, bottom : number } => {
	const given = positiveRadius(props.radius)
	const bottom = fitRadiusOf(inset, positiveRadius(props.radiusBottom))
	return { top: given > 0 ? given : Math.min(bottom, CARD_TOP_MAX), bottom }
}

export const cardForm : SheetForm = {
	centered : false,
	peek : false,
	cardWidth : 0,
	layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
		const g = stackGeometry(win, input, cardInsetOf(win, input.props))
		// 卡片底边与内容区底之间还留着边界距，关闭位要退到内容区底
		return { top: g.top, height: g.height, closedH: 0, yClosed: win.areaTop + win.areaH - g.top }
	},
	style : (win : SheetWindow, props : SheetFormProps) => {
		const inset = cardInsetOf(win, props) + 'px'
		return { left: inset, right: inset }
	},
	cls : (customCorners : boolean) : string => {
		return customCorners ? 'mio-sheet-panel-native' : 'mio-sheet-panel-card'
	},
	radii : (win : SheetWindow, props : SheetFormProps) : { top : number, bottom : number } => {
		return cardRadiiOf(props, cardInsetOf(win, props))
	},
	corner : (win : SheetWindow, props : SheetFormProps) : SheetCornerShape => {
		const inset = cardInsetOf(win, props)
		const r = cardRadiiOf(props, inset)
		return { width: win.width - inset * 2, top: r.top, bottom: r.bottom }
	}
}
