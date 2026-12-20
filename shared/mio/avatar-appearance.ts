import { computed } from 'vue'
import type { AvatarAppearance } from './avatar-context'
import type { MioConfigScope } from './config/context'
import { getMioConfigPath } from './config/platform'
import { resolveMioConfigField, type MioConfigSource, type MioConfigFields } from './config/resolve'

type GroupProps = Pick<MioConfigFields<'avatarGroup'>, 'avatarProps'>
type Appearance = NonNullable<GroupProps['avatarProps']>

/** 先比作用域，同层组专属外观优先，最后区分具体平台、平台类别和通用值。 */
function higher(a: MioConfigSource, b: MioConfigSource) {
	if (a.depth !== b.depth) return a.depth < b.depth
	if (a.component !== b.component) return a.component === 'avatarGroup'
	const path = getMioConfigPath()
	return path.indexOf(a.platform) < path.indexOf(b.platform)
}

/** 组内共用解析结果。只有插槽中另设 Provider 时才需要按子项作用域重新计算。 */
export function createAvatarAppearance(scope: MioConfigScope | undefined, groupProps?: GroupProps): AvatarAppearance {
	const group = groupProps && computed(() => resolveMioConfigField(scope, 'avatarGroup', 'avatarProps'))
	function match<K extends keyof Appearance>(key: K) {
		const defaults = group?.value
		const source = defaults?.source[key]
		const own = source?.depth === 0 ? undefined : resolveMioConfigField(scope, 'avatar', key)
		if (source && (!own || higher(source, own.source))) return { value: defaults.value[key], source }
		return own
	}
	const shape = computed(() => match('shape'))
	return {
		shape: computed(() => groupProps?.avatarProps?.shape ?? shape.value?.value),
		radius: computed(() => {
			const props = groupProps?.avatarProps
			if (props?.radius !== undefined || props?.shape !== undefined) return props.radius
			const radius = match('radius')
			// 较近的形状应能覆盖旧半径，同一来源显式指定的半径优先。
			if (radius && shape.value && higher(shape.value.source, radius.source)) return undefined
			return radius?.value
		}),
		borderWidth: computed(() => groupProps?.avatarProps?.borderWidth ?? match('borderWidth')?.value ?? (groupProps ? 2 : 0)),
		borderColor: computed(() => groupProps?.avatarProps?.borderColor ?? match('borderColor')?.value)
	}
}
