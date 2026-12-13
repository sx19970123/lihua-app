import type { StyleValue } from 'vue'
import type { MioPopoverController } from '@/components/mio-popover/types'

export interface MioPopoverTriggerProps {
	/** 列表所有触发器共用的弹出层控制器。 */
	popover: MioPopoverController
	/** 轻点和长按时传给调用方的当前项。 */
	value: unknown
	/** 只关闭长按预览，仍可轻点。 */
	disabled?: boolean
	/** 作用于保留原始尺寸的外层。 */
	rootClass?: string
	/** 作用于外层，按压缩放只应用到内部内容。 */
	rootStyle?: StyleValue
}
