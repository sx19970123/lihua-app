import { computed } from 'vue'
import { MIO_DEFAULT_SIZE, normalizeMioSize } from '@/shared/mio/config/resolve'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import type { SegmentedProps } from '../types'

/** 原生和自绘共用禁用状态。自绘轮廓、触感和运动分别读取各自的偏好。 */
export function useSegmentedConfig(props: Readonly<SegmentedProps>) {
	const config = useMioComponentConfig('segmented')
	const reduced = useReducedMotion()
	const size = computed(() => normalizeMioSize(props.size) ?? config.get('size') ?? MIO_DEFAULT_SIZE)
	const round = computed(() => props.shape == null ? config.get('round') === true : props.shape === 'round')
	const disabled = computed(() => props.disabled ?? config.get('disabled') ?? false)
	const hover = computed(() => props.hover ?? config.get('hover') ?? true)
	const haptic = computed(() => props.haptic ?? config.get('haptic') ?? true)
	const essential = computed(() => reduced.value || (props.motion ?? config.get('motion')) === 'essential')
	const elastic = computed(() => !essential.value && (props.elastic ?? config.get('elastic') ?? true))
	return { size, round, disabled, hover, haptic, essential, elastic }
}
