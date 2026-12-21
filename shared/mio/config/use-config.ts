import { computed, inject, type ComputedRef } from 'vue'
import { MIO_CONFIG_KEY, type MioConfigScope } from './context'
import { readMioConfigLayer, readMioConfigParts, READ_DIRECT, type MioConfigFields, type MioConfigTarget } from './resolve'
import type { MioComponentConfig } from './types/components'

// 计算结果只随作用域存活。不同子树继承同一上层时也可复用上层的解析。
const fields = new WeakMap<MioConfigScope, Map<string, ComputedRef<unknown>>>()

/** 只为实际用到的字段创建计算属性，避免捕获第一个消费组件的状态。 */
function readLayer(scope: MioConfigScope, component: MioConfigTarget, field: string) {
	const owner = scope.owner
	if (!owner?.active) return readMioConfigLayer(scope, component, field, 'direct')
	const key = component === undefined ? field : component + '.' + field
	let entries = fields.get(scope)
	if (!entries) {
		entries = new Map()
		fields.set(scope, entries)
	}
	let entry = entries.get(key)
	if (!entry) {
		entry = owner.run(() => computed(() => readMioConfigLayer(scope, component, field, 'cached')))
		if (!entry) return readMioConfigLayer(scope, component, field, 'direct')
		entries.set(key, entry)
	}
	const value = entry.value
	return value === READ_DIRECT ? readMioConfigLayer(scope, component, field, 'direct') : value
}

/** 在 setup 中取得最近的作用域。未安装插件且没有局部配置时允许缺省。 */
export function useMioConfigScope(): MioConfigScope | undefined {
	const scope = inject<MioConfigScope | undefined>(MIO_CONFIG_KEY, undefined)
	return scope?.acquire?.() ?? scope
}

/** 内部复用已注入的作用域，组合组件可在同一作用域内比较字段来源。 */
export function createMioConfigReader<C extends MioConfigTarget>(scope: MioConfigScope | undefined, component: C) {
	return {
		/** 未指定时返回 undefined，保留组件自身的默认行为。 */
		get<K extends keyof MioConfigFields<C>>(field: K): MioConfigFields<C>[K] | undefined {
			if (!scope || typeof field !== 'string') return undefined
			if (field === 'theme' || field === 'avatarProps') {
				return readMioConfigParts(scope, component, field) as MioConfigFields<C>[K]
			}
			for (let current: MioConfigScope | undefined = scope; current; current = current.parent) {
				const value = readLayer(current, component, field)
				if (value !== undefined) return value as MioConfigFields<C>[K]
			}
		}
	}
}

/** 读取公共偏好和主题。 */
export function useMioConfig() {
	return createMioConfigReader(useMioConfigScope(), undefined)
}

/** 只开放该组件在配置索引中声明的字段。 */
export function useMioComponentConfig<C extends keyof MioComponentConfig>(component: C) {
	return createMioConfigReader(useMioConfigScope(), component)
}
