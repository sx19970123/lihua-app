import { computed, getCurrentInstance, onBeforeUpdate, ref } from 'vue'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
// #ifdef MP-WEIXIN
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
import type { MioSwiperEffect, MioSwiperProps } from '../types'
import { MIO_SWIPER_DURATION_MS, pageIndex } from './window'

/** 只有页面订阅了进度才登记 Motion 事件。 */
export function useProgressListener(emit: (position: number) => void) {
	const instance = getCurrentInstance()
	// #ifdef WEB
	// 两种 Web 渲染器都跟踪已声明的事件属性。仍由 emit 派发，不直接调用监听器。
	const listening = computed(() => !!instance?.props.onProgress)
	return { listening, progress: emit }
	// #endif
	// #ifdef MP-WEIXIN
	// 微信把监听器编译进 WXML。用第一条真实进度检查模板有没有取参数，不能额外派发探测值。
	const listening = ref(true)
	let checked = false
	function progress(position: number) {
		if (!listening.value) return
		if (checked) return emit(position)
		type Scope = { triggerEvent(name: string, detail: { __args__: number[] }): void }
		const scope = instance?.proxy ? weixinScope(instance.proxy) as Partial<Scope> : null
		if (!scope?.triggerEvent) return emit(position)
		checked = true
		let args: number[] | undefined
		scope.triggerEvent('progress', { get __args__() { return args ??= [position] } })
		listening.value = args != null
	}
	return { listening, progress }
	// #endif
	// #ifndef MP-WEIXIN || WEB
	/** App 的模板事件可在组件存活期间增删。 */
	function subscribed() {
		const vapor = instance as { rawValues?: { onProgress?: unknown }, rawProps?: { onProgress?: unknown } } | null
		return !!(vapor?.rawValues?.onProgress ?? vapor?.rawProps?.onProgress ?? instance?.vnode?.props?.onProgress)
	}
	const listening = ref(subscribed())
	onBeforeUpdate(() => { listening.value = subscribed() })
	return { listening, progress: emit }
	// #endif
}

/** 应用、平台和局部偏好按字段继承，系统减少动态效果优先。 */
export function useSwiperConfig(props: MioSwiperProps) {
	const config = useMioComponentConfig('swiper')
	const reduced = useReducedMotion()
	const essential = computed(() => reduced.value || (props.motion ?? config.get('motion')) === 'essential')
	const frameRate = computed(() => props.frameRate ?? config.get('frameRate'))
	const effect = computed<MioSwiperEffect>(() => {
		const mode = props.effect
		return !essential.value && (mode === 'fade' || mode === 'wipe' || mode === 'stack') ? mode : 'slide'
	})
	const milliseconds = computed(() => Math.max(0, pageIndex(props.duration, MIO_SWIPER_DURATION_MS)))
	const bounce = computed(() => !essential.value && (props.bounce ?? config.get('bounce') ?? true))
	const indicatorDraggable = computed(() => props.indicatorDraggable ?? config.get('indicatorDraggable') ?? true)
	const haptic = computed(() => props.haptic ?? config.get('haptic') ?? true)
	return { essential, frameRate, effect, milliseconds, bounce, indicatorDraggable, haptic }
}
