import type { StyleValue } from 'vue'
import type { MioPopoverController } from '@/components/mio-popover/types'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export interface MioPopoverTriggerProps {
	/** 列表所有触发器共用的弹出层控制器。 */
	popover: MioPopoverController
	/** 轻点和长按时传给调用方的当前项。 */
	value: unknown
	/** 只关闭长按预览，仍可轻点。 */
	disabled?: boolean
	/** 自绘预览按住多久后确认，单位 ms，默认 500。系统菜单沿用原生手势。 */
	holdDuration?: number
	/** 必要动效下跳过原卡浮起和回落，长按判定时间保持不变。 */
	motion?: MioMotion
	/** 自绘预览打开时轻震一次，空菜单连续轻震三次，默认开启。 */
	haptic?: boolean
	/** 作用于保留原始尺寸的外层。 */
	rootClass?: string
	/** 作用于外层，按压缩放只应用到内部内容。 */
	rootStyle?: StyleValue
}

export interface PopoverTriggerConfig extends Pick<MioGlobalConfig, 'disabled' | 'motion' | 'haptic'>,
	Pick<MioPopoverTriggerProps, 'holdDuration'> {}
