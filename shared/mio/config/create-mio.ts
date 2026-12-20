import { unref, type App, type Ref } from 'vue'
import { createMioConfigScope, MIO_CONFIG_KEY } from './context'
import type { MioConfig } from './types/index'

/** 传入普通对象、响应式对象或可整体替换的配置引用。 */
export function createMio(options?: MioConfig | Ref<MioConfig | undefined>) {
	return {
		/** 每个应用独立创建根作用域，消费字段时再读取最新配置。 */
		install(app: App) {
			app.provide(MIO_CONFIG_KEY, createMioConfigScope(() => unref(options)))
		}
	}
}
