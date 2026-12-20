import { computed } from 'vue'
import { MIO_DEFAULT_SIZE, normalizeMioSize } from '@/shared/mio/config/resolve'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import type { SwitchProps } from '../types'

/** 所有交互路径共用同一套配置，只有自绘分支消费形变和轻震偏好。 */
export function useSwitchConfig(props: Readonly<SwitchProps>) {
	const config = useMioComponentConfig('switch')
	const size = computed(() => normalizeMioSize(props.size) ?? config.get('size') ?? MIO_DEFAULT_SIZE)
	const thumbShape = computed(() => props.thumbShape ?? (config.get('round') === false ? 'circle' : 'capsule'))
	const disabled = computed(() => props.disabled ?? config.get('disabled') ?? false)
	const readonly = computed(() => props.readonly ?? config.get('readonly') ?? false)
	const locked = computed(() => disabled.value || readonly.value)
	const haptic = computed(() => props.haptic ?? config.get('haptic') ?? true)
	const essential = computed(() => config.get('motion') === 'essential')
	const frameRate = computed(() => config.get('frameRate'))
	const elastic = computed(() => !essential.value && (props.elastic ?? config.get('elastic') ?? true))
	const maxStretch = computed(() => {
		if (essential.value) return 0
		const limit = props.maxStretch ?? config.get('maxStretch') ?? 12
		return Number.isFinite(limit) ? Math.max(0, limit) : 12
	})
	const checkedColor = computed(() => props.checkedColor ?? config.get('checkedColor') ?? 'primary')
	const uncheckedColor = computed(() => props.uncheckedColor ?? config.get('uncheckedColor'))
	const thumbColor = computed(() => props.thumbColor ?? config.get('thumbColor'))
	return { size, thumbShape, disabled, readonly, locked, haptic, essential, frameRate, elastic, maxStretch,
		checkedColor, uncheckedColor, thumbColor }
}

export type ResolvedSwitchConfig = ReturnType<typeof useSwitchConfig>
