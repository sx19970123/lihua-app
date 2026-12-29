import { nextTick } from 'vue'
import type { Motion, MotionScene, MotionSceneBuilder, MotionValue } from '@/shared/mio/motion/index'
import { currentValues } from '@/shared/mio/motion/core/properties'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import { EDGE_RELEASE_SPRING } from '@/shared/mio/motion/gesture/elastic'
import type { GroupContext } from '../avatar-group-context'
import { sameLayout, type Layout } from './layout'
import { bindFocus, visibleRange, type FocusRow } from './focus'
import { planMoves, sampleMoves, type Move, type Pose } from './reflow'
import { foldFrame, foldPose, planFold, type Fold } from './fold'

const handoff = { duration: 120, ease: 'ease-out' } as const

const times = Array.from({ length: 41 }, (_, i) => i / 40)

/** 打断时按 Motion 映射表相邻两点插值，保持按钮和滚动位置连续。 */
function sampleFold(fold: Fold, t: number) {
	const pos = Math.max(0, Math.min(1, t)) * (times.length - 1)
	const left = Math.floor(pos)
	const a = foldFrame(fold, times[left])
	const b = pos === left ? a : foldFrame(fold, times[left + 1])
	/** 读取本帧指定的共享量。 */
	const read = (key: keyof typeof a) => a[key] + (b[key] - a[key]) * (pos - left)
	const frame = { spread: read('spread'), offset: read('offset'), skipped: a.skipped, pull: read('pull'),
		arrow: read('arrow'), bump: read('bump'), pulse: read('pulse'), focus: read('focus') }
	// 交给重排时按节点插值，保留错峰、露出和回弹经过映射后的实际值。
	function positions() {
		return sampleMoves(fold.rows.map((cell, i) => ({
			cell, from: foldPose(fold, a, i), to: foldPose(fold, b, i)
		})), pos - left)
	}
	return { frame, positions }
}

/** 按稳定身份查找节点。缺失、重复或尚未挂载时直接落位。 */
function elements(ctx: GroupContext, start = 0, end = ctx.rows.value.length) {
	const nodes = ctx.nodes.value ?? []
	const cells = ctx.rows.value.slice(start, end)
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

/** 把同一条连续曲线编入 Motion，运行时只推进一个线性时钟。 */
function bindFold(scene: MotionSceneBuilder, time: MotionValue, fold: Fold, targets: UniElement[], arrow: UniElement) {
	const frames = times.map(t => foldFrame(fold, t))
	fold.rows.forEach((cell, i) => {
		const poses = frames.map(frame => foldPose(fold, frame, i))
		const x = time.map(times, poses.map(p => p.x - cell.x))
		const scale = time.map(times, poses.map(p => p.scale))
		if (!cell.member && !fold.offsets) {
			scene.bind(targets[i], { x, scale })
			return
		}
		const y = fold.offsets ? time.map(times, poses.map(p => p.y - cell.y)) : 0
		scene.bind(targets[i], { x, y, scale, opacity: time.map(times, poses.map(p => p.opacity)) })
	})
	scene.bind(arrow, { opacity: time.map(times, frames.map(f => f.arrow)) })
}

/** 管理本组的收展、成员重排和聚焦，共享一个 Motion 实例。 */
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
	let pending: Move[] | null = null
	let fold: Fold | null = null
	let destination: Layout | null = null
	let bound: { target: UniElement, id: string }[] = []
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
		// 换轮时冻结当前帧。真正结束后只还原仍在布局中的成员，离场节点保持透明直到卸载。
		if (restore && bound.length) {
			const kept = new Set(restore.cells.map(cell => cell.id))
			const targets = bound.filter(item => kept.has(item.id)).map(item => item.target)
			if (targets.length) fx?.set(targets, { x: 0, y: 0, opacity: 1, scale: 1 })
			bound = []
		}
		// 气泡内容会在下一次渲染卸载，不能在这两帧之间把已淡出的昵称重新点亮。
		if (ctx.focusAnimated.value && ctx.tip.value) fx?.set(ctx.tip.value, { x: 0, opacity: ctx.focused.value ? 1 : 0 })
		ctx.focusAnimated.value = false
		ctx.tipMember.value = ctx.focused.value
		scene = null
		strength = cursor = progress = tipWidth = counterVisible = null
		pending = null
		fold = null
		destination = null
		ctx.folding.value = false
	}

	/** 几何不变时只换资料。离场节点仍用原快照，收展和补位结束后交付最新名单。 */
	function refreshMembers(layout: Layout) {
		const cells = layout.cells
		if (pending || fold) {
			destination = layout
			const skipped = fold?.start.skipped ?? 0
			ctx.rows.value = ctx.rows.value.map((cell, i) => {
				if (cells[i]?.id === cell.id) return cells[i]
				// 长队折返时沿用过渡位置，只更新相同身份的资料。
				const original = skipped ? cells[i + skipped] : null
				return original?.id === cell.id ? { ...cell, member: original.member } : cell
			})
		} else ctx.rows.value = cells
		if (ctx.focused.value) ctx.focused.value = cells.find(c => c.id === ctx.focused.value?.id)?.member ?? null
		if (ctx.tipMember.value) ctx.tipMember.value = cells.find(c => c.id === ctx.tipMember.value?.id)?.member ?? null
		refreshTipWidth()
	}

	function refreshTipWidth() {
		if (!tipWidth) return
		const width = Math.min(ctx.layout.value.port, ctx.tipWidth.value)
		if (tipWidth.value !== width) tipWidth.set(width)
	}

	/** 终态只保留实际成员。 */
	function show(layout: Layout) {
		ctx.origins.value = null
		ctx.arrowOpacity.value = 1
		ctx.rows.value = layout.cells
		ctx.height.value = layout.height
		if (ctx.detailId.value != null) {
			const turn = generation
			nextTick(() => { if (turn === generation && ctx.detailId.value != null) select(ctx.detailId.value) })
		}
	}

	/** 无动画、切页和异常时立即完成当前布局。 */
	function settle(layout: Layout) {
		stop(layout)
		show(layout)
	}

	/** 点按尚未回落就删人或收拢时，读取 Motion 冻结的最后一帧，不触发节点量测。 */
	function captureFocus() {
		if (!ctx.focusAnimated.value || !strength || !scene) return
		// 横滚组只冻结本轮已绑定的成员，按绑定时的起点还原身份，避免在收拢前重新查整条队列。
		const start = row?.start ?? 0
		const targets = row?.targets ?? elements(ctx)
		if (!targets) return
		scene.dispose()
		cursor?.stop()
		strength.stop()
		cursor = strength = scene = null
		bound = targets.map((target, i) => ({ target, id: ctx.rows.value[start + i].id }))
		const offsets = new Map<string, Pose>()
		for (const { id, target } of bound) {
			const values = currentValues(target)
			offsets.set(id, { x: values.x ?? 0, y: values.y ?? 0, scale: values.scaleX ?? 1, opacity: values.opacity ?? 1 })
		}
		return offsets
	}

	/** 所有成员共用一个进度，旧任务完成时不能删除已重新加入的成员。 */
	function transitionTo(layout: Layout, previous: Layout | undefined, pull = 0) {
		const scroll = Math.min(ctx.scrollLeft, Math.max(0, layout.track - layout.port))
		const offset = ctx.scrollLeft - scroll
		ctx.scrollLeft = scroll
		// 仅静止时直接响应尺寸配置。增删或收展途中变径，需要从屏幕上的原中心和尺寸接续。
		if (!previous || previous.width !== layout.width || ctx.hidden || ctx.essential.value ||
			(!pending && !fold && previous.total === layout.total && previous.diameter !== layout.diameter)) {
			settle(layout)
			return
		}
		const t = progress?.value ?? 0
		const active = fold
		const sample = active ? sampleFold(active, t) : undefined
		// 折返只在两端布局相同时复用进度。间距或成员改变时从每个节点的当前姿态重排。
		const changed = active && !sameLayout(layout.expanded ? active.opened : active.closed, layout)
		const nextFold = pending || changed ? null : planFold(previous, layout, offset, sample?.frame, pull)
		const offsets = captureFocus()
		if (nextFold) nextFold.offsets = active?.offsets ?? offsets
		const current = pending ? sampleMoves(pending, t) : nextFold ? undefined : sample?.positions()
		const moves = nextFold ? [] : planMoves(ctx.rows.value, layout, offset, current, offsets, previous.diameter)
		if (!nextFold && !moves.some(({ from, to }) => from.x !== to.x || from.y !== to.y ||
			from.opacity !== to.opacity || from.scale !== to.scale)) {
			settle(layout)
			return
		}
		// 改 max 可能同时改变直径。转入重排后继续交叉淡化计数和箭头，反向时再从当前透明度出发。
		const carryArrow = ctx.folding.value && !layout.grid && layout.cells.length > layout.memberCount
		const folding = nextFold != null || carryArrow
		const opacity = ctx.arrowOpacity.value
		const startArrow = sample?.frame.arrow ?? (opacity + (Number(previous.expanded) - opacity) * t)
		stop()
		const turn = generation
		fold = nextFold
		ctx.folding.value = folding
		pending = nextFold ? null : moves
		ctx.rows.value = nextFold?.rows ?? moves.map(move => move.cell)
		ctx.origins.value = new Map(ctx.rows.value.map((cell, i) =>
			[cell.id, nextFold ? foldPose(nextFold, nextFold.start, i) : moves[i].from] as const))
		ctx.arrowOpacity.value = nextFold?.start.arrow ?? (carryArrow ? startArrow : 1)
		ctx.height.value = Math.max(layout.height, ctx.height.value)
		/** 过期回调不能操作新一轮复用的节点。 */
		const complete = () => {
			if (generation === turn) settle(destination ?? layout)
		}
		nextTick(() => {
			if (generation !== turn) return
			const targets = elements(ctx)
			const arrow = ctx.arrow.value
			if (!targets || (folding && !arrow?.style?.setProperty)) { complete(); return }
			try {
				fx ??= factory()
				const t = fx.value(0)
				progress = t
				bound = targets.map((target, i) => ({ target, id: ctx.rows.value[i].id }))
				if (folding && arrow && layout.expanded) bound.push({ target: arrow, id: 'more' })
				scene = fx.scene(s => {
					if (nextFold && arrow) {
						bindFold(s, t, nextFold, targets, arrow)
						return
					}
					if (carryArrow && arrow) s.bind(arrow, { opacity: t.mul(Number(layout.expanded) - startArrow).add(startArrow) })
					moves.forEach(({ cell, from, to }, i) => {
						s.bind(targets[i], {
							x: t.mul(to.x - from.x).add(from.x - cell.x),
							y: t.mul(to.y - from.y).add(from.y - cell.y),
							scale: t.mul(to.scale - from.scale).add(from.scale),
							opacity: t.mul(to.opacity - from.opacity).add(from.opacity)
						})
					})
				}, { onError: complete })
				if (turn !== generation) return
				t.to(1, { duration: nextFold?.duration ?? 280, ease: nextFold ? 'linear' : 'outCubic',
					onComplete: complete, onError: complete })
			} catch {
				complete()
			}
		})
	}

	/** 点击按稳定身份聚焦，重排期间由终态重新定位。 */
	function select(id: string) {
		if (pending || fold) return
		const index = ctx.layout.value.cells.findIndex(cell => cell.id === id)
		if (index >= 0) focus(index)
	}

	/** 按压和点击共用聚焦强度、相邻头像的位移和回弹。 */
	function focus(index: number, stretch = 0) {
		const layout = ctx.layout.value
		ctx.tipMember.value = ctx.focused.value
		if ((!layout.focus && !layout.expandedFocus && ctx.detailId.value == null) || ctx.hidden || ctx.essential.value) return
		if (pending || fold) settle(layout)
		const scrollableRow = layout.expanded && !layout.grid && ctx.scrollable.value
		const focusScroll = ctx.scrollLeft
		const range = scrollableRow ? visibleRange(layout, index, focusScroll) : null
		// 快速换手时沿用上一帧。只有视口移出已绑定范围才换一批节点。
		let initial = 0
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
		const start = range ? Math.max(0, range.first - 2) : 0
		const limit = range ? Math.min(layout.memberCount, range.end + 2) : layout.cells.length
		const targets = elements(ctx, start, limit)
		if (!targets || !layout.cells.length) return
		try {
			fx ??= factory()
			const input = fx.value(initial > 0 ? origin : position)
			const focusStrength = fx.value(initial)
			const scroll = scrollableRow ? fx.value(offset) : null
			if (scroll) row = { start, end: limit, targets, scroll }
			cursor = input
			strength = focusStrength
			tipWidth = ctx.tip.value?.style?.setProperty ? fx.value(Math.min(layout.port, ctx.tipWidth.value)) : null
			// #ifdef APP-ANDROID
			// 按住成员时在聚焦首帧隐藏计数，松手后沿用聚焦回弹的透明度。
			if (layout.focus && layout.count && ctx.trigger.value === 'press') counterVisible = fx.value(0)
			// #endif
			scene = fx.scene(s => bindFocus(s, ctx, { index, targets, input, strength: focusStrength, counterVisible, tipWidth, row }))
			ctx.focusAnimated.value = true
			batchValues(fx, () => {
				if (initial > 0 && origin !== position) input.to(position, handoff)
				if (scroll && offset !== focusScroll) scroll.to(focusScroll, handoff)
				focusStrength.to(1, { duration: 150, ease: 'ease-out' })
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
