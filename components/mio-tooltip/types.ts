import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioFrameRate, MioMotion } from '../../shared/mio/config/types/base'
import type { ElementBox } from '@/utils/mio/components/measure'
import type { GlassOptions } from '@/utils/mio/components/glass'

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right'
export type TooltipTrigger = 'click' | 'longpress' | 'hover' | 'manual'

export interface TooltipProps {
	/** 提示文字，默认插槽优先。 */
	content?: string
	/** 传入后由父级决定显隐。 */
	visible?: boolean
	/** 手动模式不接管锚点的操作。 */
	trigger?: TooltipTrigger
	/** 点击展示时的停留毫秒数，0 关闭定时收起。 */
	duration?: number
	/** 仅停用提示，锚点本身仍可操作。 */
	disabled?: boolean
	/** 首选方向，空间不足时自动避让。 */
	placement?: TooltipPlacement
	/** 默认随锚点原位移动。跨层显示时可改用视口定位。 */
	position?: 'absolute' | 'fixed'
	/** 页面滚动时请求关闭。默认 absolute 跟随，fixed 关闭。 */
	closeOnScroll?: boolean
	/** 锚点到箭头尖端或无箭头外壳的距离（px）。贴边暂时隐藏箭头时保留尖端空间。 */
	offset?: number
	/** 拖动时外层已经施加的累计位移（px），用于实时避让和计算视口坐标。普通滚动无需传入。 */
	movement?: { x: number, y: number }
	/** 让锚点铺满所在行。 */
	anchorBlock?: boolean
	/** 外壳最大宽度（px）。 */
	maxWidth?: number
	/** 显示指向锚点的箭头。 */
	arrow?: boolean
	/** 普通气泡的单色，默认跟随主题使用反差色。 */
	color?: string
	/** 关闭后立即显隐，不受动效偏好影响。 */
	animated?: boolean
	/** 仅必要动效时跳过气泡缩放和淡入淡出。 */
	motion?: MioMotion
	/** 起播时传给本次显隐时间线。 */
	frameRate?: MioFrameRate
	/** 只启用非交互玻璃表面。 */
	glass?: Pick<GlassOptions, 'enabled' | 'tintColor'>
	/** 作用于当前气泡外壳，保留锚点和定位层。 */
	rootClass?: string
	/** 当前气泡外壳的内联样式。 */
	rootStyle?: StyleValue
}

/** 继承提示外观和动效，锚点、触发方式与停留时间归调用方。 */
export interface TooltipConfig extends
	Pick<MioGlobalConfig, 'disabled' | 'motion' | 'frameRate'>,
	Pick<TooltipProps, 'placement' | 'offset' | 'maxWidth' | 'arrow' | 'color'> {}

export type TooltipLayoutEvent = {
	placement: TooltipPlacement
	/** 含可见箭头的外接矩形，以视口逻辑像素为单位。 */
	rect: ElementBox
}

export type TooltipEmit = {
	/** 请求父级更新显隐。 */
	(e: 'update:visible', visible: boolean): void
	/** 首次定位成功并显示。 */
	(e: 'show'): void
	/** 气泡已收起。 */
	(e: 'hide'): void
	/** 实际方向或外接矩形发生变化。 */
	(e: 'layout', layout: TooltipLayoutEvent): void
}

export type TooltipExpose = {
	/** 外部布局改变后重测锚点和内容。 */
	refresh(): void
}
