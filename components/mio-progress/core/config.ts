import { computed } from 'vue'
import { MIO_DEFAULT_SIZE, normalizeMioSize } from '@/shared/mio/config/resolve'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import type { MioProgressProps } from '../types'

/** 各字段按需继承。显式 false 可以关闭上层开启的交互、读数和脉冲。 */
export function useProgressConfig(props: Readonly<MioProgressProps>) {
	const config = useMioComponentConfig('progress')
	const size = computed(() => normalizeMioSize(props.size) ?? config.get('size') ?? MIO_DEFAULT_SIZE)
	const thick = computed(() => props.thick ?? config.get('thick') ?? false)
	const pressable = computed(() => !thick.value && (props.pressable ?? config.get('pressable') ?? true))
	const showValue = computed(() => props.showValue ?? config.get('showValue') ?? true)
	const pulse = computed(() => props.pulse ?? config.get('pulse') ?? false)
	const full = computed(() => (props.motion ?? config.get('motion')) !== 'essential')
	const color = computed(() => props.color ?? config.get('color') ?? 'primary')
	const trackColor = computed(() => props.trackColor ?? config.get('trackColor') ?? '')
	return { size, thick, pressable, showValue, pulse, full, color, trackColor }
}
