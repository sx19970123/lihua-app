import type { MioComponentConfig } from './components'
import type { MioGlobalConfig } from './global'
import type { WithPlatform } from './platform'

/** 公共平台覆盖只接收公共字段，组件平台覆盖由各组件独立声明。 */
export type MioConfig = WithPlatform<MioGlobalConfig> & MioComponentConfig
