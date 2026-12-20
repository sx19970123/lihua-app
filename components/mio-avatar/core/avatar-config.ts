import { computed } from 'vue'
import { createAvatarAppearance } from '@/shared/mio/avatar-appearance'
import type { AvatarGroupContext } from '@/shared/mio/avatar-context'
import { createMioConfigReader, useMioConfigScope } from '@/shared/mio/config/use-config'
import { resolveAvatarBorderWidth, resolveAvatarSize } from './avatar-layout'
import type { AvatarProps } from '../types'

/** 显式属性可覆盖组设置。默认成员使用组实际直径，布局与命中区由组统一计算。 */
export function useAvatarConfig(props: Readonly<AvatarProps>, group: AvatarGroupContext | null) {
	const scope = useMioConfigScope()
	const config = createMioConfigReader(scope, 'avatar')
	const appearance = group?.appearanceFor?.(scope) ?? group ?? createAvatarAppearance(scope)
	const size = computed(() => resolveAvatarSize(props.size ?? group?.size.value ?? config.get('size')))
	const shape = computed(() => props.shape ?? appearance.shape.value ?? 'circle')
	const radius = computed(() => props.radius ?? (props.shape === undefined ? appearance.radius.value : undefined))
	const borderWidth = computed(() => resolveAvatarBorderWidth(props.borderWidth ?? appearance.borderWidth.value, size.value))
	const borderColor = computed(() => props.borderColor ?? appearance.borderColor.value)
	const background = computed(() => props.background ?? config.get('background'))
	const color = computed(() => props.color ?? config.get('color'))
	const essential = computed(() => config.get('motion') === 'essential')
	return { size, shape, radius, borderWidth, borderColor, background, color, essential }
}
