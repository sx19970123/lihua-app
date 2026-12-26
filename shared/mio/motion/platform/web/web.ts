import { attachWebScene } from './web-scene'
import { cssGradient } from '../shared/gradient-css'
import { canvasMorph } from '../shared/morph-canvas'
import type { GradientDriver } from '../../effects/gradient'
import type { Backend } from '../../core/engine'
import { compileLayers, type Points } from '../shared/keyframes'
import { transform } from '../../core/properties'

/** 只有每个区间的起止时刻和控制点都一致，位移与透明度才能共享浏览器动画。 */
function sameTiming(a: Points, b: Points) {
	return a.times.length === b.times.length && a.times.every((time, i) => time === b.times[i]) &&
		a.curves.every((curve, i) => curve.every((value, k) => value === b.curves[i][k]))
}

/** 将 Motion 端点转换为浏览器关键帧，保留每段缓动与位移单位。 */
function keyframes(points: Points, alpha: boolean, css?: GradientDriver['css'], unit?: '%'): Keyframe[] {
	return points.times.map((offset, i) => {
		const [x, y, rotate, scaleX, scaleY] = points.values[i]
		const curve = points.curves[i]
		const easing = curve ? 'cubic-bezier(' + curve.join(',') + ')' : 'linear'
		if (css) {
			const key = css.key === 'background-position' ? 'backgroundPosition'
				: css.key === 'mask-position' ? 'maskPosition' : 'webkitMaskPosition'
			return { offset, easing, [key]: css.at(x) }
		}
		return alpha ? { offset, easing, opacity: x }
			: { offset, easing, transform: transform({ x, y, rotate, scaleX, scaleY }, undefined, unit) }
	})
}

/** 每条属性轨道保留自己的缓动，所有 Animation 共用同一起点和结束屏障。 */
export const web: Backend = {
	path: 'web',
	attachScene: attachWebScene,
	attachMorph: canvasMorph('web'),
	attachGradient: cssGradient('web', (key, value) => typeof CSS !== 'undefined' && CSS.supports(key, value)),
	submit(plan, position, backwards, end, startDelay = 0) {
		const batch = compileLayers(plan, position, backwards, 'web')
		if (typeof batch === 'string') return batch
		const { layers, duration, rounds, yoyo, offset } = batch
		const nodes = batch.elements as unknown as Element[]
		if (nodes.some(node => typeof node.animate !== 'function')) return '当前节点不支持 Web Animations'
		const animations: Animation[] = []
		const timing: KeyframeAnimationOptions = {
			duration, delay: startDelay - offset, iterations: rounds || Infinity, fill: 'both',
			direction: yoyo ? 'alternate' : 'normal'
		}
		/** 收集同一组提交，部分失败时一并撤销。 */
		function launch(node: Element, frames: Keyframe[]) {
			const item = node.animate(frames, timing)
			if (!item || typeof item.cancel !== 'function') throw new Error('无法取得可取消的动画')
			animations.push(item)
		}

		function stop() {
			for (const item of animations.splice(0)) {
				item.onfinish = item.oncancel = null
				item.cancel()
			}
		}
		// 同组共享时间原点。只在读取进度或交接时查一次，无需逐帧同步样式。
		stop.elapsed = () => {
			const time = animations[0]?.currentTime
			return typeof time === 'number' && Number.isFinite(time) ? time : undefined
		}
		try {
			for (let i = 0; i < layers.length; i++) {
				const { opacity, transform, paint } = layers[i]
				if (paint) launch(nodes[i], keyframes(paint, false, paint.css))
				const frames = transform && keyframes(transform, false, undefined, plan.translateUnit)
				if (opacity) {
					if (!rounds && frames && transform && sameTiming(transform, opacity)) {
						for (let j = 0; j < frames.length; j++) frames[j].opacity = opacity.values[j][0]
					} else launch(nodes[i], keyframes(opacity, true))
				}
				if (frames) launch(nodes[i], frames)
			}
			if (!animations.length) return '没有可提交的 Web 动画'
			let pending = animations.length
			const start = nodes[0].ownerDocument?.timeline?.currentTime
			for (const item of animations) {
				// 文档尚未激活时，交给浏览器在下一个渲染帧同时启动。
				if (typeof start === 'number') item.startTime = start
				item.onfinish = () => { if (--pending === 0) end() }
				item.oncancel = () => end('浏览器中断了动画')
			}
			return stop
		} catch (error) {
			stop()
			return 'Web 动画提交失败 · ' + String(error)
		}
	}
}
