// 露头：同抽屉，关闭位常驻露出头部；面板浮在页面上，带阴影与细线
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import type { SheetProps } from '../sheet-context'
import { stackGeometry } from './form-drawer'

export const peekForm : SheetForm = {
	name : 'peek',
	centered : false,
	peek : true,
	autoHeight : true,
	cardWidth : (_props : SheetProps) : number => {
		return 0
	},
	enterCap : false,
	layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
		return stackGeometry(win, input, 0, true)
	},
	style : (_win : SheetWindow, _props : SheetProps) => {
		return { left: '0px', right: '0px' }
	},
	cls : (_customCorners : boolean) : string => {
		return 'mio-sheet-panel-float'
	},
	radii : (_win : SheetWindow, _props : SheetProps) => {
		return null
	},
	corner : (_win : SheetWindow, _props : SheetProps) => {
		return null
	}
}
