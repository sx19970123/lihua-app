import { computed, onBeforeUnmount, shallowReactive, shallowRef, watch, type ComputedRef } from 'vue'
import type { MioCollapseFrame } from '@/components/mio-collapse/types'
import type { PopoverMenuHost } from '@/shared/mio/popover/menu'
import { MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import type { MioMenuOption } from '../types'
import type { MenuLayout, MenuRow } from './layout'

type Key = MioMenuOption['key']
type Section = {
	key: string
	rows: MenuRow[]
	height: number
	kind: 'plain' | 'loading' | 'result'
	animate: boolean
	maxRevealHeight?: number
}

/** 记录保留的选项来自哪一段，以及各个锚点后面待替换的加载行。null 表示列表开头。 */
function sectionSources(layout: MenuLayout, previous: Section[]) {
	const owners = new Map<Key, Section | undefined>()
	const loadingAfter = new Map<Key | null, Section>()
	if (!previous.length) return { owners, loadingAfter }
	for (const { option } of layout.cells) owners.set(option.key, undefined)
	let anchor: Key | null = null
	let retainedLoading = false
	for (const part of previous) {
		if (part.kind === 'loading') {
			const key = part.rows[0].cells[0].option.key
			// 换键时从上一个仍在列表里的选项接续，连续占位按原顺序串起。
			if (!owners.has(key)) {
				loadingAfter.set(anchor, part)
				anchor = key
				continue
			}
			retainedLoading = true
		}
		for (const row of part.rows) {
			for (const { option } of row.cells) {
				if (!owners.has(option.key)) continue
				owners.set(option.key, part)
				anchor = option.key
			}
		}
	}
	// 同键结果可以换序或排在一批新行中间，按新顺序找到这一批的起点。
	if (retainedLoading) {
		anchor = null
		for (const { option } of layout.cells) {
			const owner = owners.get(option.key)
			if (owner?.kind === 'loading' && !option.loading && !loadingAfter.has(anchor)) loadingAfter.set(anchor, owner)
			if (owner || option.loading) anchor = option.key
		}
	}
	return { owners, loadingAfter }
}

/** 以行作为最小裁切单位，连续结果复用同一个 Collapse，常驻行直接展示。 */
function sectionsOf(layout: MenuLayout, previous: Section[], active: ReadonlyMap<string, MioCollapseFrame>,
	nextKey: () => string): Section[] {
	const { rows, height } = layout
	if (!rows.length) return []
	if (!layout.loading && previous.every(part => part.kind === 'plain')) {
		return [{ key: rows[0].key, rows, height, kind: 'plain', animate: false }]
	}
	const { owners, loadingAfter } = sectionSources(layout, previous)
	const sections: Section[] = []
	const used = new Set<string>()
	let replacement = loadingAfter.get(null)
	for (const row of rows) {
		const first = row.cells[0].option
		// 横排整行共用裁切，换行或重排后原来的键未必仍在第一格。
		let owner = owners.get(first.key)
		for (let i = 1; !owner && i < row.cells.length; i++) owner = owners.get(row.cells[i].option.key)
		const last = sections[sections.length - 1]
		const source = owner ?? replacement
		// 连续占位同时返回时按顺序接续，多出的结果行留在最后一段。
		if (owner || first.loading) {
			const following = loadingAfter.get(row.cells[row.cells.length - 1].option.key)
			replacement = following ?? (!first.loading && owner?.kind === 'loading' ? owner : undefined)
		} else if (replacement) {
			const key = replacement.rows[0].cells[0].option.key
			if (!owners.has(key)) replacement = loadingAfter.get(key) ?? replacement
		}
		let kind: Section['kind'] = 'plain'
		let key = row.key
		if (first.loading) {
			kind = 'loading'
			key = owner?.kind === 'loading' ? owner.key : nextKey()
		} else if (source && source.kind !== 'plain' && (last?.key === source.key || !used.has(source.key))) {
			kind = 'result'
			key = source.key
		}
		if (last && (last.key === key || (kind === 'plain' && last.kind === 'plain'))) {
			last.rows.push(row)
			last.height += row.height
		} else {
			used.add(key)
			const animate = kind === 'result' && (source?.kind === 'loading' || active.has(key))
			sections.push({ key, rows: [row], height: row.height, kind, animate })
		}
	}
	return sections
}

/** Collapse 管理每段的展开，菜单只汇总实际占位，供弹层定位和滑选使用。 */
export function useMenuSections(model: ComputedRef<MenuLayout>, depth: ComputedRef<number>,
	host: PopoverMenuHost<MioMenuOption> | null, canReveal: () => boolean) {
	const sections = shallowRef<Section[]>([])
	const frames = shallowReactive(new Map<string, MioCollapseFrame>())
	const revealing = computed(() => frames.size > 0)
	const height = computed(() => currentHeight(model.value.height))
	let serial = 0

	/** 只遍历动画中的区段。先扣除完整行高，再加回实际占位，保留长列表的亚像素精度。 */
	function currentHeight(total: number) {
		if (!frames.size) return total
		let moving = 0
		for (const frame of frames.values()) {
			total -= frame.targetHeight
			moving += frame.height
		}
		return total + moving
	}

	watch([model, depth, canReveal], ([layout, level, reveal], [previous, previousLevel]) => {
		// 加载中保留占位，允许结果到达时同步开启动效。直出结果不再跟踪旧分段。
		const retain = level === previousLevel && (reveal || layout.loading > 0)
		const next = sectionsOf(layout, retain ? sections.value : [], frames, () => 'slot:' + ++serial)
		// 只揭示滚动窗口里的内容，避免长列表提前撑满面板，剩余动画在屏外播放。
		const limit = previous && next.some(part => part.animate)
			? host?.visibleMenuHeight?.(currentHeight(previous.height), layout.height) : undefined
		if (limit != null && layout.height > limit) {
			for (const part of next) {
				if (!part.animate) continue
				const room = limit - part.rows[0].cells[0].top
				if (room <= 0) break
				const visible = Math.max(MIO_ROW_HEIGHT, room)
				if (part.height > visible) part.maxRevealHeight = visible
			}
		}
		sections.value = next
		if (!frames.size) return
		const retained = new Set(next.map(part => part.key))
		for (const key of frames.keys()) if (!retained.has(key)) frames.delete(key)
	}, { immediate: true })

	/** 同高揭示只关心开始和结束。已移除的区段不能被迟到的更新重新激活。 */
	function onResizeFrame(key: string, frame: MioCollapseFrame) {
		if (frame.phase === 'end' || frame.phase === 'cancel') {
			frames.delete(key)
			return
		}
		const previous = frames.get(key)
		if (frame.phase === 'update' && !previous) return
		if (previous?.height !== frame.height || previous.targetHeight !== frame.targetHeight) frames.set(key, frame)
	}

	if (host) {
		let resize: ((height: number | null) => void) | undefined
		// 等本轮子组件提交首帧，再将各段合成一个面板高度。
		watch([height, () => model.value.height], ([value, target], [from, previous]) => {
			if (host.listHeight) host.listHeight.value = value
			if (target !== previous) {
				resize?.(null)
				resize = value !== target ? host.resizeMenu?.(from ?? value, target) : undefined
			}
			resize?.(value)
			if (value === target) resize = undefined
		}, { immediate: true, flush: 'post' })
		onBeforeUnmount(() => resize?.(null))
	}
	return { sections, height, revealing, onResizeFrame }
}
