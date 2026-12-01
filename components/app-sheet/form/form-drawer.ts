// 抽屉：贴底、占满宽度；默认高度给顶部留白，拖到展开位即停、不许上提
import { DRAG_MAX, TOP_GAP } from './sheet-form'
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'

// 贴底形态的高度（px）：height 比例按扣掉底部让位后的内容区算；默认、像素、自动高度都不超过「再扣掉顶部留白」
export const stackHeight = (win : SheetWindow, input : SheetLayoutInput, bottomInset : number) : number => {
	const areaH = Math.max(1, win.areaH - bottomInset)
	const full = Math.max(1, areaH - TOP_GAP)
	if (input.auto) {
		return input.naturalH < 0 ? full : Math.max(1, Math.min(full, input.naturalH))
	}
	const h = input.props.height
	if (h == null || h <= 0) {
		return full
	}
	return h <= 1 ? Math.round(areaH * h) : Math.min(full, h)
}

// 贴底形态的几何：面板底边停在内容区底之上 bottomInset 处。lift=允许上提越界（room）：露头与卡片有，抽屉拖到展开位即停
export const stackGeometry = (win : SheetWindow, input : SheetLayoutInput, bottomInset : number, peek : boolean, lift : boolean) : SheetGeometry => {
	const areaH = Math.max(1, win.areaH - bottomInset)
	const height = stackHeight(win, input, bottomInset)
	const top = win.areaTop + (areaH - height)
	const closedH = peek ? Math.max(0, Math.min(input.headH, height - 1)) : 0
	return {
		top,
		height,
		closedH,
		yClosed : height - closedH,
		room : lift ? Math.min(DRAG_MAX, Math.max(0, top - win.areaTop)) : 0
	}
}

export const drawerForm : SheetForm = {
	name : 'drawer',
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
		return stackGeometry(win, input, 0, false, false)
	},
	style : (_win : SheetWindow, _props : any) : any => {
		return { left: '0px', right: '0px' }
	},
	cls : (_nativeCorner : boolean) : string => {
		return ''
	},
	radii : (_win : SheetWindow, _props : any) : any => {
		return null
	},
	corner : (_win : SheetWindow, _props : any) : any => {
		return null
	}
}
