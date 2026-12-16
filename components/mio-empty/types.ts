import type { StyleValue } from 'vue'
import type { IconName } from '@/components/mio-icon/types'

export interface EmptyProps {
	/** 默认显示收件盒，传空字符串隐藏图标。 */
	icon?: IconName | ''
	/** 自定义图片地址，加载失败时回退到 icon。 */
	image?: string
	/** 提示文字，传空字符串隐藏。 */
	text?: string
	/** 小号适用于局部列表和选择面板。 */
	size?: 'default' | 'small'
	/** 作用于包含图形、文字和操作的外层容器。 */
	rootClass?: string
	/** 同一容器的内联样式。 */
	rootStyle?: StyleValue
}
