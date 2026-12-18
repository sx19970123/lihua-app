import type { PanDriver, PanFrame, PanPlan } from '../../gesture/pan'
import type { TouchInput } from '../../gesture/contact'

type Message = { id: number } & (PanFrame | { phase: 'touch', event: 'down' | 'move' | 'up' | 'abort', x: number, y: number })

let serial = 0
const listeners = new Map<number, (event: Message) => void>()

/** 模板只暴露一个入口。替换、卸载后旧视图层的回调会被忽略。 */
export function onMotionPan(message: Message) {
	listeners.get(message.id)?.(message)
}

export function attachWeixinPan(targets: UniElement[], plan: PanPlan, receive: (frame: PanFrame) => void,
	touch: TouchInput, interrupt: () => void, send: (data: string) => void, script: boolean, reason: string): PanDriver {
	const id = ++serial
	const nodes = targets.map(node => typeof node.getAttribute === 'function' ? node.getAttribute('id') : null)
	const valid = nodes.every(name => name && /^[a-zA-Z_][\w-]*$/.test(name)) && new Set(nodes).size === nodes.length
	let fallback = script || !valid
	listeners.set(id, message => {
		if (message.phase !== 'touch') {
			if (!fallback) receive(message)
			return
		}
		fallback = true
		const { event, x, y } = message
		if (event === 'down') touch.down(0, x, y)
		else if (event === 'move') touch.move(x, y)
		else if (event === 'up') touch.up(x, y)
		else touch.cancel()
	})
	try {
		send(JSON.stringify(fallback ? { id } : { id, nodes, ...plan }))
	} catch (error) {
		listeners.delete(id)
		throw error
	}
	return {
		get path() { return fallback ? 'script' : 'weixin' },
		get reason() { return fallback ? script ? reason : '微信视图层无法取得整组手势节点' : null },
		dispose() {
			listeners.delete(id)
			interrupt()
			send('')
		}
	}
}
