import type { StyleValue } from 'vue'
import type { PreviewSlide } from '@/shared/mio/popover/slide'
import type { Box } from './core/popover-layout'
// @mio:standard
import type { GlassOptions } from '@/utils/mio/components/glass'
// @mio:end

/** 一次按压共用一份快照。位置使用页面逻辑像素。 */
export interface MioPopoverRequest<T = unknown> {
	value: T
	rect: Box
	/** 按下时原卡的缩放，用于进出场衔接。 */
	scale: number
	/** 浮起后的目标比例，量测时仍受可用宽高和菜单空间限制。 */
	previewScale?: number
	/** 长按预览期间共享拖动与滑选状态，普通点击和手动请求不需要。 */
	slide?: PreviewSlide
	/** 尺寸变化后重新读取原卡片占位。 */
	readRect(): Promise<Box | null>
	/** 副本就绪时隐藏原件，收起或中断时恢复。 */
	setHidden(hidden: boolean): void
	/** 共享宿主以实际入场和释放为准，预排版也会释放，但不会入场。 */
	onPreview?(event: 'open' | 'release' | 'click'): void
}

/** 由页面上的唯一一个面板接收请求。 */
export interface MioPopoverHost<T = unknown> {
	/** 长按菜单在确认前缓慢浮起，普通预览沿用短按压反馈。 */
	readonly liftOnHold?: boolean
	/** 可选的预排版。只有随后打开同一请求才显示，提前松手用 cancel 释放。 */
	prepare?(request: MioPopoverRequest<T>): boolean
	open(request: MioPopoverRequest<T>): boolean
	close(): void
	cancel(request: MioPopoverRequest<T>): void
}

export interface MioPopoverController<T = unknown> extends MioPopoverHost<T> {
	/** 由面板挂载时绑定，返回解除绑定的方法。 */
	attach(host: MioPopoverHost<T>): () => void
}

export interface MioPopoverProps {
	/** 绑定时由长按触发器提供锚点和插槽值，省略时使用 anchor 插槽。 */
	controller?: MioPopoverController
	/** 普通触发器及其定位区域铺满容器，适用于整行按钮。 */
	anchorBlock?: boolean
	/** 内容期望宽度（px），最多占用安全区内的可用宽度，省略时由内容决定。 */
	contentWidth?: number
	// @mio:standard
	/** 每次打开时读取。iOS 26+ 启用后使用带按压回弹的 regular 玻璃。 */
	glass?: Pick<GlassOptions, 'enabled' | 'tintColor'>
	// @mio:end
	/** 作用于当前面板外壳，不影响触发元素。 */
	rootClass?: string
	/** 作用于当前面板外壳，定位和动画由外层单独管理。 */
	rootStyle?: StyleValue
}
