import { computed, getCurrentInstance, onBeforeUpdate, ref } from 'vue'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import type { MioSwiperEffect, MioSwiperProps } from '../types'
import { MIO_SWIPER_DURATION_MS, pageIndex } from './window'

/** 只有页面订阅了进度才登记 Motion 事件。Vapor 使用原始参数，Vue 渲染器使用节点参数。 */
export function useProgressListener() {
	const instance = getCurrentInstance()
	/** 模板事件可以在组件存活期间增删。 */
	function subscribed() {
		// #ifdef MP-WEIXIN
		// 微信的视图事件在模板端分派，不一定出现在逻辑层的参数表中。
		return true
		// #endif
		// #ifndef MP-WEIXIN
		const vapor = instance as { rawValues?: { onProgress?: unknown }, rawProps?: { onProgress?: unknown } } | null
		return !!(vapor?.rawValues?.onProgress ?? vapor?.rawProps?.onProgress ?? instance?.vnode?.props?.onProgress)
		// #endif
	}
	const listening = ref(subscribed())
	onBeforeUpdate(() => { listening.value = subscribed() })
	return listening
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
	return { essential, frameRate, effect, milliseconds, bounce, indicatorDraggable }
}
