import type { StyleValue } from 'vue'

export interface MioSpaceItemProps {
	/** 单项外壳的样式类。 */
	rootClass?: string
	/** 单项外壳的样式，显式外边距会覆盖父组分配的间距。 */
	rootStyle?: StyleValue
	/** 正数按权重分配横排宽度。竖排、换行或 inline 时先保留内容尺寸，再分配余量。 */
	flex?: number
}
