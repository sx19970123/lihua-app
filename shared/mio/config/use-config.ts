import { inject } from 'vue'
import { MIO_CONFIG_KEY, type MioConfigScope } from './context'
import { resolveMioConfigField, type MioConfigFields, type MioConfigTarget } from './resolve'
import type { MioComponentConfig } from './types/components'

/** 在 setup 中取得最近的作用域。未安装插件且没有局部配置时允许缺省。 */
export function useMioConfigScope(): MioConfigScope | undefined {
	return inject<MioConfigScope | undefined>(MIO_CONFIG_KEY, undefined)
}

/** 内部复用已注入的作用域，组合组件可在同一作用域内比较字段来源。 */
export function createMioConfigReader<C extends MioConfigTarget>(scope: MioConfigScope | undefined, component: C) {
	return {
		/** 未指定时返回 undefined，保留组件自身的默认行为。 */
		get<K extends keyof MioConfigFields<C>>(field: K): MioConfigFields<C>[K] | undefined {
			return resolveMioConfigField(scope, component, field)?.value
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
