import type { MioConfigScope } from './context'
import type { MioPlatformKey } from './platform'
import type { MioComponentConfig } from './types/components'

let warnings: WeakMap<MioConfigScope, Set<string>> | undefined

/** 仅校验配置树的对象节点。开发时，每个作用域的同一路径最多提示一次。 */
export function isConfigNode(value: unknown, scope: MioConfigScope, component?: keyof MioComponentConfig,
	platform?: MioPlatformKey, field?: string): value is Record<string, unknown> {
	if (value === undefined) return false
	if (value !== null && typeof value === 'object' && !Array.isArray(value)) return true
	if (process.env.NODE_ENV !== 'production') {
		const path = 'config' + (component ? '.' + component : '') + (platform ? '.platform.' + platform : '')
			+ (field ? '.' + field : '')
		warnings ??= new WeakMap()
		let paths = warnings.get(scope)
		if (!paths) {
			paths = new Set()
			warnings.set(scope, paths)
		}
		if (!paths.has(path)) {
			paths.add(path)
			console.warn('[mio-config] ' + path + ' 应为配置对象，已跳过。撤销配置请使用 undefined。')
		}
	}
	return false
}
