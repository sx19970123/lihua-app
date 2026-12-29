import type { SheetWindow } from '../core/sheet-window'

// 宽度跟随设备短边，分屏只判断当前窗口能否容纳对应档位。
export const PANEL_WIDTH = { sm: 420, md: 500, lg: 578 }

export function widePanelTier(win : SheetWindow) : keyof typeof PANEL_WIDTH {
	const short = Math.min(win.screenW, win.screenH)
	return short >= 1000 ? 'lg' : short >= 780 ? 'md' : 'sm'
}
