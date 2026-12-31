import { nextTick } from 'vue'
import type { Motion, MotionScene, MotionValue } from '@/shared/mio/motion/index'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import { EDGE_RELEASE_SPRING } from '@/shared/mio/motion/gesture/elastic'
import type { GroupContext } from '../avatar-group-context'
import { selectedPose, type Cell, type Layout } from './layout'
import { bindFocus, visibleRange, type FocusRow } from './focus'
import { planFold } from './fold'
import { HIDDEN_SCALE, planChange } from './reflow'

const handoff = { duration: 120, ease: 'ease-out' } as const

/** 按稳定身份查找节点。缺失、重复或尚未挂载时直接落位。 */
function elements(ctx: GroupContext, start = 0, end = ctx.rows.value.length, subset?: Cell[]) {
	const nodes = ctx.nodes.value ?? []
	const cells = subset ?? ctx.rows.value.slice(start, end)
	// 未发生重排时只读可见区附近的节点。发现顺序不同则回退到完整的身份映射。
	if (end <= nodes.length && cells.every((c, i) => c.member && typeof nodes[start + i]?.style?.setProperty === 'function' &&
		nodes[start + i].getAttribute?.('id') === ctx.nodeId(c))) return nodes.slice(start, end)
	const byId = new Map<string, UniElement>()
	for (const node of nodes) {
		// iOS Vapor 只通过 getAttribute 暴露模板 id，ref 的顺序也可能与列表不同。
		const id = node?.getAttribute?.('id')
		if (!id || byId.has(id)) return null
		byId.set(id, node)
	}
	const targets: UniElement[] = []
	for (const cell of cells) {
		const node = cell.member ? byId.get(ctx.nodeId(cell)) : ctx.control.value
		if (!node?.style?.setProperty) return null
		targets.push(node)
	}
	return targets
}

/** 收展、增删和聚焦互斥，共享一个 Motion 实例。 */
export function createAvatarGroupMotion(ctx: GroupContext, factory: () => Motion) {
	let fx: Motion | null = null
	let scene: MotionScene | null = null
	let cursor: MotionValue | null = null
	let focusIndex = 0
	let row: FocusRow | null = null
	let strength: MotionValue | null = null
	let counterVisible: MotionValue | null = null
	let tipWidth: MotionValue | null = null
	let progress: MotionValue | null = null
	let bound: { node: UniElement, id: string }[] = []
	let generation = 0

	/** 只清理本轮实际拿到的节点，避免把旧样式留给复用的成员。 */
	function stop(restore?: Layout) {
		generation++
		if (strength || cursor || row) batchValues(fx, () => {
			counterVisible?.set(1)
			strength?.set(0)
			cursor?.set(focusIndex)
			row?.scroll.stop()
		})
		row = null
		progress?.stop()
		scene?.dispose()
		if (restore && bound.length) {
			const kept = new Set(restore.cells.map(cell => cell.id))
			const targets = bound.filter(entry => kept.has(entry.id)).map(entry => entry.node)
			if (targets.length) fx?.set(targets, { x: 0, y: 0, scale: 1, opacity: 1 })
			if (ctx.fold.value && restore.expanded && ctx.arrow.value) fx?.set(ctx.arrow.value, { opacity: 1 })
		}
		bound = []
		ctx.fold.value = null
		ctx.change.value = null
		// 气泡内容会在下一次渲染卸载，不能在这两帧之间把已淡出的昵称重新点亮。
		if (ctx.focusAnimated.value && ctx.tip.value) fx?.set(ctx.tip.value, { x: 0, opacity: ctx.focused.value ? 1 : 0 })
		ctx.focusAnimated.value = false
		ctx.tipMember.value = ctx.focused.value
		scene = null
		strength = cursor = progress = tipWidth = counterVisible = null
	}

	/** 只换资料时，当前手势和动画继续使用最新的同一成员。 */
	function refreshMembers(layout: Layout) {
		if (ctx.focused.value) ctx.focused.value = layout.cells.find(c => c.id === ctx.focused.value?.id)?.member ?? null
		if (ctx.tipMember.value) ctx.tipMember.value = layout.cells.find(c => c.id === ctx.tipMember.value?.id)?.member ?? null
	}

	function refreshTipWidth() {
		if (!tipWidth) return
		const width = Math.min(ctx.layout.value.port, ctx.tipWidth.value)
		if (tipWidth.value !== width) tipWidth.set(width)
	}

	/** 名片仍打开时按 key 恢复最终轮廓，不重播放大。 */
	function settle(layout: Layout) {
		stop(layout)
		if (ctx.detailId.value != null && !ctx.hidden && !ctx.essential.value) {
			const turn = generation
			nextTick(() => { if (turn === generation && ctx.detailId.value != null) select(ctx.detailId.value, true) })
		}
	}

	/** 一次开合或增删只驱动一个弹簧。换向前按当前进度取样，不依赖逐帧回传。 */
	function transitionTo(layout: Layout, previous: Layout | undefined, pull = 0) {
		const offset = ctx.scrollLeft + pull
		ctx.scrollLeft = Math.min(ctx.scrollLeft, Math.max(0, layout.track - layout.port))
		if (!previous || ctx.hidden || ctx.essential.value) { settle(layout); return }
		const current = progress?.value ?? 0
		const fold = planFold(previous, layout, offset, ctx.fold.value, current)
		const change = !fold && !ctx.folding.value && ctx.detailId.value == null
			? planChange(previous, layout, offset, ctx.scrollLeft, ctx.change.value, current) : null
		if (!fold && !change) { settle(layout); return }

		// 移除名片选中的成员时，沿用已抬起的轮廓，避免先缩回原位再淡出。
		const selected = previous.cells[focusIndex]
		const exit = selected && change?.tracks.get(selected.id)
		if (exit?.cell.leaving && strength) {
			const pose = selectedPose(previous, selected, offset)
			const level = Math.min(1, Math.max(0, strength.value))
			exit.dx += pose.x * level
			exit.dy += pose.y * level
			exit.scale *= 1 + (pose.scale - 1) * level
		}
		stop(ctx.change.value ? layout : undefined)
		ctx.fold.value = fold
		ctx.change.value = change
		const turn = generation
		const complete = () => { if (turn === generation) settle(ctx.layout.value) }
		nextTick(() => {
			if (turn !== generation) return
			const tracks = fold?.tracks ?? Array.from(change!.tracks.values())
			const targets = elements(ctx, 0, tracks.length, change ? tracks.map(track => track.cell) : undefined)
			const arrow = ctx.arrow.value
			if (!targets || (fold && !arrow?.style?.setProperty)) { complete(); return }
			try {
				fx ??= factory()
				const t = fx.value(0)
				progress = t
				bound = targets.map((node, i) => ({ node, id: tracks[i].cell.id }))
				scene = fx.scene(s => {
					const remaining = t.mul(-1).add(1)
					const fade = remaining.clamp(0, 1)
					tracks.forEach(({ dx, dy, scale, opacity, endOpacity }, i) => {
						const x = remaining.mul(dx)
						const alpha = fade.mul(opacity - endOpacity).add(endOpacity)
						if (change) {
							const end = endOpacity ? 1 : HIDDEN_SCALE
							s.bind(targets[i], { x, y: remaining.mul(dy ?? 0), scale: remaining.mul((scale ?? 1) - end).add(end), opacity: alpha })
						} else s.bind(targets[i], { x, opacity: alpha })
					})
					if (fold && arrow) {
						const mix = fade.mul(fold.arrow - fold.target).add(fold.target)
						// 数字与箭头共用一个底圆，在速度最快的位置交接，避免半透明重字。
						s.bind(arrow, { opacity: s.when(mix.gte(.5), 1, 0) })
					}
				}, { onError: complete })
				if (turn !== generation) return
				const spring = fold ? { duration: 370, stiffness: 420, damping: 28 } : { duration: 320, stiffness: 480, damping: 32 }
				t.spring(1, { ...spring, onComplete: complete, onError: complete })
			} catch { complete() }
		})
	}

	/** 点击按稳定身份聚焦，收展期间由终态重新定位。 */
	function select(id: string, restore = false) {
		if (ctx.folding.value) return
		const index = ctx.layout.value.cells.findIndex(cell => cell.id === id)
		if (index >= 0) focus(index, 0, restore ? 1 : 0)
	}

	/** 按压和点击共用聚焦强度、相邻头像的位移和回弹。 */
	function focus(index: number, stretch = 0, initial = 0) {
		const layout = ctx.layout.value
		ctx.tipMember.value = ctx.focused.value
		if ((!layout.focus && !layout.expandedFocus && ctx.detailId.value == null) || ctx.hidden || ctx.essential.value) return
		if (ctx.folding.value || ctx.change.value) stop(layout)
		const scrollableRow = layout.expanded && !layout.grid && ctx.scrollable.value
		const focusScroll = ctx.scrollLeft
		const range = scrollableRow ? visibleRange(layout, index, focusScroll) : null
		// 快速换手时沿用上一帧。只有视口移出已绑定范围才换一批节点。
		let origin = index
		let offset = focusScroll
		if (row && range && (range.first < row.start || range.end > row.end)) {
			if (strength && cursor && ctx.focusAnimated.value && row.end > range.first && row.start < range.end) {
				initial = strength.value
				origin = cursor.value
				offset = row.scroll.value
			}
			stop()
		} else if (cursor && layout.grid) stop()
		// 一次写入同时驱动焦点和越界位移。只有场景内的绘制坐标能越过首尾。
		focusIndex = index
		const position = index + (stretch ? stretch / layout.pitch : 0)
		if (cursor && strength) {
			const input = cursor, focusStrength = strength
			batchValues(fx, () => {
				if (row && ctx.focusAnimated.value && focusStrength.value > 0) {
					if ((input.target ?? input.value) !== position) input.to(position, handoff)
					if ((row.scroll.target ?? row.scroll.value) !== focusScroll) row.scroll.to(focusScroll, handoff)
				} else {
					if (input.target !== position) input.set(position)
					row?.scroll.set(focusScroll)
				}
				ctx.focusAnimated.value = true
				if (focusStrength.target === 0 || (focusStrength.target == null && focusStrength.value < 1)) {
					counterVisible?.set(0)
					focusStrength.to(1, { duration: 150, ease: 'ease-out' })
				}
			})
			return
		}
		// 两侧各多绑定两个成员，短距离滑动后仍可复用同一场景。
		let start = range ? Math.max(0, range.first - 2) : 0
		let limit = range ? Math.min(layout.memberCount, range.end + 2) : layout.cells.length
		if (layout.grid) {
			// 网格只带动同排的成员，查找节点和动画绑定使用相同范围。
			const y = layout.cells[index].y
			start = index
			limit = index + 1
			while (start > 0 && layout.cells[start - 1].y === y) start--
			while (limit < layout.memberCount && layout.cells[limit].y === y) limit++
		}
		const targets = elements(ctx, start, limit)
		if (!targets || !layout.cells.length) return
		try {
			fx ??= factory()
			const input = fx.value(initial > 0 ? origin : position)
			const focusStrength = fx.value(initial)
			const scroll = scrollableRow ? fx.value(offset) : null
			if (scroll) row = { start, end: limit, scroll }
			cursor = input
			strength = focusStrength
			tipWidth = ctx.tip.value?.style?.setProperty ? fx.value(Math.min(layout.port, ctx.tipWidth.value)) : null
			// #ifdef APP-ANDROID
			// 按住成员时在聚焦首帧隐藏计数，松手后沿用聚焦回弹的透明度。
			if (layout.focus && layout.count && ctx.trigger.value === 'press') counterVisible = fx.value(0)
			// #endif
			scene = fx.scene(s => bindFocus(s, ctx, { start, targets, input, strength: focusStrength, counterVisible, tipWidth, row }))
			ctx.focusAnimated.value = true
			batchValues(fx, () => {
				if (initial > 0 && origin !== position) input.to(position, handoff)
				if (scroll && offset !== focusScroll) scroll.to(focusScroll, handoff)
				if (initial < 1) focusStrength.to(1, { duration: 150, ease: 'ease-out' })
			})
		} catch {
			stop()
		}
	}

	/** 松开时拉伸和缩放分别回到静止值。 */
	function releaseFocus() {
		if (!ctx.focusAnimated.value) { ctx.tipMember.value = null; return }
		if (!strength) return
		const turn = generation
		const focusStrength = strength
		batchValues(fx, () => {
			counterVisible?.set(1)
			if (!row && cursor && cursor.value !== focusIndex && cursor.target !== focusIndex) {
				cursor.spring(focusIndex, EDGE_RELEASE_SPRING)
			}
			focusStrength.spring(0, { stiffness: 440, damping: 34, onComplete: () => {
				if (generation !== turn) return
				if (!row) { stop(); return }
				// 归零后没有运行中的时钟，下一次点按复用本视口的联动绑定。
				ctx.focusAnimated.value = false
				ctx.tipMember.value = null
			} })
		})
	}

	/** 释放旧场景和实例时钟。 */
	function dispose() {
		stop(ctx.layout.value)
		fx?.dispose()
		fx = null
	}
	return { focus, select, releaseFocus, refreshMembers, refreshTipWidth, transitionTo, settle, dispose }
}
