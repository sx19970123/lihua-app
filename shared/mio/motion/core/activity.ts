import type { Plan } from './timeline'

export interface Change {
	start: number
	end: number
	jump?: boolean
}

/** 合并同一段内的各轴变化，边界跳变在反向时仍要补采。 */
export function mergeChanges(spans: Change[]) {
	const ranges: Change[] = []
	for (const span of spans.sort((a, b) => a.start - b.start)) {
		const previous = ranges[ranges.length - 1]
		if (previous && span.start <= previous.end) {
			previous.end = Math.max(previous.end, span.end)
			if (previous.start === span.start && span.jump) previous.jump = true
		} else ranges.push(span)
	}
	return ranges
}

/** 在隐式起点交接后编排。连续变化和瞬时跳变都要唤醒，纯停留不占帧。 */
export function activity(plan: Plan) {
	// 所有节点都有贯穿整轮的补间时，直接沿用逐帧路径，无需建立或查询区间。
	if (plan.nodes.every(node => node.tracks.some(track => {
		const span = track.spans[0]
		return !span.start && span.end === plan.duration && span.from !== span.to
	}))) return null

	const spans: Change[] = []
	let ordered = true
	let lastStart = -Infinity, lastEnd = -Infinity
	const bounds = plan.nodes.map(node => {
		let start = Infinity, end = -Infinity
		for (const track of node.tracks) {
			let previous = track.spans[0].from
			for (const span of track.spans) {
				const changed = span.from !== span.to
				if (changed || previous !== span.from) {
					const until = changed ? span.end : span.start
					spans.push({ start: span.start, end: until, jump: previous !== span.from || until === span.start })
					start = Math.min(start, span.start)
					end = Math.max(end, until)
				}
				previous = span.to
			}
		}
		if (start < lastStart || end < lastEnd) ordered = false
		lastStart = start
		lastEnd = end
		return { start, end }
	})

	const ranges = mergeChanges(spans)

	// 一般的 stagger 起止顺序一致，可直接定位本帧跨过的节点。交叠乱序时保留原提交顺序。
	function first(time: number) {
		if (!ordered) return 0
		let lo = 0, hi = bounds.length
		while (lo < hi) {
			const mid = (lo + hi) >>> 1
			if (bounds[mid].end <= time) lo = mid + 1
			else hi = mid
		}
		return lo
	}

	/** 单轮内到下一处变化的距离。反播在跳变点的下一帧还要还原跳变前的值。 */
	function wait(t: number, reverse: boolean) {
		let lo = 0, hi = ranges.length
		while (lo < hi) {
			const mid = (lo + hi) >>> 1
			const range = ranges[mid]
			if (reverse ? range.start < t || (range.jump && range.start === t) : range.end <= t) lo = mid + 1
			else hi = mid
		}
		return reverse ? t - (ranges[lo - 1]?.end ?? 0) : (ranges[lo]?.start ?? plan.duration) - t
	}

	return {
		bounds, ordered, first, wait,
		constant: !ranges.length,
		continuous: ranges.length === 1 && !ranges[0].start && ranges[0].end === plan.duration
	}
}
