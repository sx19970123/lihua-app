import type { StyleValue } from 'vue'

/** 仅继承默认指示色，尺寸和播放状态由使用位置决定。 */
export type LoadingConfig = Pick<MioLoadingProps, 'color'>

export interface MioLoadingProps {
	/** 图标边长，单位 px，默认 16。iOS 系统雪花建议不超过 37px。 */
	size?: number
	/** 指示器的实际色值。空串跳过继承，恢复主色或默认文本色。 */
	color?: string
	/** 未指定实例颜色时使用主题主色。 */
	primary?: boolean
	/** 暂停旋转。常驻但隐藏的实例应主动暂停。 */
	paused?: boolean
	/** 外壳样式类。 */
	rootClass?: string
	/** 外壳内联样式。 */
	rootStyle?: StyleValue
}
