import { getCurrentScope, type EffectScope, type InjectionKey } from 'vue'
import type { MioConfig } from './types/index'

/** 每层保留读取入口，整体替换或撤销配置后仍能沿原作用域向上查找。 */
export interface MioConfigScope {
	readonly getConfig: () => MioConfig | undefined
	readonly parent?: MioConfigScope
	/** 共享计算归属于提供方，避免首个消费组件卸载时停止其他实例的更新。 */
	readonly owner?: EffectScope
	/** 旧运行时的应用入口按实际使用者管理根缓存。 */
	readonly acquire?: () => MioConfigScope | undefined
}

/** 应用与局部作用域共用注入键，配置由各自的 Vue 树持有。 */
export const MIO_CONFIG_KEY: InjectionKey<MioConfigScope> = Symbol('mio-config')

/** 局部配置使用 Provider 的生命周期，应用插件独立提供计算作用域。 */
export function createMioConfigScope(getConfig: MioConfigScope['getConfig'], parent?: MioConfigScope,
	owner = getCurrentScope()): MioConfigScope {
	return { getConfig, parent, owner }
}
