import { cssGradient } from '../shared/gradient-css'
import { canvasMorph } from '../shared/morph-canvas'
import type { GradientDriver } from '../../effects/gradient'
import type { Backend } from '../../core/engine'
import { compileLayers, type Points } from '../shared/keyframes'
import { transform } from '../../core/properties'
import { clock } from '../../core/clock'

type Key = 'transform' | 'opacity' | 'paint'
interface Segment {
	node: UniElement
	key: string
	from: string
	to: string
	start: number
	end: number
	curve: string
}

// 同一元素的位移和透明度可能分属不同的播放。每次只撤销自己登记的过渡。
const transitions = new WeakMap<UniElement, { saved: string, rules: Map<string, string> }>()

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
	node.style.setProperty('transition', Array.from(entry.rules.values()).join(', ') || entry.saved || 'none')
}

function pose(key: Key, values: number[], css?: GradientDriver['css']) {
	if (css) return css.at(values[0])
	const [x, y, rotate, scaleX, scaleY] = values
	return key === 'opacity' ? String(x) : transform({ x, y, rotate, scaleX, scaleY })
}

/** 一条 CSS 过渡可以包含前后停留，但中途不能改变方向或更换曲线。 */
function segment(node: UniElement, key: Key, points: Points, duration: number, css?: GradientDriver['css']) {
	let result: Segment | undefined
	for (let i = 0; i < points.curves.length; i++) {
		const from = pose(key, points.values[i], css), to = pose(key, points.values[i + 1], css)
		if (from === to) continue
		if (result) return null
		const [x1, y1, x2, y2] = points.curves[i]
		result = {
			node, key: css?.key ?? key, from, to, start: duration * points.times[i], end: duration * points.times[i + 1],
			curve: x1 === y1 && x2 === y2 ? 'linear' : 'cubic-bezier(' + [x1, y1, x2, y2].join(',') + ')'
		}
	}
	return result
}

/** 小程序编译器把 UniElement.style 送到当前组件内的 WXS。只在轮次边界写样式。 */
export const weixin: Backend = {
	path: 'weixin',
	attachMorph: canvasMorph('weixin'),
	attachGradient: cssGradient('weixin'),
	submit(plan, position, backwards, end) {
		if (plan.yoyo && plan.repeat !== 0) return '往返循环由通用时钟执行'
		if (plan.duration < 34) return '短动画由通用时钟执行'
		// 星标、粒子等长轨迹不为一次 CSS 能力探测生成几百个采样点。
		if (plan.nodes.some(node => node.tracks.some(track => track.spans.length > 1))) {
			return '微信多段轨迹由通用时钟执行'
		}
		const batch = compileLayers(plan, position, backwards, 'weixin')
		if (typeof batch === 'string') return batch
		const { duration, elements, layers, rounds, offset } = batch
		const segments: Segment[] = []
		const phase = offset % duration
		for (let i = 0; i < elements.length; i++) {
			for (const key of ['opacity', 'transform', 'paint'] as const) {
				const points = layers[i][key]
				if (!points) continue
				const part = segment(elements[i], key, points, duration, key === 'paint' ? layers[i].paint?.css : undefined)
				if (part === null) return '微信多段轨迹由通用时钟执行'
				if (!part) continue
				if (phase > part.start && phase < part.end && part.curve !== 'linear') {
					return '微信曲线中途接续由通用时钟执行'
				}
				segments.push(part)
			}
		}
		if (!segments.length) return '没有变化的微信过渡'
		let timer: ReturnType<typeof setTimeout>
		let stopped = false
		const start = clock.now() - offset

		function clear() {
			for (const { node, key } of segments) rule(node, key)
		}

		function stop() {
			stopped = true
			clearTimeout(timer)
			clear()
		}

		function next(boundary: number) {
			if (stopped) return
			try {
				const elapsed = clock.now() - start
				if (elapsed < boundary) {
					timer = setTimeout(() => next(boundary), Math.ceil(boundary - elapsed))
					return
				}
				if (rounds && elapsed >= rounds * duration) return end()
				clear()
				for (const { node, key, from } of segments) node.style.setProperty(key, from)
				schedule(0, Math.floor(elapsed / duration))
			} catch (error) { end(String(error)) }
		}

		// 起点和终点分开发送，避免同一次视图更新合并掉首帧。负延时补回等待上屏的时间。
		function schedule(at: number, round: number) {
			timer = setTimeout(() => {
				if (stopped) return
				try {
					const time = clock.now() - start - round * duration
					const boundary = (round + 1) * duration
					if (time >= duration) return next(boundary)
					for (const part of segments) {
						if (part.end <= at) continue
						const begin = Math.max(at, part.start)
						const css = part.key + ' ' + (part.end - begin) + 'ms ' + part.curve + ' ' + (begin - time) + 'ms'
						rule(part.node, part.key, css)
					}
					for (const { node, key, to } of segments) node.style.setProperty(key, to)
					timer = setTimeout(() => next(boundary), Math.ceil(duration - time))
				} catch (error) { end(String(error)) }
			}, 16)
		}
		schedule(phase, Math.floor(offset / duration))
		return stop
	}
}
