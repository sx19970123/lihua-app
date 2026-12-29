// 抽屉：贴底、占满宽度；默认高度给顶部留白
import { TOP_GAP } from './sheet-form'
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'

// 单段高度与停靠档位共用比例、像素及上提空间规则。
export const resolveHeight = (areaH : number, h : number, lift : boolean) : number => {
	if (h === 1 && lift) return Math.max(1, areaH - TOP_GAP)
	return h <= 1 ? Math.max(1, Math.round(areaH * h)) : Math.min(Math.max(1, areaH - TOP_GAP), h)
}

// 贴底形态的高度（px）：height 比例按扣掉底部让位后的内容区算；默认、像素、自动高度都不超过「再扣掉顶部留白」
export const stackHeight = (win : SheetWindow, input : SheetLayoutInput, bottomInset : number) : number => {
	const areaH = Math.max(1, win.areaH - bottomInset)
	const full = Math.max(1, areaH - TOP_GAP)
	if (input.auto) {
		return !Number.isFinite(input.naturalH) || input.naturalH < 0 ? full : Math.max(1, Math.min(full, input.naturalH))
	}
	if (input.anchorHeight != null) return input.anchorHeight
	const h = input.props.height
	if (h == null || !Number.isFinite(h) || h <= 0) {
		return full
	}
	return resolveHeight(areaH, h, input.props.liftEnabled === true)
}

// 贴底形态的几何：面板底边停在内容区底之上 bottomInset 处；关闭位由各组件决定
export const stackGeometry = (win : SheetWindow, input : SheetLayoutInput, bottomInset : number) : SheetGeometry => {
	const areaH = Math.max(1, win.areaH - bottomInset)
	const height = input.stackTop == null
		? stackHeight(win, input, bottomInset)
		: Math.max(1, Math.min(areaH, win.areaTop + areaH - input.stackTop))
	const top = win.areaTop + (areaH - height)
	const closedH = Math.max(0, Math.min(input.closedH, height - 1))
	return {
		top,
		height,
		closedH,
		yClosed : height - closedH
	}
}


export const drawerForm : SheetForm = {
	centered : false,
	peek : false,
	cardWidth : 0,
	layout : (win, input) => stackGeometry(win, input, 0),
	style : () => ({ left: '0px', right: '0px' }),
	cls : () => '',
	radii : () => null,
	corner : () => null
}
