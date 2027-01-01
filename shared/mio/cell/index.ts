import { ref, type ComputedRef, type InjectionKey } from 'vue'

export type CellFeedback = 'center' | 'fill' | 'hide' | 'keep'
export const CELL_FEEDBACK: InjectionKey<ComputedRef<CellFeedback>> = Symbol('mio-cell-feedback')

/** ListItem 和 Menu 共用的展开节奏，保留 Collapse 的弹簧手感，时长缩短到 80%。 */
export const CELL_REVEAL = { duration: 288, stiffness: 562.5, damping: 47.5 } as const

/** Android 普通按压走原生波纹，其他端默认居中融合。 */
export function defaultCellFeedback(): CellFeedback {
	// #ifdef APP-ANDROID
	return 'keep'
	// #endif
	// #ifndef APP-ANDROID
	return 'center'
	// #endif
}

/** 把半个逻辑像素对齐到完整物理像素。 */
export function cellDividerHeight(ratio = uni.getWindowInfo?.()?.pixelRatio || 1) {
	return Math.max(1, Math.round(0.5 * ratio)) / ratio
}

/** 普通行共用的高亮状态。滑选等已有命中模型的上层可以直接传可见行下标。 */
export function useCellHighlight() {
	const activeIndex = ref(-1)
	const activeClass = ref('')

	/** 旧行迟到的释放不能清掉新行。 */
	function highlight(index: number, colorClass: string) {
		if (!colorClass && activeIndex.value !== index) return
		activeClass.value = colorClass
		activeIndex.value = colorClass ? index : -1
	}
	return { activeIndex, activeClass, highlight }
}
