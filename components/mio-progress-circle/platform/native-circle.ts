import { computed, ref, watch, watchEffect, type Ref } from 'vue'
import { bindProgressCircle, clearProgressCircle, updateProgressCircle } from '@/uni_modules/mio-native-progress-circle'
import { MIO_EMPHASIS, MIO_MASK_ALPHA } from '@/utils/mio/tokens'
import type { circleColors, circleMetrics } from '../core/presentation'
import type { MioProgressPhase } from '../types'

interface CircleOptions {
	attached: boolean
	visible: Readonly<Ref<boolean>>
	inView: Readonly<Ref<boolean>>
	phase: Readonly<Ref<MioProgressPhase>>
	value: Readonly<Ref<number>>
	ring: Readonly<Ref<boolean>>
	masked: Readonly<Ref<boolean>>
	metrics: Readonly<Ref<ReturnType<typeof circleMetrics>>>
	colors: Readonly<Ref<ReturnType<typeof circleColors>>>
}

/** 原生层持有帧时钟。这里只推送目标状态，退场结束后按本次任务卸载。 */
export function useAndroidCircle(options: CircleOptions, surface: Ref<UniElement | null>, center: Ref<UniElement | null>,
	enabled: Ref<boolean>, ended: Ref<boolean>) {
	const { attached, visible, inView, phase, value, ring, masked, metrics, colors } = options
	const active = computed(() => visible.value && inView.value)
	const handle = ref(0)
	let generation = 0
	enabled.value = true
	watch([phase, active], ([state, ready], [previous, wasReady]) => {
		if (state !== previous) generation++
		if (!attached || state !== 'completed') ended.value = false
		else if (!ready || !wasReady || !handle.value) ended.value = true
	}, { immediate: true })

	watch(surface, (element, _, cleanup) => {
		if (!element || !enabled.value) return
		let attempts = 0
		let timer: ReturnType<typeof setTimeout> | null = null
		let disposed = false
		function finish(token: number) {
			if (!disposed && phase.value === 'completed' && generation === token) ended.value = true
		}
		// 模板引用有时早于 Android 视图。旧基座缺少插件时整次回退，避免途中换画面。
		function bind() {
			if (disposed || !element) return
			try {
				const id = bindProgressCircle(element, attached, finish)
				if (id > 0) handle.value = id
				else if (++attempts < 4) timer = setTimeout(bind, 32)
				else enabled.value = false
			} catch { enabled.value = false }
		}
		bind()
		cleanup(() => {
			disposed = true
			if (timer != null) clearTimeout(timer)
			if (handle.value > 0) clearProgressCircle(handle.value)
			handle.value = 0
		})
	}, { flush: 'post' })

	watchEffect(() => {
		if (!enabled.value || !handle.value || ended.value) return
		const { side, diameter, stroke } = metrics.value
		const { color, trackColor } = colors.value
		try {
			updateProgressCircle(handle.value, center.value, generation, active.value, phase.value, value.value,
				side, diameter, stroke, ring.value, color, trackColor, MIO_EMPHASIS, masked.value ? MIO_MASK_ALPHA : 0)
		} catch { enabled.value = false }
	}, { flush: 'post' })
}
