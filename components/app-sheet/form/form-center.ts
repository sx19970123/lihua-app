// 居中：平板或宽窗口上的唯一形态，面板在窗口里上下左右居中、固定尺寸；分大号与小号，窗口放不下时收缩
import { CENTER_HEIGHT, CENTER_SMALL_HEIGHT, CENTER_SMALL_WIDTH, CENTER_WIDTH, DRAG_MAX } from './sheet-form'
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import { STD_RADIUS } from '@/utils/tokens-std'

// 卡片宽度（px）：小号按大号的比例缩放
const widthOf = (props : any, small : boolean) : number => {
	const large = Math.max(1, props.padWidth ?? CENTER_WIDTH)
	return small ? Math.max(1, Math.round(large * CENTER_SMALL_WIDTH / CENTER_WIDTH)) : large
}

// 居中形态：small=小号（手机上的卡片形态切到居中时用）
export const createCenterForm = (small : boolean) : SheetForm => {
	const sizeH = small ? CENTER_SMALL_HEIGHT : CENTER_HEIGHT
	return {
		name : small ? 'center-small' : 'center',
		peek : false,
		autoHeight : false,
		reserve : 0,
		dragMax : DRAG_MAX,
		cardWidth : (props : any) : number => {
			return widthOf(props, small)
		},
		enterCap : true,
		layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
			const inset = Math.max(0, input.props.inset ?? 8)
			const height = Math.max(1, Math.min(sizeH, win.areaH - inset * 2))
			// 窗口里上下居中，越出可居中的范围时贴范围上沿
			const at = Math.min(win.centerHi - inset - height, Math.max(win.centerLo + inset, Math.round((win.centerH - height) / 2)))
			const top = at - win.origin
			return {
				top,
				height,
				closedH : 0,
				yClosed : win.areaTop + win.areaH - top,
				room : Math.min(DRAG_MAX, Math.max(0, top - win.areaTop))
			}
		},
		style : (win : SheetWindow, props : any) : any => {
			// 左右边距：卡片宽度之外的宽度两侧平分（取整）
			const side = Math.max(0, Math.floor((win.width - widthOf(props, small)) / 2)) + 'px'
			return { left: side, right: side }
		},
		cls : (nativeCorner : boolean) : string => {
			return nativeCorner ? 'app-sheet-panel-native' : 'app-sheet-panel-card'
		},
		// 四角同半径：传了 radius 用传的，没传取主圆角
		radii : (_win : SheetWindow, props : any) : { top : number, bottom : number } => {
			const given = Math.max(0, props.radius ?? 0)
			const r = given > 0 ? given : STD_RADIUS
			return { top: r, bottom: r }
		},
		// 圆角小，样式表圆角足够，不用原生曲率
		corner : (_win : SheetWindow, _props : any) : any => {
			return null
		}
	}
}
