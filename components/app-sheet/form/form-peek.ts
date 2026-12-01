// 露头：同抽屉，关闭位常驻露出头部；面板浮在页面上，带阴影与细线
import { DRAG_MAX } from './sheet-form'
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import { stackGeometry } from './form-drawer'

export const peekForm : SheetForm = {
	name : 'peek',
	centered : false,
	peek : true,
	autoHeight : true,
	reserve : DRAG_MAX,
	dragMax : DRAG_MAX,
	cardWidth : (_props : any) : number => {
		return 0
	},
	enterCap : false,
	layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
		return stackGeometry(win, input, 0, true, true)
	},
	style : (_win : SheetWindow, _props : any) : any => {
		return { left: '0px', right: '0px' }
	},
	cls : (_nativeCorner : boolean) : string => {
		return 'app-sheet-panel-float'
	},
	radii : (_win : SheetWindow, _props : any) : any => {
		return null
	},
	corner : (_win : SheetWindow, _props : any) : any => {
		return null
	}
}
