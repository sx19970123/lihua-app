import { computed, provide, type ComputedRef, type InjectionKey } from 'vue'
import { useCellGroup } from '@/shared/mio/cell/group'
import type { ListLine } from '@/shared/mio/list-context'

/** 视口只持有一个组，按原数组下标连接相邻单元，窗口裁掉首尾时仍保留真实边界。 */
function createVirtualCells() {
	const { thickness, feedback, highlight } = useCellGroup()
	let held: ListLine | undefined

	/** 同步释放旧行，回收较晚的单元不能清掉新行的高亮。 */
	function paint(line: ListLine, color: string) {
		if (!color && held !== line) return
		held = color ? line : undefined
		// 下边界只由下一单元消费，按住末行时追加数据也能立即衔接。
		highlight(held?.index ?? -1, color)
	}

	return { thickness: thickness.value + 'px', feedback, paint }
}

export const VIRTUAL_CELLS: InjectionKey<ComputedRef<ReturnType<typeof createVirtualCells> | null>> = Symbol('mio-virtual-cells')

/** 普通插槽不创建虚拟组，切出虚拟模式后释放旧窗口的状态。 */
export function provideVirtualCells(virtual: ComputedRef<boolean>) {
	const cells = computed(() => virtual.value ? createVirtualCells() : null)
	provide(VIRTUAL_CELLS, cells)
	return cells
}
