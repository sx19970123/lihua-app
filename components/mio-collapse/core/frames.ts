import type { ComponentInternalInstance } from 'vue'
// #ifdef MP-WEIXIN
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
import type { MioCollapseFrame } from '../types'

type FrameHandler = (frame: MioCollapseFrame) => void

/** 每段过渡只检查一次订阅。没有订阅时不创建逐帧负载。 */
export function createCollapseFrames(instance: ComponentInternalInstance | null, emit: FrameHandler) {
	let subscribed = false
	let targetHeight: number | null = null

	/** 微信将事件编译为 WXML 绑定，只有绑定的处理器才会取出 uni-app 的参数。 */
	function start(height: number, to: number) {
		if (targetHeight != null) {
			if (Math.abs(targetHeight - to) > 1e-7) update(height, to)
			return
		}
		targetHeight = to
		// #ifdef MP-WEIXIN
		type Scope = { triggerEvent: (name: string, detail: { __args__: MioCollapseFrame[] }) => void }
		const scope = instance?.proxy ? weixinScope(instance.proxy) as Partial<Scope> : null
		if (scope?.triggerEvent) {
			let args: MioCollapseFrame[] | undefined
			scope.triggerEvent('resizeFrame', {
				get __args__() {
					return args ??= [{ phase: 'start', height, targetHeight: to }]
				}
			})
			subscribed = args != null
			return
		}
		// #endif
		// Vapor 的原始参数和 Vue 节点分别保存模板监听器。
		type Listeners = { onResizeFrame?: unknown, onResizeFrameOnce?: unknown }
		const vapor = instance as { rawValues?: Listeners, rawProps?: Listeners } | null
		const props = instance?.vnode?.props
		subscribed = !!(vapor?.rawValues?.onResizeFrame ?? vapor?.rawProps?.onResizeFrame ?? props?.onResizeFrame)
		if (subscribed || props?.onResizeFrameOnce) emit({ phase: 'start', height, targetHeight })
	}

	/** 目标可以在原时间线上改变。等高重新入场也需要进度通知。 */
	function update(height: number, to: number) {
		if (!subscribed) return
		targetHeight = to
		emit({ phase: 'update', height, targetHeight })
	}

	/** 先释放订阅状态，允许接收方在完成回调里立即请求下一轮。 */
	function finish(height: number, phase: 'end' | 'cancel') {
		const target = targetHeight
		targetHeight = null
		if (!subscribed || target == null) return
		subscribed = false
		emit({ phase, height, targetHeight: phase === 'end' ? height : target })
	}

	return { start, update, finish }
}
