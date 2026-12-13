import type { StyleValue } from 'vue'
import type { IconName } from '@/components/mio-icon/types'

export interface MioMenuOption {
	/** 菜单内唯一的稳定标识。 */
	key: string | number
	/** 选项文案。 */
	label: string
	/** 左侧图标。 */
	icon?: IconName
	/** 在右侧显示已经确认的勾选状态。 */
	checked?: boolean
	/** 禁用项不高亮，也不能选中。 */
	disabled?: boolean
	/** 在此项下方分隔下一组。 */
	divider?: boolean
}

export interface MioMenuProps {
	/** 按显示顺序排列的菜单项。 */
	options: MioMenuOption[]
	/** 菜单外壳的类名。 */
	rootClass?: string
	/** 菜单外壳的内联样式。 */
	rootStyle?: StyleValue
}
