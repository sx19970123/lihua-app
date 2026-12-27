import type { InjectionKey } from 'vue'
// #ifdef MP-WEIXIN
import { getCurrentInstance } from 'vue'
// #endif

/** 一页内所有图层共用父轮播的运动值。节点和数值快照只在布局或配置变化时登记。 */
export interface SwiperLayer {
	node: UniElement
	factor: number
	scale: number
	edgeScale: number
	opacity: number
	edgeOpacity: number
}

export type RegisterSwiperLayer = (layer: SwiperLayer) => () => void
export const SWIPER_LAYER_KEY: InjectionKey<RegisterSwiperLayer> = Symbol('mio-swiper-layer')

// #ifdef MP-WEIXIN
// 微信把作用域插槽的 Vue 父级指向轮播，实际视图事件仍会经过所在页。
// 只在挂载和参数变更时通过数字编号认领节点，避免跨视图层传函数或运动对象。
let sequence = 0
const awaiting = new Map<number, (register: RegisterSwiperLayer) => void>()

/** 找不到注入页时沿实际视图树登记。卸载前清理尚未收到响应的请求。 */
export function useProjectedLayer(): RegisterSwiperLayer {
	const instance = getCurrentInstance()?.proxy as {
		$scope?: { triggerEvent(name: string, detail: { token: number }, options: { bubbles: boolean, composed: boolean }): void }
	} | null
	return layer => {
		const token = ++sequence
		let remove: (() => void) | undefined
		awaiting.set(token, register => { remove = register(layer) })
		instance?.$scope?.triggerEvent('mioswiperlayer', { token }, { bubbles: true, composed: true })
		return () => {
			awaiting.delete(token)
			remove?.()
		}
	}
}

/** 仅由最近的页认领一次，嵌套轮播不会重复绑定。 */
export function acceptProjectedLayer(token: number, register: RegisterSwiperLayer) {
	const accept = awaiting.get(token)
	awaiting.delete(token)
	accept?.(register)
}
// #endif
