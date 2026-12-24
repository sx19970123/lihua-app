import type { StyleValue } from 'vue'
import type { IconName } from '@/components/mio-icon/types'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioSize } from '@/shared/mio/config/types/base'

/** 仅继承显示尺寸，图形、提示和操作由实例提供。 */
export type EmptyConfig = Pick<MioGlobalConfig, 'size'>

export interface EmptyProps {
	/** 默认显示收件盒，传空字符串隐藏图标。 */
	icon?: IconName | ''
	/** 自定义图片地址，加载失败时回退到 icon。 */
	image?: string
	/** 主文案，默认「暂无数据」。有说明时作为标题，空字符串隐藏。 */
	text?: string
	/** 可选的辅助说明，允许单独显示。 */
	description?: string
	/** small 用于局部列表。large 和旧值 default 沿用 medium 的尺寸。 */
	size?: MioSize | 'default'
	/** 作用于包含图形、文字和操作的外层容器。 */
	rootClass?: string
	/** 同一容器的内联样式。 */
	rootStyle?: StyleValue
}
