import type { MioConfigScope } from './context'
import { getMioConfigPath, type MioPlatformKey } from './platform'
import type { MioSize } from './types/base'
import type { MioComponentConfig } from './types/components'
import type { MioGlobalConfig } from './types/global'
import type { WithPlatform } from './types/platform'

export const MIO_DEFAULT_SIZE: MioSize = 'medium'

export type MioConfigTarget = keyof MioComponentConfig | undefined
export type MioConfigFields<C extends MioConfigTarget> = C extends keyof MioComponentConfig
	? Omit<NonNullable<MioComponentConfig[C]>, 'platform'>
	: MioGlobalConfig

/** depth 从最近的作用域算起，0 表示本层。省略组件或平台分别表示公共配置或通用值。 */
export interface MioConfigSource {
	depth: number
	component?: keyof MioComponentConfig
	platform?: MioPlatformKey
}

type MioConfigMatch<V> = {
	value: V
	source: V extends object ? Partial<Record<keyof V, MioConfigSource>> : MioConfigSource
}

// 仅公共字段允许回到作用域根查找，避免把宿主对象上的同名属性当作组件专属配置。
const globalFields: Record<keyof MioGlobalConfig, true> = {
	size: true, round: true, disabled: true, readonly: true,
	motion: true, frameRate: true, haptic: true, theme: true
}

// 组合字段按子项继承，新增或移除子项时由配置类型校验。
const themeParts = Object.keys({
	primary: true, success: true, warning: true, danger: true
} satisfies Record<keyof NonNullable<MioGlobalConfig['theme']>, true>)
const avatarParts = Object.keys({
	shape: true, radius: true, borderWidth: true, borderColor: true
} satisfies Record<keyof NonNullable<MioConfigFields<'avatarGroup'>['avatarProps']>, true>)

/** 只归一化已经指定的公共档位，省略时留给上层或组件自身决定。 */
export function normalizeMioSize(value: unknown): MioSize | undefined {
	if (value === undefined) return undefined
	return value === 'small' || value === 'medium' || value === 'large' ? value : MIO_DEFAULT_SIZE
}

/** 看命中值的来源，公共 size 即使被头像读取也只接受公共三档。 */
function normalizeSize(value: unknown, component?: keyof MioComponentConfig) {
	if (component === 'avatar' || component === 'avatarGroup') {
		if (value === 'xl' || (typeof value === 'number' && Number.isFinite(value) && value > 0)) return value
	}
	return normalizeMioSize(value)
}

/** 在一个配置对象中按平台顺序找一个叶子值。 */
function matchField(
	config: WithPlatform<object>, path: readonly (MioPlatformKey | undefined)[],
	field: string, part: string | undefined, depth: number, component?: keyof MioComponentConfig
) {
	for (const platform of path) {
		const target = platform === undefined ? config : config.platform?.[platform]
		if (target === undefined) continue
		const raw = (target as Record<string, unknown>)[field]
		const value = part === undefined ? raw : (raw as Record<string, unknown> | undefined)?.[part]
		if (value !== undefined) {
			return { value: field === 'size' ? normalizeSize(value, component) : value, source: { depth, component, platform } }
		}
	}
}

/** 每层先查组件的全部平台，再查公共配置。命中即停，避免订阅被遮盖的父级值。 */
function findField(
	scope: MioConfigScope | undefined, component: MioConfigTarget, field: string,
	path: readonly (MioPlatformKey | undefined)[], part?: string
) {
	let depth = 0
	for (let current = scope; current; current = current.parent, depth++) {
		const config = current.getConfig()
		if (config === undefined) continue
		const own = component === undefined ? undefined : config[component]
		if (own !== undefined) {
			const hit = matchField(own, path, field, part, depth, component)
			if (hit) return hit
		}
		if (globalFields[field as keyof MioGlobalConfig] === true) {
			const hit = matchField(config, path, field, part, depth)
			if (hit) return hit
		}
	}
}

/** 按需查找一个字段。组合字段的每一项都有独立来源，全部缺省时不生成空配置。 */
export function resolveMioConfigField<C extends MioConfigTarget, K extends keyof MioConfigFields<C>>(
	scope: MioConfigScope | undefined, component: C, field: K, platform?: MioPlatformKey
): MioConfigMatch<Exclude<MioConfigFields<C>[K], undefined>> | undefined
export function resolveMioConfigField(
	scope: MioConfigScope | undefined, component: MioConfigTarget, field: string, platform?: MioPlatformKey
) {
	const path = getMioConfigPath(platform)
	if (field !== 'theme' && field !== 'avatarProps') return findField(scope, component, field, path)

	const parts = field === 'theme' ? themeParts : avatarParts
	const value: Record<string, unknown> = {}
	const source: Record<string, MioConfigSource> = {}
	let found = false
	for (const part of parts) {
		const hit = findField(scope, component, field, path, part)
		if (!hit) continue
		value[part] = hit.value
		source[part] = hit.source
		found = true
	}
	return found ? { value, source } : undefined
}
