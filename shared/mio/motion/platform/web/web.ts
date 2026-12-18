import { attachWebScene } from './web-scene'
import { cssGradient } from '../shared/gradient-css'
import { canvasMorph } from '../shared/morph-canvas'
import type { GradientDriver } from '../../effects/gradient'
import type { Backend } from '../../core/engine'
import { compileLayers, type Points } from '../shared/keyframes'
import { transform } from '../../core/properties'

function keyframes(points: Points, alpha: boolean, css?: GradientDriver['css']): Keyframe[] {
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
			: { offset, easing, transform: transform({ x, y, rotate, scaleX, scaleY }) }
	})
}

/** 每条属性轨道保留自己的缓动，所有 Animation 共用同一起点和结束屏障。 */
export const web: Backend = {
	path: 'web',
	attachScene: attachWebScene,
	attachMorph: canvasMorph('web'),
	attachGradient: cssGradient('web', (key, value) => typeof CSS !== 'undefined' && CSS.supports(key, value)),
	submit(plan, position, backwards, end) {
		const batch = compileLayers(plan, position, backwards, 'web')
		if (typeof batch === 'string') return batch
		const { layers, duration, rounds, yoyo, offset } = batch
		const nodes = batch.elements as unknown as Element[]
		if (nodes.some(node => typeof node.animate !== 'function')) return '当前节点不支持 Web Animations'
		const animations: Animation[] = []
		const timing: KeyframeAnimationOptions = {
			duration, delay: -offset, iterations: rounds || Infinity, fill: 'both',
			direction: yoyo ? 'alternate' : 'normal'
		}
		function launch(node: Element, points: Points, alpha: boolean, css?: GradientDriver['css']) {
			const item = node.animate(keyframes(points, alpha, css), timing)
			if (!item || typeof item.cancel !== 'function') throw new Error('无法取得可取消的动画')
			animations.push(item)
		}

		function stop() {
			for (const item of animations.splice(0)) {
				item.onfinish = item.oncancel = null
				item.cancel()
			}
		}
		try {
			for (let i = 0; i < layers.length; i++) {
				const { opacity, transform, paint } = layers[i]
				if (paint) launch(nodes[i], paint, false, paint.css)
				if (opacity) launch(nodes[i], opacity, true)
				if (transform) launch(nodes[i], transform, false)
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
