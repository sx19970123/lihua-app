import { linear } from './easing'
import { channel, currentValues, isEffect } from './properties'
import { sample, spanAt, type NodePlan, type Plan, type Track } from './timeline'
import type { Bezier } from './types'

interface Points {
	times: number[]
	values: number[][]
	curves: Bezier[]
}
interface Layer {
	opacity?: Points
	transform?: Points
}

const identity = linear.bezier!
const MAX_FRAMES = 600

/** 普通补间只传关键帧和曲线。弹簧、长角度旋转、异步的多轴变换在提交前合成。 */
function points(node: NodePlan, tracks: Track[], duration: number, backwards: boolean, alpha: boolean): Points | null {
	const boundaries = new Set([0, duration])
	for (const { spans } of tracks) {
		for (let i = 0; i < spans.length; i++) {
			const { start, end, from } = spans[i]
			if ((start === end && end > 0) || (i > 0 && from !== spans[i - 1].to)) return null
			boundaries.add(start)
			boundaries.add(end)
		}
	}
	const times = Array.from(boundaries).sort((a, b) => a - b)
	const base = currentValues(node.target)
	const rotation = tracks.find(track => track.key === 'rotate')
	const frameAt = (time: number): number[] => {
		if (alpha) return [sample(tracks[0], time)]
		const v = { ...base }
		for (const track of tracks) v[track.key] = sample(track, time)
		return [v.x!, v.y!, v.rotate!, v.scaleX!, v.scaleY!]
	}
	const frames: Points = { times: [0], values: [frameAt(0)], curves: [] }
	if (!alpha && (frames.values[0][3] < 0 || frames.values[0][4] < 0)) return null
	for (let i = 1; i < times.length; i++) {
		const start = times[i - 1], end = times[i]
		let curve: Bezier | undefined
		let count = 1
		for (const track of tracks) {
			const span = spanAt(track, start)
			if (span.start >= end || span.end <= start || span.to === span.from) continue
			const next = span.curve.bezier
			if (span.start !== start || span.end !== end || !next ||
				(curve && next.some((v, j) => v !== curve![j])) ||
				(track.key === 'rotate' && Math.abs(span.to - span.from) >= 180)) {
				count = Math.max(2, Math.ceil((end - start) * .12))
				break
			}
			curve = next
		}
		if (count > 1 && rotation) {
			const angle = sample(rotation, end) - frames.values[frames.values.length - 1][2]
			count = Math.max(count, Math.ceil(Math.abs(angle) / 90))
		}
		if (frames.times.length + count > MAX_FRAMES) return null
		for (let n = 1; n <= count; n++) {
			const t = n === count ? end : start + (end - start) * n / count
			const pose = frameAt(t)
			// 矩阵插值有最短转向和镜像分解歧义。无法保留旋转方向时交由脚本按原始角度播放。
			if (!alpha && (pose[3] < 0 || pose[4] < 0 ||
				Math.abs(pose[2] - frames.values[frames.values.length - 1][2]) >= 180)) return null
			frames.times.push(t / duration)
			frames.values.push(pose)
			frames.curves.push(count === 1 && curve ? curve : identity)
		}
	}
	if (backwards) {
		frames.times = frames.times.reverse().map(t => 1 - t)
		frames.values.reverse()
		frames.curves = frames.curves.reverse().map(([x1, y1, x2, y2]) => [1 - x2, 1 - y2, 1 - x1, 1 - y1])
	}
	return frames
}

/** 原生只处理一个可一次性提交的完整组。布局、文本或效果目标保留通用执行路径。 */
export function encode(plan: Plan, position: number, backwards: boolean) {
	const { duration, repeat, yoyo } = plan
	const period = yoyo ? 2 * duration : duration
	const rounds = repeat + 1
	const start = backwards ? rounds * duration - position : position
	const offset = repeat < 0 ? ((start % period) + period) % period : start
	const reverse = backwards && (!yoyo || (repeat >= 0 && repeat % 2 === 0))
	const layers: Layer[] = []
	const elements: UniElement[] = []
	for (const node of plan.nodes) {
		if (isEffect(node.target)) return '数值或绘制效果由通用时钟执行'
		const layer: Layer = {}
		const transforms: Track[] = []
		for (const track of node.tracks) {
			if (channel(track.key) === 'transform') transforms.push(track)
			else if (track.key === 'opacity') {
				const curve = points(node, [track], duration, reverse, true)
				if (!curve) return '离散切换或采样量超过上限'
				layer.opacity = curve
			} else return '通用属性 · ' + track.key
		}
		if (transforms.length) {
			const curve = points(node, transforms, duration, reverse, false)
			if (!curve) return '变换不能安全插值或采样量超过上限'
			layer.transform = curve
		}
		layers.push(layer)
		elements.push(node.target)
	}
	return { elements, data: JSON.stringify({ duration, rounds, yoyo, offset, layers }) }
}
