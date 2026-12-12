import type { StyleValue } from 'vue'
import type { WheelSize } from '@/components/mio-wheel-picker/types'
import type { TimeUnit } from '@/utils/mio/time'

export type MioTimePrecision = TimeUnit

export interface MioTimePickerProps {
	/** 24 小时时间，按精度使用 HH、HH:mm 或 HH:mm:ss。省略时由组件保存选择。 */
	modelValue?: string
	/** 绑定值、边界与事件格式。默认按精度使用 HH、HH:mm 或 HH:mm:ss。 */
	valueFormat?: string
	/** 最小可选时间，包含边界，默认从零点开始。 */
	min?: string
	/** 最大可选时间，包含边界，默认到当天结束。小于 min 时各列不可选。 */
	max?: string
	/** 最后一列的单位，默认为秒。 */
	precision?: MioTimePrecision
	/** 各列共用的字号和行高档位。 */
	size?: WheelSize
	// @mio:standard
	/** 默认优先使用系统滚轮，不支持时沿用普通滚轮。 */
	useNative?: boolean
	// @mio:end
	/** 作用于包含单位和所有滚轮的容器。 */
	rootClass?: string
	/** 作用于包含单位和所有滚轮的容器。 */
	rootStyle?: StyleValue
}
