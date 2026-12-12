import type { IconName } from '@/components/mio-icon/types'

export type WheelValue = string | number
export type WheelSize = 'small' | 'default' | 'large'
export type WheelOption = {
	/** 选项显示文案。 */
	label: string
	/** 在当前滚轮内唯一的字符串或有限数字。非有限数值会被忽略。 */
	value: WheelValue
	/** 保留在列表中，但不可选中。 */
	disabled?: boolean
	/** 行首图标，取值同 mio-icon 的 name。 */
	icon?: IconName
}
