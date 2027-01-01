import { computed, shallowReactive } from 'vue'
import { cellDividerHeight, defaultCellFeedback, type CellFeedback } from './index'

type CellEdgeFeedback = { track: string, line: string, style?: Record<string, string> }

interface GroupOptions {
	mode?: CellFeedback
	thickness?: number
	dividers?: readonly (boolean | number)[]
}

/** 网格和虚拟窗口共用同一组反馈。第 i 条边界位于数据行 i 与 i + 1 之间。 */
export function useCellGroup(props: GroupOptions = {}) {
	const mode = computed(() => props.mode ?? defaultCellFeedback())
	const ratio = computed(() => uni.getWindowInfo?.()?.pixelRatio || 1)
	const thickness = computed(() => props.thickness ?? cellDividerHeight(ratio.value))

	const feedback = shallowReactive<Partial<Record<number, CellEdgeFeedback>>>({})

	/** Web 的小数高度可能被取整到整个 CSS 像素，用硬边遮罩从内容侧精确截取。 */
	function partStyle(above: boolean, height: number) {
		const style: Record<string, string> = { height: height + 'px' }
		style[above ? 'bottom' : 'top'] = '0px'
		// #ifdef WEB
		if (height > 0 && height < 1) {
			const direction = above ? 'top' : 'bottom'
			const mask = 'linear-gradient(to ' + direction + ', black ' + height + 'px, transparent ' + height + 'px)'
			style.height = '1px'
			style.maskImage = mask
			style.webkitMaskImage = mask
		}
		// #endif
		return style
	}

	// 两条轨道在同一位置切开。上边界填下段，下边界填上段，奇数时多出的像素分给上边界。
	const split = computed(() => {
		if (mode.value !== 'center' || !(thickness.value > 0)) return null
		const pixels = Math.round(thickness.value * ratio.value)
		const upper = Math.min(thickness.value, Math.ceil(pixels / 2) / ratio.value)
		return {
			above: partStyle(true, upper),
			below: partStyle(false, thickness.value - upper)
		}
	})

	let previous = -1

	/** 只保留按住行两侧的反馈，换行或回收时撤销原来的两处。 */
	function highlight(index: number, color?: string, count = Infinity) {
		if (previous >= 0) {
			if (previous > 0) delete feedback[previous - 1]
			delete feedback[previous]
			previous = -1
		}
		if (mode.value === 'keep' || !Number.isInteger(index) || index < 0 || index >= count || !(thickness.value > 0)) return
		previous = index
		const fill = mode.value === 'hide' ? '' : color || 'mio-cell-active'
		for (let i = Math.max(0, index - 1); i <= Math.min(index, count - 2); i++) {
			if (props.dividers?.[i] === false) continue
			if (fill && split.value) {
				const style = i < index ? split.value.above : split.value.below
				feedback[i] = { track: '', line: 'mio-cell-part ' + fill, style }
			} else feedback[i] = { track: fill, line: 'mio-cell-line mio-cell-hidden' }
		}
	}

	return { mode, thickness, feedback, highlight }
}
