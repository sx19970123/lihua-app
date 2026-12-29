import type { MotionSceneBuilder, MotionValue } from '@/shared/mio/motion/index'
import type { GroupContext } from '../avatar-group-context'
import { focusBounds, selectedPose, type Layout } from './layout'

/** 距离以相邻中心距为单位，抬升和缩放使用相同的衰减。 */
function focusWeight(distance: number) {
	return Math.exp(-1.15 * distance * distance)
}

/** 左右同距的成员等量向外让位，越远幅度越小。 */
function focusShift(distance: number) {
	return .29 * Math.tanh(2 * distance) * Math.exp(-.11 * distance * distance)
}

// 紧凑组跟随手指连续采样。横滚组只在整格停留，切换成员时在相邻采样间插值。
const samples = Array.from({ length: 97 }, (_, i) => i / 8 - 6)
const weights = samples.map(focusWeight)
const shifts = samples.map(focusShift)
const steps = Array.from({ length: 23 }, (_, i) => i - 11)
const rowWeights = steps.map(focusWeight)
const rowShifts = steps.map(i => Math.abs(i) === 11 ? 0 : focusShift(i))

export interface FocusRow {
	start: number
	end: number
	targets: UniElement[]
	scroll: MotionValue
}

/** 以按钮左边界为可用宽度，始终包含按下的成员和边缘半露的邻居。 */
export function visibleRange(layout: Layout, index: number, offset: number) {
	const width = layout.cells[layout.memberCount]?.x ?? layout.port
	const first = Math.floor(offset / layout.pitch)
	const end = Math.ceil((offset + width) / layout.pitch)
	return { first: Math.min(index, first), end: Math.min(layout.memberCount, Math.max(index + 1, end)) }
}

interface FocusBindings {
	index: number
	targets: UniElement[]
	input: MotionValue
	strength: MotionValue
	counterVisible: MotionValue | null
	tipWidth: MotionValue | null
	row: FocusRow | null
}

/** 同一个焦点驱动头像、相邻成员和昵称，场景内无需再测量节点。 */
export function bindFocus(s: MotionSceneBuilder, ctx: GroupContext, bindings: FocusBindings) {
	const { index, targets, input, strength, tipWidth: w, row } = bindings
	const layout = ctx.layout.value
	const d = layout.diameter
	const bounds = focusBounds(layout)
	const tip = ctx.tip.value
	const scroll = row?.scroll
	const start = row?.start ?? 0
	const level = strength.clamp(0, 1)
	const last = layout.memberCount - 1
	const u = input.clamp(0, last)
	const pull = input.sub(u).mul(layout.pitch)
	const center = u.mul(layout.pitch).add(layout.cells[0].x + d / 2).sub(scroll ?? ctx.scrollLeft)
	const anchor = center.clamp(bounds.pad, bounds.right)
	// 昵称变长时只调整提示的水平锚点，无需重建正在运行的聚焦动画。
	if (tip && w) {
		const left = anchor.add(pull).sub(w.mul(.5)).clamp(0, layout.port)
		s.bind(tip, { x: left.add(w).clamp(0, layout.port).sub(w), opacity: level })
	}
	if (scroll) {
		// 只对焦点补偿边缘裁切。半露成员与完整邻居同样按距离向外让位。
		const correction = anchor.sub(center)
		const delta = u.mul(-1).add(start)
		targets.forEach((target, i) => {
			const distance = delta.add(i)
			const peak = distance.abs().clamp(0, 1).mul(-1).add(1)
			const x = distance.map(steps, rowShifts).mul(d).add(peak.mul(correction))
			const influence = distance.map(steps, rowWeights).mul(level)
			s.bind(target, { x: level.mul(x), y: influence.mul(bounds.y), scale: influence.mul(bounds.growth).add(1) })
		})
		return
	}
	// 与滑块一样，整组跟动四分之一，其余位移均分到各道间距。
	const shift = pull.mul(.25)
	const spread = pull.sub(shift)
	const left = shift.add(spread.clamp(-layout.stretchLimit, 0))
	const gap = spread.abs().div(Math.max(1, last))
	if (!layout.grid && layout.count && ctx.control.value) {
		const opacity = level.mul(-1).add(1)
		s.bind(ctx.control.value, { opacity: bindings.counterVisible ? opacity.mul(bindings.counterVisible) : opacity })
	}
	layout.cells.forEach((cell, i) => {
		if (!cell.member || (layout.grid && cell.y !== layout.cells[index].y)) return
		const distance = u.mul(-1).add(i)
		const influence = distance.map(samples, weights).mul(level)
		const pose = selectedPose(layout, cell, ctx.scrollLeft, bounds)
		// 先约束邻居让位，再叠加主动外拉。首尾贴边时仍能看见完整轮廓。
		const center = cell.x + d / 2 - ctx.scrollLeft
		const nudge = distance.map(samples, shifts).mul(d)
			.clamp(Math.min(0, bounds.pad - center), Math.max(0, bounds.right - center))
		const x = nudge.mul(level).add(left).add(gap.mul(i))
		s.bind(targets[i], {
			x: pose.x ? x.add(influence.mul(pose.x)) : x,
			y: influence.mul(pose.y), scale: influence.mul(bounds.growth).add(1)
		})
	})
}
