// 抽屉：贴底、占满宽度；默认高度给顶部留白
import { MAX_LIFT, TOP_GAP } from './sheet-form'
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import type { SheetProps } from '../sheet-context'

// 贴底形态的高度（px）：height 比例按扣掉底部让位后的内容区算；默认、像素、自动高度都不超过「再扣掉顶部留白」
export const stackHeight = (win : SheetWindow, input : SheetLayoutInput, bottomInset : number) : number => {
	const areaH = Math.max(1, win.areaH - bottomInset)
	const full = Math.max(1, areaH - TOP_GAP)
	if (input.auto) {
		return !Number.isFinite(input.naturalH) || input.naturalH < 0 ? full : Math.max(1, Math.min(full, input.naturalH))
	}
	const h = input.props.height
	if (h == null || !Number.isFinite(h) || h <= 0) {
		return full
	}
	if (h === 1 && input.props.liftEnabled === true) {
		return Math.max(1, areaH - MAX_LIFT)
	}
	return h <= 1 ? Math.max(1, Math.round(areaH * h)) : Math.min(full, h)
}

// 贴底形态的几何：面板底边停在内容区底之上 bottomInset 处；peek=关闭位露出头部
export const stackGeometry = (win : SheetWindow, input : SheetLayoutInput, bottomInset : number, peek : boolean) : SheetGeometry => {
	const areaH = Math.max(1, win.areaH - bottomInset)
	const height = input.stackTop == null
		? stackHeight(win, input, bottomInset)
		: Math.max(1, Math.min(areaH, win.areaTop + areaH - input.stackTop))
	const top = win.areaTop + (areaH - height)
	const closedH = peek ? Math.max(0, Math.min(input.headH, height - 1)) : 0
	return {
		top,
		height,
		closedH,
		yClosed : height - closedH
	}
}

export const drawerForm : SheetForm = {
	name : 'drawer',
	centered : false,
	peek : false,
	autoHeight : true,
	cardWidth : (_props : SheetProps) : number => {
		return 0
	},
	enterCap : false,
	layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
		return stackGeometry(win, input, 0, false)
	},
	style : (_win : SheetWindow, _props : SheetProps) => {
		return { left: '0px', right: '0px' }
	},
	cls : (_customCorners : boolean) : string => {
		return ''
	},
	radii : (_win : SheetWindow, _props : SheetProps) => {
		return null
	},
	corner : (_win : SheetWindow, _props : SheetProps) => {
		return null
	}
}
