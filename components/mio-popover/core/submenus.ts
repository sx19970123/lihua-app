import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { MioMenuOption } from '@/components/mio-menu/types'
import type { MenuBranch, PopoverMenuHost } from '@/shared/mio/popover/menu'
import { readElementRect, validBox } from '@/utils/mio/components/measure'
import { MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import type { createPopoverContext } from '../popover-context'
import type { Placement } from './popover-layout'
import { menuGeometry } from './preview-presentation'
import { placeSubmenu, submenuRange } from './submenu-layout'

type Branch = MenuBranch<MioMenuOption>
type Level = { id: number, branch: Branch, panel: ComputedRef<SubmenuPanel | null> }
type SubmenuPanel = {
	id: number, option: MioMenuOption, plan: Placement, opacity: Ref<number>, listHeight: Ref<number | null>
	visibleMenuHeight: () => number | undefined
	presentation: Branch['presentation']
}
export const SUBMENU_PANELS = 'mio-submenu-panels'
export type SubmenuLookup = (id: number) => SubmenuPanel | null

/** 每次只添加一个兄弟面板。底层保留原节点和滚动状态，打开新层时不重建整棵菜单树。 */
export function createSubmenus(ctx: ReturnType<typeof createPopoverContext>) {
	const stack = shallowRef<Level[]>([])
	// 同步监听会在出栈时立即重算，退场目标必须始终是发起返回时的那一层。
	const returningId = ref<number | null>(null)
	let nextId = 0
	let pending: Branch | null = null
	let deadline: ReturnType<typeof setTimeout> | null = null

	/** 各层沿用根面板的可用区间，返回行始终占据列表上方的一行。 */
	function visibleMenuHeight() {
		const root = ctx.placement.value
		const bounds = ctx.bounds.value
		if (!root || !bounds) return
		const { top, bottom } = submenuRange(bounds.area, root)
		return bottom - top - MIO_ROW_HEIGHT
	}

	/** 每层只依赖父层的定位，避免子列表的换行宽度反过来依赖整栈的布局。 */
	function createLevel(branch: Branch, previous: Level | undefined, inset: number): Level {
		const id = ++nextId
		// 每层只驱动直接父菜单的遮罩。重排时保留当前进度，动画帧不参与定位。
		const opacity = ref(0)
		const listHeight = ref<number | null>(null)
		const panel = computed(() => {
			const root = ctx.placement.value
			const bounds = ctx.bounds.value
			const parent = previous == null ? root : previous.panel.value?.plan
			if (root == null || bounds == null || parent == null) return null
			const entry = branch.entry()
			if (entry == null) return null
			const rowTop = parent.top + inset + entry.top
			// 首帧按选项预排版，挂载后跟随列表逐帧更新，返回行不参与过渡。
			const height = MIO_ROW_HEIGHT + (listHeight.value ?? branch.height(entry.option, root.width))
			const plan = placeSubmenu(bounds.area, root, rowTop, height)
			return { id, option: entry.option, plan, opacity, listHeight, visibleMenuHeight, presentation: branch.presentation }
		})
		return { id, branch, panel }
	}

	/** 层号在同一宿主内不复用，旧组件退场时读不到新层的业务数据。 */
	const lookup: SubmenuLookup = id => stack.value.find(level => level.id === id)?.panel.value ?? null

	// 宿主插槽会重建 options。宿主只观察层号，选项和位置由对应子面板订阅。
	const ids = computed(() => stack.value.map(level => level.id))
	const covered = computed(() => stack.value.length > 0)

	/** 清除未完成的定位，迟到的结果不能打开另一张卡片的菜单。 */
	function cancelPending() {
		pending = null
		if (deadline != null) clearTimeout(deadline)
		deadline = null
	}

	/** 保留面板内的实际列表偏移，包含滚动距离、返回行和业务容器留白。 */
	function position(branch: Branch) {
		const element = branch.element()
		const depth = stack.value.length
		const previous = stack.value[depth - 1]

		/** 列表量测用窗口坐标，父面板的原点还需包含固定层偏移。 */
		function parentTop() {
			const parent = previous == null ? ctx.placement.value : previous.panel.value?.plan
			const bounds = ctx.bounds.value
			return parent == null || bounds == null ? null : bounds.top + parent.top
		}

		/** 触发项失效时忽略此次打开，未读到列表时仍能从父面板展开。 */
		function finish(inset = depth === 0 ? 0 : MIO_ROW_HEIGHT) {
			if (pending !== branch) return
			cancelPending()
			if (parentTop() == null || branch.element() !== element ||
				ctx.phase.value !== 'open' || depth !== stack.value.length) return
			const entry = branch.entry()
			if (entry == null) return
			stack.value = [...stack.value, createLevel(branch, previous, inset)]
			// 只在确实进入时通知一次，数据替换和重新定位都不重复触发请求。
			stack.value[0].branch.expand(entry.option)
		}

		/** 跨过父层重排的量测不可混用新旧坐标。等布局提交后最多补测一次，共用原超时。 */
		async function measure() {
			for (let pass = 0; pass < 2; pass++) {
				if (pass > 0) await nextTick()
				if (pending !== branch) return
				const top = parentTop()
				if (top == null || branch.element() !== element) break
				const box = await readElementRect(element)
				if (pending !== branch) return
				if (!validBox(box)) break
				if (top === parentTop()) return finish(box.top - top)
			}
			finish()
		}
		deadline = setTimeout(finish, 160)
		void measure()
	}

	/** 首指可在长按入场中松开，等父面板落定再取未缩放的坐标。 */
	function open(branch: Branch) {
		if (pending != null || returningId.value != null || (ctx.phase.value !== 'open' && ctx.phase.value !== 'entering')) return
		pending = branch
		if (ctx.phase.value === 'open') position(branch)
	}

	/** 整个弹层关闭时所有子面板一起退场，逐级返回时只收起指定面板。 */
	function isLeaving(id: number) {
		return ctx.phase.value === 'leaving' || returningId.value === id
	}

	/** 子菜单返回和整层退出分开，退场动画结束后再释放面板。 */
	function back() {
		if (returningId.value != null) return
		cancelPending()
		const top = stack.value[stack.value.length - 1]
		if (top == null) ctx.visibility.close()
		else if (ctx.phase.value === 'open') returningId.value = top.id
	}

	/** 只接受当前最上层的退场回调。 */
	function returned(id: number) {
		if (returningId.value !== id || stack.value[stack.value.length - 1]?.id !== id) return
		stack.value = stack.value.slice(0, -1)
		returningId.value = null
	}

	/** 始终从根菜单上报一次，发出事件后才退场，避免异步组件事件晚于卸载。 */
	function choose(option: MioMenuOption, notify: (item: MioMenuOption) => void) {
		if (returningId.value != null || (ctx.phase.value !== 'open' && ctx.phase.value !== 'entering')) return
		cancelPending()
		const deliver = stack.value[0]?.branch.select ?? notify
		// 选中回调可以同步关掉当前面板，并在同一个宿主上打开下一项。
		const close = option.closeOnSelect === false ? undefined : ctx.visibility.slotClose.value
		deliver(option)
		close?.()
	}

	/** 关闭后丢弃所有业务引用和未完成的分支请求。 */
	function reset() {
		cancelPending()
		if (stack.value.length) stack.value = []
		returningId.value = null
	}

	watch(() => stack.value.findIndex(level => level.panel.value == null), count => {
		if (count >= 0) {
			cancelPending()
			stack.value = stack.value.slice(0, count)
			returningId.value = null
		}
	})
	watch(ctx.phase, phase => {
		if (phase === 'open' && pending != null) position(pending)
		if (phase === 'leaving') cancelPending()
		if (phase === 'hidden' || phase === 'entering') reset()
	}, { flush: 'sync' })
	onBeforeUnmount(reset)

	const host: PopoverMenuHost<MioMenuOption> = {
		rendered: ctx.rendered, leaving: computed(() => ctx.phase.value === 'leaving'),
		widthLimit: ctx.widthLimit, geometry: menuGeometry(ctx.placement), open, choose,
		visibleMenuHeight: ctx.visibility.visibleMenuHeight, resizeMenu: ctx.visibility.resizeMenu,
		reserve() {
			ctx.branches.value++
			return () => { ctx.branches.value-- }
		}
	}
	return { host, lookup, ids, covered, isLeaving, back, returned }
}
