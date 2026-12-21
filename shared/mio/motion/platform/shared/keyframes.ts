import { gradientBinding, type GradientDriver } from '../../effects/gradient'
import { morphBinding } from '../../effects/morph'
import { describeTrack, type SceneTrack } from '../../scene/scene-plan'
import { linear } from '../../core/easing'
import { channel, currentValues, isEffect } from '../../core/properties'
import { sample, spanAt, type NodePlan, type Plan, type Track } from '../../core/timeline'
import type { Bezier, PlatformPath } from '../../types'

export interface Points {
	times: number[]
	values: number[][]
	curves: Bezier[]
}
interface Layer {
	morph?: { id: string, reverse: boolean, value?: SceneTrack, blur?: SceneTrack }
	paint?: Points & Pick<GradientDriver, 'id' | 'css'>
	opacity?: Points
	transform?: Points
}

const identity = linear.bezier!
const MAX_FRAMES = 600

/** 线性段可以在任意边界精确拆分。弹簧和不同步的非线性变换仍按时间采样。 */
function points(node: NodePlan, tracks: Track[], duration: number, backwards: boolean, scalar: boolean): Points | null {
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
		if (scalar) return [sample(tracks[0], time)]
		const v = { ...base }
		for (const track of tracks) v[track.key] = sample(track, time)
		return [v.x!, v.y!, v.rotate!, v.scaleX!, v.scaleY!]
	}
	const frames: Points = { times: [0], values: [frameAt(0)], curves: [] }
	if (!scalar && (frames.values[0][3] < 0 || frames.values[0][4] < 0)) return null
	for (let i = 1; i < times.length; i++) {
		const start = times[i - 1], end = times[i]
		let curve: Bezier | undefined
		let count = 1
		for (const track of tracks) {
			const span = spanAt(track, start)
			if (span.start >= end || span.end <= start || span.to === span.from) continue
			const next = span.curve.bezier
			const split = span.start !== start || span.end !== end
			const longTurn = track.key === 'rotate' && Math.abs(span.to - span.from) >= 180
			if (!next || ((split || longTurn) && span.curve !== linear) ||
				(curve && next.some((v, j) => v !== curve![j]))) {
				count = Math.max(2, Math.ceil((end - start) * .12))
				break
			}
			curve = next
		}
		if (rotation && (count > 1 || curve === identity)) {
			const angle = sample(rotation, end) - frames.values[frames.values.length - 1][2]
			// 每圈四段就能明确旋转方向。慢速匀速转动的提交量与时长无关。
			if (!Number.isFinite(angle)) return null
			if (count > 1 || Math.abs(angle) >= 180) count = Math.max(count, Math.ceil(Math.abs(angle) / 90))
		}
		if (frames.times.length + count > MAX_FRAMES) return null
		for (let n = 1; n <= count; n++) {
			const t = n === count ? end : start + (end - start) * n / count
			const pose = frameAt(t)
			// 矩阵插值有最短转向和镜像分解歧义。无法保留旋转方向时交由脚本按原始角度播放。
			if (!scalar && (pose[3] < 0 || pose[4] < 0 ||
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

/** 各端共用同一份曲线和往返相位，提交前先检查完整组。 */
export function compileLayers(plan: Plan, position: number, backwards: boolean, path: PlatformPath) {
	const { duration, repeat, yoyo } = plan
	const period = yoyo ? 2 * duration : duration
	const rounds = repeat + 1
	const start = backwards ? rounds * duration - position : position
	const offset = repeat < 0 ? ((start % period) + period) % period : start
	const reverse = backwards && (!yoyo || (repeat >= 0 && repeat % 2 === 0))
	const layers: Layer[] = []
	const elements: UniElement[] = []
	for (const node of plan.nodes) {
		if (isEffect(node.target)) {
			if (node.target.kind === 'motion-morph') {
				const glyph = morphBinding(node.target)
				if (path !== 'ios' || !glyph?.driver.id) return 'Canvas 2D 使用通用时钟'
				// 显示时钟直接采样原始轨道，保留多段缓动、弹簧和停留区间。
				const morph: NonNullable<Layer['morph']> = { id: glyph.driver.id, reverse }
				for (const track of node.tracks) {
					if (track.key !== 'value' && track.key !== 'blur') return '文字绘制层不支持该属性'
					morph[track.key] = describeTrack(track, track.spans[0].from, 0, duration, 1)
				}
				layers.push({ morph })
				elements.push(glyph.node)
				continue
			}
			const paint = gradientBinding(node.target)
			if (!paint) return '数值或绘制效果由通用时钟执行'
			const { driver } = paint
			if (driver.path !== path || !(driver.id || driver.css)) return '渐变参数插值使用通用时钟'
			const curve = points(node, node.tracks, duration, reverse, true)
			if (!curve || curve.values.some(([v]) => v < 0 || v > 1) ||
				curve.curves.some(([, a, , b]) => a < 0 || a > 1 || b < 0 || b > 1)) {
				return '不连续或超出范围的渐变进度使用通用时钟'
			}
			layers.push({ paint: { ...curve, id: driver.id, css: driver.css } })
			elements.push(paint.node)
			continue
		}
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
	return { elements, duration, rounds, yoyo, offset, layers }
}
