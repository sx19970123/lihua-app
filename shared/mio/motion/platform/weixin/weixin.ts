import { cssGradient } from '../shared/gradient-css'
import { canvasMorph } from '../shared/morph-canvas'
import type { GradientDriver } from '../../effects/gradient'
import type { Backend } from '../../core/engine'
import { compileLayers, type Points } from '../shared/keyframes'
import { transform } from '../../core/properties'
import { rotationSteps } from './weixin-rotation'
import { playTransitions, type Transition, type Step } from './weixin-transition'
import { linear } from '../../core/easing'
import type { NodePlan } from '../../core/timeline'

type Key = 'transform' | 'opacity' | 'paint'

/** 按 CSS 使用的函数顺序输出一帧。 */
function pose(key: Key, values: number[], css?: GradientDriver['css'], unit?: '%') {
	if (css) return css.at(values[0])
	const [x, y, rotate, scaleX, scaleY] = values
	return key === 'opacity' ? String(x) : transform({ x, y, rotate, scaleX, scaleY }, undefined, unit)
}

// 微信提交的是相同函数列表的 CSS 字符串。只合并原计划中单段、至多一圈的匀速纯旋转。
function singleTurn(node: NodePlan) {
	const track = node.tracks[0]
	if (node.tracks.length !== 1 || track.key !== 'rotate' || track.spans.length !== 1) return false
	const span = track.spans[0]
	return span.curve === linear && Math.abs(span.to - span.from) <= 360
}

/** 按原始端点提交位移与透明度，过密的采样点和复合变换交给通用时钟。 */
function segments(key: Key, points: Points, duration: number, node: NodePlan, unit?: '%', css?: GradientDriver['css']) {
	const turn = key === 'transform' && singleTurn(node)
	const split = node.tracks.some(t => t.key === 'opacity') &&
		node.tracks.every(t => t.key === 'x' || t.key === 'y' || t.key === 'opacity')
	const steps: Step[] = []
	for (let i = 0; i < points.curves.length; i++) {
		const from = pose(key, points.values[i], css, unit), to = pose(key, points.values[i + 1], css, unit)
		if (from === to) continue
		if (steps.length && turn) {
			steps[0].end = duration * points.times[i + 1]
			steps[0].to = to
			continue
		}
		if (steps.length && !split) return null
		const [x1, y1, x2, y2] = points.curves[i]
		steps.push({
			from, to, start: duration * points.times[i], end: duration * points.times[i + 1],
			bezier: split ? points.curves[i] : undefined,
			curve: x1 === y1 && x2 === y2 ? 'linear' : 'cubic-bezier(' + [x1, y1, x2, y2].join(',') + ')'
		})
	}
	if (steps.length > 1 && steps.some(step => step.end - step.start < 34)) return null
	return steps
}

/** 小程序编译器把 UniElement.style 送到当前组件内的 WXS。只在段落或轮次边界写样式。 */
export const weixin: Backend = {
	path: 'weixin',
	attachMorph: canvasMorph('weixin'),
	attachGradient: cssGradient('weixin'),
	submit(plan, position, backwards, end) {
		if (plan.yoyo && plan.repeat !== 0) return '往返循环由通用时钟执行'
		if (plan.duration < 34) return '短动画由通用时钟执行'
		// 先识别可按原始时间段交给 CSS 的旋转，避免将复杂轨迹展开成密集采样点。
		const transitions: Transition[] = []
		const ordinary: NodePlan[] = []
		for (const node of plan.nodes) {
			const track = node.tracks[0]
			if (node.tracks.length === 1 && track.key === 'rotate' && track.spans.length > 1) {
				const turn = rotationSteps(node, plan.duration, backwards)
				if (!turn) return '微信多段轨迹由通用时钟执行'
				transitions.push(turn)
			} else ordinary.push(node)
		}
		const batch = compileLayers(transitions.length ? { ...plan, nodes: ordinary } : plan, position, backwards, 'weixin')
		if (typeof batch === 'string') return batch
		const { duration, elements, layers, rounds, offset } = batch
		for (let i = 0; i < elements.length; i++) {
			for (const key of ['opacity', 'transform', 'paint'] as const) {
				const points = layers[i][key]
				if (!points) continue
				const css = key === 'paint' ? layers[i].paint?.css : undefined
				const steps = segments(key, points, duration, ordinary[i], plan.translateUnit, css)
				if (!steps) return '微信多段轨迹由通用时钟执行'
				if (steps.length) transitions.push({ node: elements[i], key: css?.key ?? key, steps, index: 0 })
			}
		}
		if (!transitions.length) return '没有变化的微信过渡'
		return playTransitions(transitions, duration, rounds, offset, backwards, end)
	}
}
