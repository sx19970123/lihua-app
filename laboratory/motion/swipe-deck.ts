import type { Motion, MotionScene } from '@/shared/mio/motion/types'

export interface DeckNodes {
	area: UniElement
	front: UniElement
	back: UniElement
	left: UniElement
	right: UniElement
	down: UniElement
}

/** 方向、同分优先级和选择的含义都由示例声明。命中后等待调试页复位。 */
export function bindDeck(fx: Motion, nodes: DeckNodes, threshold: number, exit: number,
	choose: (key: string) => void, fail: (reason: string) => void, onView?: (data: string) => void): MotionScene {
	return fx.scene(s => {
		const pan = s.pan(nodes.area, { onView })
		const across = pan.x.abs()
		const horizontal = across.gte(pan.y)
		const left = horizontal.and(pan.x.lt(0))
		const right = horizontal.and(pan.x.gt(0))
		const down = pan.y.gt(across)
		const progress = across.map([0, threshold], [0, 1])
		const drop = pan.y.map([0, threshold], [0, 1])
		s.bind(nodes.front, { x: pan.x, y: pan.y, rotate: pan.x.map([-120, 120], [-16, 16]) })
		s.bind(nodes.back, {
			scale: pan.distance.map([0, 120], [.955, 1]),
			y: pan.distance.map([0, 120], [11, 0])
		})
		s.bind(nodes.left, { opacity: s.when(pan.dragging.and(left), progress, 0) })
		s.bind(nodes.right, { opacity: s.when(pan.dragging.and(right), progress, 0) })
		s.bind(nodes.down, { opacity: s.when(pan.dragging.and(down), drop, 0) })
		pan.release({
			cases: [
				{ when: left.and(across.gte(threshold)), key: '左', to: { x: -exit }, lock: true },
				{ when: right.and(across.gte(threshold)), key: '右', to: { x: exit }, lock: true },
				{ when: down.and(pan.y.gte(threshold)), key: '下', to: { y: exit }, lock: true }
			],
			fallback: { key: 'restore', to: { x: 0, y: 0 }, spring: { stiffness: 260, damping: 22 } }
		})
		pan.on('release', event => { if (event.key !== 'restore') choose(event.key) })
	}, { onError: fail })
}
