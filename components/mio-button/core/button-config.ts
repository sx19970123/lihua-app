import { computed } from 'vue'
import { MIO_DEFAULT_SIZE, normalizeMioSize } from '@/shared/mio/config/resolve'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import type { ButtonProps } from '../types'

/** 显式属性优先，缺省时才订阅对应的配置字段。颜色未指定时由样式模块按 type 选取。 */
export function useButtonConfig(props: Readonly<ButtonProps>) {
	const config = useMioComponentConfig('button')
	const size = computed(() => normalizeMioSize(props.size) ?? config.get('size') ?? MIO_DEFAULT_SIZE)
	const round = computed(() => props.round ?? config.get('round') ?? false)
	const disabled = computed(() => props.disabled ?? config.get('disabled') ?? false)
	const opticalAlignment = computed(() => props.opticalAlignment ?? config.get('opticalAlignment') ?? true)
	const color = computed(() => props.color ?? config.get('color'))
	return { size, round, disabled, opticalAlignment, color }
}
