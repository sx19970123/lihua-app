// 几何编排：量窗口、问当前形态要几何、跟踪内容自然高度；不含任何形态细节
import type { SheetContext } from '../sheet-context'
import { createSheetWindow } from './sheet-window'

export type SheetLayout = {
	// 量窗口并定几何；每次打开前调用
	measure : () => void
	// 窗口变了才重量；返回是否重量。includeHeight=true 时只变窗口高也算（手机上不传：软键盘弹收也会改窗口高）
	syncToWindow : (includeHeight ?: boolean) => boolean
	// 按当前窗口与内容高度重定几何；几何有变时面板重新对位
	refresh : () => void
	// 关闭位的面板位移；全开的位移恒为 0
	yClosed : () => number
	// 同步已排版的面板实高（px），不会写回 CSS 高度
	setNatural : (h : number) => void
}

export const createSheetLayout = (ctx : SheetContext) : SheetLayout => {
	const win = ctx.win
	const reader = createSheetWindow(ctx)
	let naturalH = -1
	let yClosedValue = 1

	// 问当前形态要几何并写入共享状态；返回几何是否有变
	const apply = () : boolean => {
		const w = win.value
		if (w == null) {
			return false
		}
		const anchorsChanged = ctx.anchors.layout(w.areaH)
		const g = ctx.form.value.layout(w, {
			anchorHeight : ctx.anchors.height,
			props : ctx.props,
			auto : ctx.autoFit.value,
			naturalH,
			stackTop : ctx.stackTop.value,
			headH : ctx.headH
		})
		const changed = anchorsChanged || g.top != ctx.panelTop.value || g.height != ctx.panelH.value || g.closedH != ctx.closedH
		ctx.panelTop.value = g.top
		ctx.panelH.value = g.height
		ctx.closedH = g.closedH
		yClosedValue = g.yClosed
		return changed
	}

	const measure = () => {
		// 露头面板已在屏幕上，保留它的实际行程，避免重新量窗时把露头推到屏幕外。
		if (!ctx.shown.value) naturalH = -1
		win.value = reader.read()
		apply()
	}

	const syncToWindow = (includeHeight : boolean = false) : boolean => {
		const w = reader.read()
		if (win.value != null) {
			const prev = win.value!
			if (reader.same(prev, w) && !(includeHeight && prev.height != w.height)) {
				return false
			}
		}
		win.value = w
		apply()
		return true
	}

	const refresh = () => {
		if (apply()) {
			ctx.motion.realign()
		}
	}

	return {
		measure,
		syncToWindow,
		refresh,
		yClosed : () => yClosedValue,
		setNatural : (h : number) => {
			naturalH = h
		}
	}
}
