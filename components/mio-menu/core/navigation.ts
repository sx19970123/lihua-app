import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { MenuBranch, PopoverMenuHost } from '@/shared/mio/popover/menu'
import type { MioMenuOption, MioMenuProps } from '../types'
import { layoutMenu, menuHeight, type MenuLayout } from './layout'

type MenuPage = { layout: MenuLayout, parent: MioMenuOption | null, depth: number }

/** 在当前一级按稳定键找回入口，列表替换时保留能继续使用的路径。 */
function branchAt(layout: ReturnType<typeof layoutMenu>, key: MioMenuOption['key']) {
	const cell = layout.cells.find(item => item.option.key === key)
	return cell?.branch && !cell.option.disabled ? cell : null
}

/** 独立使用时就地进入下一页，弹层中将子面板的内容和定位信息交给宿主。 */
export function createMenuNavigation(props: MioMenuProps, list: Ref<UniElement | null>,
	width: ComputedRef<number>, host: PopoverMenuHost<MioMenuOption> | null,
	select: (item: MioMenuOption) => void, expand: (item: MioMenuOption) => void,
	presentation: MenuBranch<MioMenuOption>['presentation']) {
	const path = ref<MioMenuOption['key'][]>([])
	let displayed: MenuPage | undefined
	const current = computed<MenuPage>(() => {
		if (host?.leaving?.value && displayed != null) return displayed
		let layout = layoutMenu(host != null && !host.rendered.value ? [] : props.options, width.value)
		let parent: MioMenuOption | null = null
		let depth = 0
		for (const key of path.value) {
			const entry = branchAt(layout, key)
			if (entry == null || entry.option.children == null) break
			parent = entry.option
			layout = layoutMenu(entry.option.children, width.value)
			depth++
		}
		return { layout, parent, depth }
	})
	// 手势会在渲染前同步读到新选项。退场只复用已提交的布局，避免清空或换源时闪烁。
	if (host?.leaving) watch(current, page => { displayed = page }, { immediate: true, flush: 'post' })
	const model = computed(() => current.value.layout)
	const parent = computed(() => current.value.parent)
	const depth = computed(() => current.value.depth)
	if (host == null) {
		watch(depth, value => {
			if (value < path.value.length) path.value = path.value.slice(0, value)
		})
	} else if (host.reserve != null) {
		watch(() => model.value.branches, (branches, _, cleanup) => {
			if (branches && host.reserve != null) cleanup(host.reserve())
		}, { immediate: true })
	}

	/** 独立菜单返回上一级。 */
	function back() {
		path.value = path.value.slice(0, -1)
	}

	/** 导航入口只改变层级，普通操作先通知业务，再根据选项关闭弹层。 */
	function activate(index: number) {
		const cell = model.value.cells[index]
		if (cell == null || cell.option.disabled) return
		const option = cell.option
		if (!cell.branch) {
			if (host == null) select(option)
			else host.choose(option, select)
			return
		}
		if (host == null) {
			path.value = [...path.value, option.key]
			expand(option)
			return
		}
		const key = option.key
		// 父菜单变化时按键找回入口，子面板逐帧更新高度时直接复用。
		const entry = computed(() => list.value == null ? null : branchAt(model.value, key))
		host.open({
			element: () => list.value, entry: () => entry.value, select, expand, presentation,
			height: (option, width) => menuHeight(option.children ?? [], width)
		})
	}

	return { model, parent, depth, back, activate }
}
