import { inject } from 'vue'
import { MIO_CONFIG_KEY, type MioConfigScope } from './context'
import { resolveMioConfigField, type MioConfigFields, type MioConfigTarget } from './resolve'
import type { MioComponentConfig } from './types/components'

/** 在 setup 中取得最近的作用域。未安装插件且没有局部配置时允许缺省。 */
export function useMioConfigScope(): MioConfigScope | undefined {
	return inject<MioConfigScope | undefined>(MIO_CONFIG_KEY, undefined)
}

/** 只在 setup 注入一次，在调用方的 computed 或 watch 中读取具体字段并跟踪依赖。 */
function useConfigReader<C extends MioConfigTarget>(component: C) {
	const scope = useMioConfigScope()
	return {
		/** 未指定时返回 undefined，保留组件自身的默认行为。 */
		get<K extends keyof MioConfigFields<C>>(field: K): MioConfigFields<C>[K] | undefined {
			return resolveMioConfigField(scope, component, field)?.value
		}
	}
}

/** 读取公共偏好和主题。 */
export function useMioConfig() {
	return useConfigReader(undefined)
}

/** 只开放该组件在配置索引中声明的字段。 */
export function useMioComponentConfig<C extends keyof MioComponentConfig>(component: C) {
	return useConfigReader(component)
}
