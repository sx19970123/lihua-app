import type { SegmentedContext } from '../segmented-context'
import type { SegItem } from '../types'

/** 受控选择按父级的值定位，未绑定时按当前选项的值跨重排恢复。 */
export function createSegmentedSelection(ctx: SegmentedContext) {
	/** 未选中与空字符串值分开。 */
	function valueAt(i: number): string | null {
		return ctx.items.value[i]?.value ?? null
	}

	/** 按值映射原生回调和受控输入。 */
	function indexOfValue(value: string | null | undefined): number {
		return ctx.items.value.findIndex(item => item.value === value)
	}

	/** 绑定值暂时不存在时留空，未绑定才自动选择首个可用项。 */
	function resolve(previous?: string): number {
		if (ctx.props.modelValue != null) return indexOfValue(ctx.props.modelValue)
		const idx = indexOfValue(previous)
		if (idx >= 0 && !ctx.items.value[idx].disabled) return idx
		return ctx.items.value.findIndex(item => !item.disabled)
	}

	/** 固定段长下仅更新图文，内容定宽时还要重新找最宽项。 */
	function needsLayout(items: SegItem[], previous: SegItem[]) {
		if (!ctx.isBlock.value && !ctx.props.vertical) return true
		return items.length !== previous.length ||
			items.some((item, i) => item.value !== previous[i].value || item.disabled !== previous[i].disabled)
	}
	return { valueAt, indexOfValue, resolve, needsLayout }
}

export type SegmentedSelection = ReturnType<typeof createSegmentedSelection>
