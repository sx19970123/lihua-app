import type { StyleValue } from 'vue'

/** 单个方向的预设间距或非负像素数。 */
export type MioSpaceGapValue = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number
/** 成对设置时，第一项是水平间距，第二项是垂直间距。 */
export type MioSpaceGap = MioSpaceGapValue | readonly [MioSpaceGapValue, MioSpaceGapValue]

export interface MioSpaceProps {
	/** 整组外壳的样式类。 */
	rootClass?: string
	/** 整组外壳的样式，内部排列和间距补偿由布局层负责。 */
	rootStyle?: StyleValue
	/** 主轴方向，默认横排。 */
	direction?: 'horizontal' | 'vertical'
	/** SpaceItem 之间的间距，省略时继承配置，默认 sm。 */
	gap?: MioSpaceGap
	/** 仅含 SpaceItem 且不覆盖左、上外边距时，可优先用容器 gap。未验证的平台仍使用外边距。 */
	nativeGap?: boolean
	/** 子项在交叉轴上的对齐方式。 */
	align?: 'start' | 'center' | 'end' | 'stretch'
	/** 分配扣除间距后的主轴剩余空间。 */
	justify?: 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'
	/** 允许横排空间不足时换行。 */
	wrap?: boolean
	/** 整组按内容宽度排布，默认占满父级宽度。 */
	inline?: boolean
}

/** 间距作为一个完整的偏好继承，布局由各实例决定。 */
export type SpaceConfig = Pick<MioSpaceProps, 'gap'>
