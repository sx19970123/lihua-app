import type { InjectionKey } from 'vue'
import type { MioConfig } from './types/index'

/** 每层保留读取入口，整体替换或撤销配置后仍能沿原作用域向上查找。 */
export interface MioConfigScope {
	readonly getConfig: () => MioConfig | undefined
	readonly parent?: MioConfigScope
}

/** 应用与局部作用域共用注入键，配置由各自的 Vue 树持有。 */
export const MIO_CONFIG_KEY: InjectionKey<MioConfigScope> = Symbol('mio-config')

/** 应用入口省略 parent，局部作用域连接到最近的父级。 */
export function createMioConfigScope(getConfig: MioConfigScope['getConfig'], parent?: MioConfigScope): MioConfigScope {
	return { getConfig, parent }
}
