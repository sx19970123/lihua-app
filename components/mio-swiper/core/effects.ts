import type { MotionExpression, MotionOperand, MotionSceneBuilder } from '@/shared/mio/motion/types'
import type { SwiperLayer } from '@/shared/mio/swiper'
import type { MioSwiperEffect } from '../types'

export interface PageNodes {
	clip: UniElement
	body: UniElement
}

export interface PageSize { width: number, height: number }

/** 旋转后的矩形完整包住视口。内层反向旋转和移动，让裁切线经过画面时内容保持正立。 */
export function geometry(size: PageSize, vertical: boolean, effect: MioSwiperEffect, essential: boolean, gap = 0, bounce = true) {
	const { width, height } = size
	const length = vertical ? height : width
	const cross = vertical ? width : height
	const wipe = effect === 'wipe' && length > 0 && cross > 0
	const angle = wipe ? Math.atan(Math.min(.45, .28 * length / cross)) * (vertical ? -1 : 1) : 0
	const cos = Math.cos(angle), sin = Math.sin(angle)
	// 细长横幅旋转后的投影可能更短，未旋转的底页仍需覆盖原尺寸。
	const extraX = wipe ? Math.max(0, Math.ceil((width * cos + height * Math.abs(sin) - width) / 2) + 1) : 0
	const extraY = wipe ? Math.max(0, Math.ceil((height * cos + width * Math.abs(sin) - height) / 2) + 1) : 0
	const travel = length + 2 * (vertical ? extraY : extraX)
	const stride = length + (effect === 'slide' && Number.isFinite(gap) ? Math.max(0, Math.min(gap, length)) : 0)
	const limit = bounce ? Math.min(length * .24, 88) : 0
	return { length, stride, limit, cross, vertical, effect, essential, extraX, extraY, travel, cos, sin, degrees: angle * 180 / Math.PI }
}

export type Geometry = ReturnType<typeof geometry>

/** 跟手表达式和松手时的末点采样用同一个起始斜率。 */
export const EDGE_RESISTANCE = .4

/** 画面和指示器沿各自的拖动方向换算越界距离，只对视觉位移做阻尼。 */
export function edgePull(excess: MotionExpression, pixelsPerPage: number, limit: number) {
	const over = excess.mul(pixelsPerPage * EDGE_RESISTANCE)
	// #ifdef WEB
	// 浏览器时间线需要常量除数。预先投影同一条阻尼曲线，保留合成层吸附。
	const points = [0, .125, .25, .5, .75, 1, 1.5, 2, 3, 5, 8, 14, 30, 100]
	const stops = points.slice(1).reverse().map(x => -x).concat(points)
	return over.div(limit).map(stops, stops.map(k => limit * k / (1 + Math.abs(k))))
	// #endif
	// #ifndef WEB
	return over.mul(limit).div(over.abs().add(limit))
	// #endif
}

/** 平移的页位是可更新的运动值，翻页只移交物理页位。两页循环按拖动方向复用同一张邻页。 */
export function bindPage(scene: MotionSceneBuilder, nodes: PageNodes, offset: number, twoWay: boolean,
	progress: MotionExpression, box: Geometry, slot?: MotionExpression, pull?: MotionExpression) {
	const { vertical, effect, length } = box
	let side: MotionOperand = slot ?? offset
	if (twoWay) {
		const direction = scene.when(progress.lt(0), -1, 1)
		side = slot ? scene.when(slot.eq(0), 0, direction) : offset ? direction : 0
	}
	const signed = progress.mul(-1).add(side).clamp(-1, 1)
	const distance = signed.abs()
	const { clip, body } = nodes

	if (effect === 'wipe' && offset) {
		// 沿裁切线的法向平移，四角始终在蒙版的横截面内。反向位移在旋转后的局部坐标系中计算。
		const move = signed.mul(box.travel)
		scene.bind(clip, {
			x: move.mul(vertical ? -box.sin : box.cos), y: move.mul(vertical ? box.cos : box.sin),
			rotate: box.degrees, scale: 1, opacity: 1
		})
		scene.bind(body, { x: vertical ? 0 : move.mul(-1), y: vertical ? move.mul(-1) : 0, rotate: -box.degrees })
	} else {
		const stack = effect === 'stack'
		const fade = effect === 'fade'
		const extent = stack ? (offset ? length + box.cross * .032 : length * .21) : fade || effect === 'wipe' ? 0 : box.stride
		const shift = signed.mul(extent)
		let move = shift
		if (pull && slot) move = shift.add(pull.mul(slot.abs().clamp(0, 1).mul(-1).add(1)))
		else if (pull && !offset) move = shift.add(pull)
		const blend = fade && offset ? distance.mul(distance).mul(distance.mul(2).sub(3)).add(1) : 1
		scene.bind(clip, {
			x: vertical ? 0 : move, y: vertical ? move : 0,
			rotate: stack && offset ? signed.mul(vertical ? -3.5 : 3.5) : 0,
			scale: stack && !offset ? distance.mul(-.16).add(1) : 1,
			opacity: stack && !offset ? distance.mul(-.6).add(1) : blend
		})
	}
	return signed
}

/** 无独立动效的内容跟随页容器，不占用额外的原生运动目标。 */
export function movesIndependently(layer: SwiperLayer, box: Geometry) {
	return !box.essential && ((box.effect === 'slide' && layer.factor !== 1) || layer.scale !== 1 ||
		layer.edgeScale !== 1 || layer.opacity !== 1 || layer.edgeOpacity !== 1)
}

/** Layer 位移补偿页面已有的位移，缩放和透明度独立按离中心的距离插值。 */
export function bindLayer(scene: MotionSceneBuilder, layer: SwiperLayer, signed: MotionExpression, box: Geometry) {
	const { effect, stride, vertical } = box
	const move = effect === 'slide' ? signed.mul(stride * (layer.factor - 1)) : 0
	const distance = signed.abs()
	// 完全淡出的前景错开出入场，避免叠化时两段文字互相覆盖、斜切时拼接出半句。
	const fade = layer.edgeOpacity === 0 && (effect === 'fade' || effect === 'wipe')
		? distance.mul(effect === 'fade' ? 2.2 : 2.5).clamp(0, 1) : distance
	scene.bind(layer.node, {
		x: vertical ? 0 : move, y: vertical ? move : 0,
		scale: distance.mul(layer.edgeScale - layer.scale).add(layer.scale),
		opacity: fade.mul(layer.edgeOpacity - layer.opacity).add(layer.opacity)
	})
}
