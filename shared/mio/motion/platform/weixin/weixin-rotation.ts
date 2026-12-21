import { linear } from '../../core/easing'
import { currentValues, isEffect, transform } from '../../core/properties'
import type { NodePlan, Span } from '../../core/timeline'
import type { Transition } from './weixin-transition'

/** 原始轨迹连续且等速时可以合成一次 CSS 过渡。保留停留、换向和速度变化。 */
function canMerge(a: Span, b: Span) {
	if (a.end !== b.start || a.curve !== linear || b.curve !== linear) return false
	const delta = b.to - a.from
	if (Math.abs(delta) > 360) return false
	const middle = a.from + delta * (a.end - a.start) / (b.end - a.start)
	return Math.abs(middle - a.to) < 1e-8
}

/** 微信按相同函数列表插值旋转角度。多段轨迹使用原始端点和曲线，不提交矩阵采样点。 */
export function rotationSteps(node: NodePlan, duration: number, backwards: boolean): Transition | null {
	const { target, tracks } = node
	if (isEffect(target) || tracks.length !== 1 || tracks[0].key !== 'rotate') return null
	const base = currentValues(target)
	if (base.scaleX! < 0 || base.scaleY! < 0) return null
	const spans: Span[] = []
	let previous = tracks[0].spans[0].from
	for (const span of tracks[0].spans) {
		if (span.from !== previous) return null
		previous = span.to
		if (span.from === span.to) continue
		if (span.start === span.end || !span.curve.bezier || Math.abs(span.to - span.from) > 360) return null
		const last = spans[spans.length - 1]
		if (last && canMerge(last, span)) {
			last.end = span.end
			last.to = span.to
		} else spans.push({ ...span })
	}
	if (!spans.length) return null
	const steps: Transition['steps'] = []
	if (backwards) spans.reverse()
	for (const span of spans) {
		// 首尾分开发送，短于两帧的独立过渡可能合并成一次跳变。
		if (span.end - span.start < 34) return null
		const [a, b, c, d] = span.curve.bezier!
		const bezier = backwards ? [1 - c, 1 - d, 1 - a, 1 - b] : span.curve.bezier!
		steps.push({
			start: backwards ? duration - span.end : span.start,
			end: backwards ? duration - span.start : span.end,
			from: transform({ rotate: backwards ? span.to : span.from }, base),
			to: transform({ rotate: backwards ? span.from : span.to }, base),
			curve: span.curve === linear ? 'linear' : 'cubic-bezier(' + bezier.join(',') + ')'
		})
	}
	return { node: target, key: 'transform', steps, index: 0 }
}
