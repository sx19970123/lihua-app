import type { MioMotion } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export interface MioMaskProps {
	/** 首次挂载直接显示，后续变化淡入淡出。 */
	visible?: boolean
	/** 保留触摸拦截，不压暗页面、导航栏和 tabBar。 */
	transparent?: boolean
	/** 遮罩满进度时的不透明度（0～1）。省略时使用主题遮罩色，0 仍拦截点击。 */
	opacity?: number
	/** 页内遮罩层级，省略时为 999。 */
	zIndex?: number
	/** 进度归零后仍保留拦截，直到宿主撤销或卸载。适合与面板共用挂载周期。 */
	keepOn?: boolean
	/** 宿主已铺满页面时，跟随宿主定位。 */
	contained?: boolean
	/** 淡入淡出时长（毫秒），默认 200，传 0 立即切换。 */
	duration?: number
	/** 默认匀速，ease-out 与弹窗一起减速。 */
	easing?: 'linear' | 'ease-out'
	/** 默认覆盖 tabBar，关闭后允许操作底栏。 */
	coverTabBar?: boolean
	/** 仅必要动效时跳过自动渐变。外部进度始终按传入值绘制。 */
	motion?: MioMotion
}

export type MaskConfig = Pick<MioGlobalConfig, 'motion'>

export type MioMaskExpose = {
	/** 接管进度（0～1）。第二个参数仅本次有效，传 0 可释放手动拦截。 */
	setProgress: (progress: number, keepOn?: boolean) => void
}
