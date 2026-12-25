import { clock } from '../../core/clock'
import { remainingBezier } from '../../core/easing'
import type { Stop } from '../../core/playback'
import type { Bezier } from '../../types'

export interface Step {
	from: string
	to: string
	start: number
	end: number
	curve: string
	bezier?: Bezier
}

export interface Transition {
	node: UniElement
	key: string
	steps: Step[]
	index: number
	readyAt?: number
	resumeCurve?: string
}

// 同一元素的位移和透明度可能分属不同的播放。每次只撤销自己登记的过渡。
const transitions = new WeakMap<UniElement, { saved: string, rules: Map<string, string> }>()

/** 每条属性只更新自己的过渡定义。最后一条释放时恢复宿主样式。 */
function rule(node: UniElement, key: string, value?: string) {
	if (!node.style) {
		transitions.delete(node)
		if (value) throw new Error('微信动画节点已卸载')
		return
	}
	let entry = transitions.get(node)
	if (!entry) {
		if (!value) return
		entry = { saved: node.style.getPropertyValue('transition'), rules: new Map() }
		transitions.set(node, entry)
	}
	if (value) entry.rules.set(key, value)
	else entry.rules.delete(key)
	if (!entry.rules.size) transitions.delete(node)
	const text = entry.rules.size === 1 ? entry.rules.values().next().value : Array.from(entry.rules.values()).join(', ')
	node.style.setProperty('transition', text || entry.saved || 'none')
}

/** 一组轨道共用一个定时器。端点由 CSS 插值，脚本只在换段、换轮和结束时唤醒。 */
export function playTransitions(tracks: Transition[], duration: number, rounds: number, offset: number,
	backwards: boolean, end: (error?: string) => void): Stop | string {
	const start = clock.now() - offset
	let round = Math.floor(offset / duration)
	let origin = offset % duration
	let timer: ReturnType<typeof setTimeout>
	let stopped = false

	// 暂停、跳转和反播已由播放器提交当前姿态，只发送剩余的时间段。
	for (const track of tracks) {
		const { steps } = track
		while (track.index < steps.length && steps[track.index].end <= origin) track.index++
		const step = steps[track.index]
		if (step && origin > step.start && step.curve !== 'linear') {
			const curve = step.bezier && remainingBezier(step.bezier, (origin - step.start) / (step.end - step.start))
			if (!curve) return '微信曲线中途接续由通用时钟执行'
			track.resumeCurve = 'cubic-bezier(' + curve.join(',') + ')'
		}
	}
	// 恰好从轮次边界反播要接上一轮的末值。0° 和 360° 姿态相同，CSS 起止角度相同却不会转动。
	if (backwards && origin === 0) {
		for (const { node, key, steps } of tracks) node.style.setProperty(key, steps[0].from)
	}

	/** 清除所有过渡，防止旧计时器覆盖新一轮的起点。 */
	function stop() {
		stopped = true
		clearTimeout(timer)
		for (const { node, key } of tracks) rule(node, key)
	}

	/** 用绝对时间抵扣提交耗时。下一次唤醒仍按同一时间轴检查到期边界。 */
	function schedule(at: number) {
		if (stopped) return
		const delay = Math.ceil(start + at - clock.now())
		timer = setTimeout(advance, Math.max(0, Math.min(2147483647, delay)))
	}

	/** 起点和终点分开发送，避免同批更新被视图层合并。跨过整段时先校准到最近的端点。 */
	function reset(track: Transition, time: number) {
		const { node, key, steps } = track
		rule(node, key)
		let index = 0
		while (index < steps.length && steps[index].end <= time) index++
		track.index = index
		track.resumeCurve = undefined
		track.readyAt = time + 16
		node.style.setProperty(key, index ? steps[index - 1].to : steps[0].from)
	}

	/** 一个节点的下一段可在上一段结束时预发，段间的停留交给 CSS 延时。 */
	function advance() {
		if (stopped) return
		try {
			const elapsed = clock.now() - start
			if (rounds && elapsed >= rounds * duration) return end()
			const current = Math.floor(elapsed / duration)
			const time = elapsed - current * duration
			if (round !== current) {
				round = current
				origin = 0
				for (const track of tracks) reset(track, time)
				schedule(elapsed + 16)
				return
			}
			let next = duration
			for (const track of tracks) {
				const { node, key, index, steps } = track
				const step = steps[index]
				if (!step) continue
				if (index && steps[index - 1].end > time) {
					next = Math.min(next, steps[index - 1].end)
					continue
				}
				if (time >= step.end) {
					reset(track, time)
					if (track.index < steps.length) next = Math.min(next, time + 16)
					continue
				}
				// 其他节点可能先换段，不能在同一批里覆盖刚提交的校准姿态。
				if (track.readyAt != null && track.readyAt > time) {
					next = Math.min(next, track.readyAt)
					continue
				}
				const begin = Math.max(origin, step.start)
				rule(node, key, key + ' ' + (step.end - begin) + 'ms ' + (track.resumeCurve ?? step.curve) + ' ' + (begin - time) + 'ms')
				track.resumeCurve = undefined
				node.style.setProperty(key, step.to)
				if (++track.index < steps.length) next = Math.min(next, step.end)
			}
			schedule(round * duration + next)
		} catch (error) { end(String(error)) }
	}
	timer = setTimeout(advance, 16)
	return stop
}
