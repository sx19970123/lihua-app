import { computed, getCurrentInstance, onBeforeUpdate, ref, watch, type ComputedRef, type Ref } from 'vue'
import { isIOSAtLeast } from '@/utils/mio/components/platform'
import { resolveColors } from '@/utils/mio/components/color'
import type { SliderProps } from '../types'
import { MAX_STOP_INTERVALS, type createScale } from './scale'

type Scale = ReturnType<typeof createScale>

/** UIKit 的等分刻度含首尾两点。零表示交回自绘，避免截掉不足一步的末段。 */
function systemSteps(scale: Scale, stops: boolean): number {
	const { step, fullSteps: steps } = scale
	// 与自绘刻度使用相同上限。系统没有单独隐藏分档刻度的开关。
	if (stops) return steps <= MAX_STOP_INTERVALS ? steps : 0
	// 普通连续滑块按默认单位回传。Float 在 0...1 内须能区分相邻位置。
	return step === 1 && steps <= 2 ** 23 ? steps : 0
}

/** 原生分支只关心功能配置，轨内文案、形变、触感等由各自实现管理。 */
export function useNativeSlider(props: SliderProps, scale: ComputedRef<Scale>, values: Ref<number[]>,
	theme: Readonly<{ isDark: boolean }>) {
	const owner = getCurrentInstance()?.proxy
	const hasSlot = () => owner?.$slots.thumb != null || owner?.$slots.mark != null
	const custom = ref(hasSlot())
	onBeforeUpdate(() => { custom.value = hasSlot() })
	const supported = computed(() => isIOSAtLeast(26))
	const nativeFailed = ref(false)
	const nativeColors = computed(() => {
		const fill = resolveColors(props.color ?? 'primary', theme.isDark)
		return {
			fill: fill?.base ?? '', gradient: !!fill?.backgroundImage,
			track: resolveColors(props.trackColor ?? '', theme.isDark)?.base ?? '',
			thumb: resolveColors(props.thumbColor ?? '', theme.isDark)?.base ?? ''
		}
	})
	const nativeSteps = computed(() => {
		if (!props.useNative || !supported.value || props.mode === 'range' || props.vertical || props.reverse ||
			custom.value || props.marks?.length || nativeColors.value.gradient) return 0
		return systemSteps(scale.value, !!props.showStops)
	})
	watch(nativeSteps, () => { nativeFailed.value = false })
	const nativeActive = computed(() => nativeSteps.value > 0 && !nativeFailed.value)
	const nativeKey = computed(() => nativeActive.value
		? [scale.value.min, scale.value.max, scale.value.step, !!props.showStops].join('/') : '')
	const nativeIndex = computed(() => Math.round(scale.value.ratio(values.value[0]) * nativeSteps.value))
	return { nativeActive, nativeFailed, nativeSteps, nativeKey, nativeIndex, nativeColors }
}
