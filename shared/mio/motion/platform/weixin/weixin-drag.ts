import type { DragPlan, Gesture, Input, Phase } from '../../gesture/drag-plan'
import { currentValues, transforms } from '../../core/properties'
import type { TouchInput } from '../../gesture/contact'
import type { FollowPlan } from '../../gesture/follow'

type Message = { id: number, phase: Phase, value: number, position: number, speed: number }
	| { id: number, phase: 'touch', event: 'down' | 'move' | 'up' | 'abort', x: number, y: number }

let serial = 0
const receivers = new Map<number, (event: Message) => void>()

export type { FollowPlan, FollowSample } from '../../gesture/follow'

/** 视图层按像素画把手和色条，只把档位、越界以及手势交接时的连续位置送回控件。 */
export function followCommand(plan: FollowPlan, thumb: UniElement, fill: UniElement, frame: number) {
	const thumbId = typeof thumb.getAttribute === 'function' ? thumb.getAttribute('id') : null
	const fillId = typeof fill.getAttribute === 'function' ? fill.getAttribute('id') : null
	return JSON.stringify({ follow: plan, thumbId, fillId, frame })
}

/** 作为同一组件的公开方法供 WXS 调用。重绑、外部改值或卸载后不再接受上一轮消息。 */
export function onMotionDrag(event: Message) {
	receivers.get(event.id)?.(event)
}

export function attachWeixin(plan: DragPlan, input: Input, send: (data: string) => void,
	forced: boolean, touch: TouchInput, script: Gesture): Gesture {
	let id = 0
	let position = plan.initial
	const ids = plan.layers.map(({ target }) => typeof target.getAttribute === 'function' ? target.getAttribute('id') : null)
	let fallback = forced || ids.some(id => !id || !/^[a-zA-Z_][\w-]*$/.test(id))

	function receive(message: Message) {
		if (message.phase === 'touch') {
			// 任一联动目标不可用时，整个手势使用与其他端相同的触摸驱动。
			fallback = true
			const { event, x, y } = message
			if (event === 'down') touch.down(0, x, y)
			else if (event === 'move') touch.move(x, y)
			else if (event === 'up') touch.up()
			else touch.cancel()
			return
		}
		const { phase, value, speed } = message
		// 换档回调可以直接发起下一段补间，接管起点应保留手指的连续位置。
		position = message.position
		// 完成或系统取消时再同步逻辑层的样式和缓存，避免跟手期间反复 setData。
		if (phase === 'complete' || phase === 'cancel') script.set(value)
		input(phase, value, speed)
	}

	function configure(value: number) {
		receivers.delete(id)
		id = ++serial
		position = value
		const layers = fallback ? [] : plan.layers.map(({ target, mappings }, i) => {
			const values = currentValues(target)
			return { id: ids[i], base: transforms.map(key => values[key]), mappings }
		})
		receivers.set(id, receive)
		try {
			send(JSON.stringify({ ...plan, layers, id, initial: value }))
		} catch (error) {
			receivers.delete(id)
			throw error
		}
	}

	configure(position)
	return {
		get path() { return fallback ? 'script' as const : 'weixin' as const },
		get reason() { return fallback && !forced ? '微信视图层未找到全部联动目标' : null },
		set(value) {
			script.set(value)
			configure(value)
		},
		dispose() {
			receivers.delete(id)
			send('')
			if (!fallback) script.set(position)
			return script.dispose()
		}
	}
}
