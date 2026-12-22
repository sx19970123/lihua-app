import { isReactive, isShallow } from 'vue'
import type { MioConfigScope } from './context'
import { isConfigNode } from './nodes'
import { getMioConfigPath, type MioPlatformKey } from './platform'
import type { MioSize } from './types/base'
import type { MioComponentConfig } from './types/components'
import type { MioGlobalConfig } from './types/global'
import type { WithPlatform } from './types/platform'

export const MIO_DEFAULT_SIZE: MioSize = 'medium'
export const READ_DIRECT = Symbol('mio-config-direct')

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
	source: V extends readonly unknown[] ? MioConfigSource
		: V extends object ? Partial<Record<keyof V, MioConfigSource>> : MioConfigSource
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

/** 普通对象和浅层代理允许调用方在下一次 get 时读到原地修改。 */
function tracksFields(node: object) {
	return isReactive(node) && !isShallow(node)
}

interface Parts {
	keys: readonly string[]
	value: Record<string, unknown>
	source?: Record<string, MioConfigSource>
	remaining: number
}

// 普通字段的两种读取方式只返回值。跨层组合或需要来源时才保留查找进度。
type Lookup = 'cached' | 'direct' | {
	path: ReturnType<typeof getMioConfigPath>
	depth: number
	parts?: Parts
}

/** 跨层补齐尚未命中的子项，不订阅已被覆盖的颜色或外观。 */
function collectParts(parts: Parts, raw: Record<string, unknown>, depth: number,
	component: MioConfigTarget, platform?: MioPlatformKey) {
	for (const key of parts.keys) {
		if (parts.value[key] !== undefined) continue
		const value = raw[key]
		if (value === undefined) continue
		parts.value[key] = value
		if (parts.source) parts.source[key] = { depth, component, platform }
		parts.remaining--
	}
}

/** 在一个配置对象中按具体平台、平台类别和通用值依次读取。 */
function matchField(scope: MioConfigScope, config: WithPlatform<object>, component: MioConfigTarget,
	field: string, lookup: Lookup) {
	const path = typeof lookup === 'object' ? lookup.path : getMioConfigPath()
	const overrides = path.length > 1 ? config.platform : undefined
	const platforms = isConfigNode(overrides, scope, component, undefined, 'platform') ? overrides : undefined
	if (lookup === 'cached' && platforms && !tracksFields(platforms)) return READ_DIRECT
	for (const platform of path) {
		const target = platform === undefined ? config : platforms?.[platform]
		if (platform !== undefined && !isConfigNode(target, scope, component, platform)) continue
		if (lookup === 'cached' && platform !== undefined && target && !tracksFields(target)) return READ_DIRECT
		const raw = (target as Record<string, unknown>)[field]
		if (raw === undefined) continue
		if (typeof lookup === 'object' && lookup.parts) {
			if (!isConfigNode(raw, scope, component, platform, field)) continue
			collectParts(lookup.parts, raw, lookup.depth, component, platform)
			if (lookup.parts.remaining === 0) return lookup.parts.value
			continue
		}
		const value = field === 'size' ? normalizeSize(raw, component) : raw
		if (typeof lookup !== 'object') return value
		return { value, source: { depth: lookup.depth, component, platform } }
	}
}

/** 每层先查组件的全部平台，再查公共配置。命中后不订阅被遮盖的父级值。 */
function matchLayer(scope: MioConfigScope, component: MioConfigTarget, field: string, lookup: Lookup) {
	const config = scope.getConfig()
	if (!isConfigNode(config, scope)) return
	if (lookup === 'cached' && !tracksFields(config)) return READ_DIRECT
	const own = component === undefined ? undefined : config[component]
	if (isConfigNode(own, scope, component)) {
		if (lookup === 'cached' && !tracksFields(own)) return READ_DIRECT
		const hit = matchField(scope, own, component, field, lookup)
		if (hit !== undefined) return hit
	}
	if (globalFields[field as keyof MioGlobalConfig] === true) {
		return matchField(scope, config, undefined, field, lookup)
	}
}

/** 读取单层的普通字段。未跟踪的输入由调用方直接读取，保留原始引用语义。 */
export function readMioConfigLayer(scope: MioConfigScope, component: MioConfigTarget, field: string, mode: 'cached' | 'direct') {
	return matchLayer(scope, component, field, mode)
}

/** 返回独立的组合值，只有需要比较优先级的调用方才传入来源表。 */
export function readMioConfigParts(scope: MioConfigScope | undefined, component: MioConfigTarget,
	field: 'theme' | 'avatarProps', source?: Record<string, MioConfigSource>, platform?: MioPlatformKey) {
	const keys = field === 'theme' ? themeParts : avatarParts
	const parts: Parts = { keys, value: {}, source, remaining: keys.length }
	const lookup: Lookup = { path: getMioConfigPath(platform), depth: 0, parts }
	for (let current = scope; current; current = current.parent, lookup.depth++) {
		if (matchLayer(current, component, field, lookup) !== undefined) break
	}
	return parts.remaining < keys.length ? parts.value : undefined
}

/** 同时返回值和来源。组合字段逐项记录来源，全部缺省时不生成空配置。 */
export function resolveMioConfigField<C extends MioConfigTarget, K extends keyof MioConfigFields<C>>(
	scope: MioConfigScope | undefined, component: C, field: K, platform?: MioPlatformKey
): MioConfigMatch<Exclude<MioConfigFields<C>[K], undefined>> | undefined
export function resolveMioConfigField(
	scope: MioConfigScope | undefined, component: MioConfigTarget, field: string, platform?: MioPlatformKey
): unknown {
	if (!scope) return undefined
	if (field === 'theme' || field === 'avatarProps') {
		const source = {}
		const value = readMioConfigParts(scope, component, field, source, platform)
		return value ? { value, source } : undefined
	}
	const lookup: Lookup = { path: getMioConfigPath(platform), depth: 0 }
	for (let current: MioConfigScope | undefined = scope; current; current = current.parent, lookup.depth++) {
		const hit = matchLayer(current, component, field, lookup)
		if (hit !== undefined) return hit
	}
}
