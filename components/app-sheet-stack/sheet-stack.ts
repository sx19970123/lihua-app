import { computed, shallowRef } from 'vue'
import type { Ref } from 'vue'

export const SHEET_STACK_KEY = 'app-sheet-stack'

export type SheetStackEntry = {
	progress : Ref<number>
	leaving : Ref<boolean>
	panelTop : Ref<number>
	overlay : () => boolean
	dismiss : () => void
}

export const createSheetStack = (edgeOffset : () => number) => {
	const entries = shallowRef<SheetStackEntry[]>([])
	// 退场层继续参与绘制，新的触摸交给最上方仍可操作的面板。
	const touchTop = computed<SheetStackEntry | null>(() => {
		const panels = entries.value
		for (let index = panels.length - 1; index >= 0; index--) {
			if (!panels[index].leaving.value) return panels[index]
		}
		return null
	})
	// 任一请求遮罩的面板可见时保留背景，叠开时透明度不累加。
	const maskProgress = computed<number>(() => {
		let progress = 0
		for (const entry of entries.value) {
			if (entry.overlay()) {
				progress = Math.max(progress, entry.progress.value)
			}
		}
		return progress
	})
	const add = (entry : SheetStackEntry) => {
		if (!entries.value.includes(entry)) {
			entries.value = [...entries.value, entry]
		}
	}
	const remove = (entry : SheetStackEntry) => {
		entries.value = entries.value.filter(item => item !== entry)
	}
	const dismissTop = () : boolean => {
		const top = entries.value[entries.value.length - 1]
		if (top == null) {
			return false
		}
		top.dismiss()
		return true
	}
	const onBack = () : boolean => {
		const top = entries.value[entries.value.length - 1]
		return top != null && top.overlay() && dismissTop()
	}
	return { entries, touchTop, edgeOffset, maskProgress, add, remove, dismissTop, onBack }
}

export type SheetStack = ReturnType<typeof createSheetStack>
