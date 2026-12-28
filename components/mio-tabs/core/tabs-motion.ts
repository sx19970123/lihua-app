import { getCurrentInstance, onBeforeUnmount, ref, shallowRef, watch, type InjectionKey, type Ref } from 'vue'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import type { Motion, MotionExpression, MotionScene, MotionSceneBuilder, MotionValue } from '@/shared/mio/motion/types'
import type { TabCell } from './tabs-layout'
import { attachTabsPager, stretchLimit, TAB_MOVE, type TabsPagerLayout } from './tabs-pager'

type Read<T> = Readonly<Ref<T>>
type RegisterTitle = (value: string, node: UniElement) => () => void
export const TABS_TITLE: InjectionKey<RegisterTitle> = Symbol('mio-tabs-title')

export interface TabsInk {
	indices: Read<Map<string, number>>
	active: Read<string>
	inactive: Read<string>
	disabled: Read<boolean>
	blocked: Read<string>
	hidden: Read<boolean>
}

const MOVE_MS = TAB_MOVE.duration
const REBOUND_MS = 100

// 替换节点时，微信可能先释放样式，再把新引用交给模板。
function mounted(node: UniElement | null): node is UniElement {
	return typeof node?.style?.setProperty === 'function' && node.isConnected !== false
}

/** 一个实例只持有一组写入权。标题按稳定值登记，重排时不依赖 v-for 的 ref 次序。 */
export function createTabsMotion(fx: Motion, ink: TabsInk) {
	const instance = getCurrentInstance()
	const slotPage = ref<number | null>(null)
	const scroller = shallowRef<UniElement | null>(null)
	const markerElement = shallowRef<UniElement | null>(null)
	const titles = new Map<string, { node: UniElement, weight: MotionValue }>()
	const revision = ref(0)
	let page = -1
	function weightAt(key: string) {
		const index = ink.indices.value.get(key)
		return index == null ? 0 : Math.max(0, 1 - Math.abs(page - index))
	}
	const registerTitle: RegisterTitle = (value, node) => {
		titles.set(value, { node, weight: fx.value(weightAt(value)) })
		revision.value++
		return () => {
			const title = titles.get(value)
			if (title?.node !== node) return
			// 先解绑再取消，避免微信正在移除标题时又向这一组节点同步写样式。
			unbind()
			title.weight.stop()
			titles.delete(value)
			revision.value++
		}
	}

	// 点选只淡出上次选中的文字、淡入目标文字。跨多项时不点亮经过的标题。
	function highlight(p: number, animate: boolean) {
		page = p
		for (const [key, title] of titles) {
			const weight = weightAt(key)
			if (animate && !ink.disabled.value) to(title.weight, weight)
			else title.weight.set(weight)
		}
	}

	let browsing: Read<number> | null = null
	const left = fx.value(0)
	const center = fx.value(0)
	const width = fx.value(0)
	const basis = fx.value(1)
	const elapsed = fx.value(0)
	const stretch = fx.value(0)
	const rebound = fx.value(0)
	let scene: MotionScene | null = null
	let linked: ReturnType<typeof attachTabsPager> | undefined

	function unbind() {
		linked?.dispose()
		linked = undefined
		scene?.dispose()
		scene = null
	}

	// 在 v-if 移除节点前释放场景，避免原生端把正常换型当作跟手目标意外卸载。
	function hideMarker() {
		if (!markerElement.value) return
		unbind()
		markerElement.value = null
	}

	function readScroll(consume: boolean) {
		const x = browsing?.value
		if (consume) browsing = null
		return x
	}

	function bindTitles(s: MotionSceneBuilder, position?: MotionExpression) {
		const indices = ink.indices.value
		const active = ink.active.value
		const inactive = ink.inactive.value
		for (const [key, { node, weight }] of titles) {
			if (!mounted(node)) continue
			const index = indices.get(key)
			if (ink.disabled.value || index == null) s.bind(node, { color: ink.blocked.value })
			else {
				const amount = position ? position.sub(index).abs().mul(-1).add(1) : weight
				s.bind(node, { color: s.mixColor(inactive, active, amount) })
			}
		}
	}

	// 节点、有效页序或色板改变才重建。点选、快速折返和轮播进度只更新运动值。
	function bind(layout: TabsPagerLayout | null) {
		unbind()
		const bar = scroller.value
		const marker = markerElement.value
		if (ink.hidden.value || !mounted(bar)) return
		if (layout && (layout.text || mounted(marker))) {
			const custom = instance?.slots.item ? (p: number | null) => { slotPage.value = p } : undefined
			linked = attachTabsPager(layout, bar, layout.text ? null : marker, bindTitles, readScroll, custom)
			return
		}
		// 手动滚动不经过场景。重绑前用视图的读数代替旧的自动居中指令。
		if (browsing) left.set(browsing.value)
		if (ink.disabled.value) highlight(page, false)
		scene = fx.scene(s => {
			s.bind(bar, { scrollLeft: left })
			if (mounted(marker)) {
				// 以中心为缩放原点。伸展在移动结束时归零，余下的回弹只改变横坐标。
				const remaining = elapsed.map([0, MOVE_MS], [1, 0])
				const t = remaining.mul(remaining)
				const extra = stretch.mul(t).mul(t.mul(-1).add(1)).mul(4)
				const u = elapsed.map([MOVE_MS, MOVE_MS + REBOUND_MS], [0, 1])
				const rest = u.mul(-1).add(1)
				const kick = rebound.mul(4).mul(u).mul(rest).mul(rest)
				s.bind(marker, { x: center.add(kick).sub(basis.mul(.5)), scaleX: width.add(extra).div(basis) })
			}
			bindTitles(s)
		})
	}
	function observe(layout: Read<TabsPagerLayout | null>) {
		watch([layout, scroller, markerElement, revision, ink.indices, ink.active, ink.inactive, ink.blocked, ink.disabled, ink.hidden],
			() => bind(layout.value), { flush: 'post' })
	}

	function place(p: number, cell: TabCell | null, base: number, offset?: number) {
		linked?.basis.set(Math.max(1, base))
		batchValues(fx, () => {
			elapsed.set(0)
			highlight(p, false)
			center.set(cell?.center ?? 0)
			width.set(cell?.width ?? 0)
			basis.set(Math.max(1, base))
			if (offset != null) {
				browsing = null
				left.set(offset)
			}
		})
	}

	function to(value: MotionValue, target: number) {
		if (value.value === target) value.set(target)
		else value.to(target, TAB_MOVE)
	}

	function hold(actual: Read<number>) {
		browsing = actual
		linked?.hold(actual.value)
		left.stop()
	}

	function scroll(offset: number, actual: number) {
		batchValues(fx, () => {
			if (browsing || left.target == null) left.set(actual)
			browsing = null
			to(left, offset)
		})
	}

	function select(p: number, cell: TabCell, base: number, offset: number, actual: number) {
		batchValues(fx, () => {
			// stop 先按最近提交的原生帧校准整组。折返时把尚未消退的伸展和回弹并入新起点。
			elapsed.stop()
			const ms = elapsed.value
			const t = Math.max(0, 1 - ms / MOVE_MS) ** 2
			const u = Math.max(0, (ms - MOVE_MS) / REBOUND_MS)
			const start = center.value + rebound.value * 4 * u * (1 - u) ** 2
			const size = width.value + stretch.value * t * (1 - t) * 4
			const distance = cell.center - start
			highlight(p, true)
			scroll(offset, actual)
			basis.set(Math.max(1, base))
			elapsed.set(0)
			if (!mounted(markerElement.value)) {
				center.set(cell.center)
				width.set(cell.width)
				return
			}
			center.set(start)
			width.set(size)
			to(center, cell.center)
			to(width, cell.width)
			const kick = Math.sign(distance) * Math.min(1.5, Math.abs(distance) * .018)
			stretch.set(stretchLimit(distance, cell.width))
			rebound.set(kick)
			if (distance !== 0) {
				const duration = MOVE_MS + (Math.abs(kick) >= .25 ? REBOUND_MS : 0)
				elapsed.to(duration, { duration, ease: 'linear' })
			}
		})
	}

	onBeforeUnmount(() => { unbind(); fx.dispose(); titles.clear() })
	return { scroller, markerElement, hideMarker, registerTitle, slotPage, left, place, select, hold, scroll, observe,
		get linked() { return linked }, get browsing() { return !!browsing } }
}
