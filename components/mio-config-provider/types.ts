import type { MioConfig } from '@/shared/mio/config/types/index'

export interface MioConfigProviderProps {
	/** 当前子树的配置。缺省的字段继续从上层读取。 */
	config?: MioConfig
}
