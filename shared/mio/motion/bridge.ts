import { compileLayers } from './keyframes'
import { currentValues, transforms } from './properties'
import type { Backend } from './engine'
import type { Input, Phase } from './drag-plan'

interface Bridge {
	prepareMotionNode(id: string, element: UniElement): boolean
	playMotion(id: string, data: string, done: (error: string) => void): boolean
	stopMotion(id: string): number | null
	listenMotionDrags(input: (id: string, phase: string, value: number, speed: number) => void): void
	bindMotionDrag(id: string, area: UniElement, data: string): boolean
	setMotionDrag(id: string, value: number): void
}

let sequence = 0
const prefix = 'motion.' + Date.now() + '.'

/** 先解析全部目标，再一次性启动整组。任何一步拒绝都撤销已暂存的目标。 */
export function createBridge(plugin: Bridge): Backend {
	const listeners = new Map<string, Input>()
	let listening = false

	function prepare(elements: UniElement[], launch: (id: string) => boolean) {
		const id = prefix + ++sequence
		let accepted = false
		let staged = false
		try {
			for (const element of elements) {
				if (!plugin.prepareMotionNode(id, element)) return null
				staged = true
			}
			accepted = launch(id)
			return accepted ? id : null
		} finally {
			if (!accepted && staged) stop(id)
		}
	}

	function stop(id: string) {
		listeners.delete(id)
		return plugin.stopMotion(id)
	}

	return {
		path: 'ios',
		submit(plan, position, backwards, end) {
			const payload = compileLayers(plan, position, backwards)
			if (typeof payload === 'string') return payload
			const { elements, ...frames } = payload
			const data = JSON.stringify(frames)
			let ended = false
			const id = prepare(elements, key => plugin.playMotion(key, data, error => {
				ended = true
				end(error || undefined)
			}))
			if (!id) return 'iOS 无法取得全部宿主视图或启动动画'
			return () => { if (!ended) stop(id) }
		},
		bind(area, plan, input) {
			if (!listening) {
				// 回调在整个插件中只注册一次，不让 keepAlive 持有页面或已销毁的节点。
				plugin.listenMotionDrags((id, phase, value, speed) => {
					listeners.get(id)?.(phase as Phase, value, speed)
				})
				listening = true
			}
			const layers = plan.layers.map(({ target, mappings }) => {
				const values = currentValues(target)
				return { base: transforms.map(key => values[key]), mappings }
			})
			const data = JSON.stringify({ ...plan, layers })
			const id = prepare(plan.layers.map(layer => layer.target), key => {
				listeners.set(key, input)
				return plugin.bindMotionDrag(key, area, data)
			})
			if (!id) return 'iOS 手势区域或联动视图不可用'
			return {
				set: value => plugin.setMotionDrag(id, value),
				dispose: () => stop(id)
			}
		}
	}
}
