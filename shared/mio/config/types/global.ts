import type { MioFrameRate, MioMotion, MioSize } from './base'
import type { MioThemeConfig } from './theme'

/** 组件通过 Pick 选择支持的字段。省略的字段继续向上继承。 */
export interface MioGlobalConfig {
	size?: MioSize
	/** 胶囊外观偏好。未指定时沿用组件自身的轮廓。 */
	round?: boolean
	disabled?: boolean
	readonly?: boolean
	motion?: MioMotion
	/** 仅影响支持刷新率偏好的动效，省略时沿用引擎策略。 */
	frameRate?: MioFrameRate
	haptic?: boolean
	theme?: MioThemeConfig
}
