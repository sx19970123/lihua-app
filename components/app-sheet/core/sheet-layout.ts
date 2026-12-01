// 几何编排：量窗口、问当前形态要几何、跟踪内容自然高度；不含任何形态细节
import { shallowRef } from 'vue'
import type { Ref } from 'vue'
import type { SheetContext } from '../sheet-context'
import { createSheetWindow } from './sheet-window'
import type { SheetWindow } from './sheet-window'

export type SheetLayout = {
	// 最近一次量到的窗口；还没量过为 null
	win : Ref<SheetWindow | null>
	// 量窗口并定几何；每次打开前调用
	measure : () => void
	// 窗口变了才重量；返回是否重量。includeHeight=true 时只变窗口高也算（手机上不传：软键盘弹收也会改窗口高）
	syncToWindow : (includeHeight ?: boolean) => boolean
	// 按当前窗口与内容高度重定几何；几何有变时面板重新对位
	refresh : () => void
	// 关闭位的面板位移；全开的位移恒为 0
	yClosed : () => number
	// 上提阻尼的渐近幅度（px）
	room : () => number
	// 内容自然高度（px，含底部安全区）：自动高度按它定高度；-1=还没量到
	setNatural : (h : number) => void
}

export const createSheetLayout = (ctx : SheetContext) : SheetLayout => {
	const win = shallowRef<SheetWindow | null>(null)
	const reader = createSheetWindow(ctx)
	let naturalH = -1
	let yClosedValue = 1
	let roomValue = 0

	// 问当前形态要几何并写入共享状态；返回几何是否有变
	const apply = () : boolean => {
		const w = win.value
		if (w == null) {
			return false
		}
		const g = ctx.form.value.layout(w, {
			props : ctx.props,
			auto : ctx.autoFit.value,
			naturalH,
			headH : ctx.headH
		})
		const changed = g.top != ctx.panelTop.value || g.height != ctx.panelH.value || g.closedH != ctx.closedH
		ctx.panelTop.value = g.top
		ctx.panelH.value = g.height
		ctx.closedH = g.closedH
		yClosedValue = g.yClosed
		roomValue = g.room
		return changed
	}

	const measure = () => {
		win.value = reader.read()
		reader.accept()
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
		reader.accept()
		apply()
		return true
	}

	const refresh = () => {
		if (apply()) {
			ctx.motion.realign()
		}
	}

	return {
		win,
		measure,
		syncToWindow,
		refresh,
		yClosed : () => yClosedValue,
		room : () => roomValue,
		setNatural : (h : number) => {
			naturalH = h
		}
	}
}
