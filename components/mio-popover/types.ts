import type { StyleValue } from 'vue'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { PreviewSlide } from '@/shared/mio/popover/slide'
import type { Box } from './core/popover-layout'
import type { GlassOptions } from '@/utils/mio/components/glass'

/** 普通面板的动态锚点。按需读取页面坐标，原件始终留在列表中。 */
export interface MioPopoverAnchor<T = unknown> {
	value: T
	readRect(): Promise<Box | null>
	onClose?(): void
	onClosed?(): void
}

/** 一次按压共用一份快照。位置使用页面逻辑像素。 */
export interface MioPopoverRequest<T = unknown> {
	value: T
	rect: Box
	/** 交接前读取原卡当前缩放，副本接管后保留入场起点。 */
	scale: number
	/** 浮起后的目标比例，量测时仍受可用宽高和菜单空间限制。 */
	previewScale?: number
	/** 原卡交接给自绘副本的投影圆角。 */
	previewRadius?: string | number
	/** 整行长按由副本提供独立底色，分隔线保留在列表内。 */
	previewRow?: boolean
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
	/** 浮起前按当前条目判断是否有预览内容，不创建面板或启动请求。 */
	canPreview?(value: T): boolean
	/** 手势有效但当前条目没有操作时，触发器只反馈并回落。 */
	isEmpty?(value: T): boolean
	/** 普通面板可以共用一个宿主，长按预览专用宿主不需要实现。 */
	openAt?(anchor: MioPopoverAnchor<T>): boolean
	refresh?(): void
	/** 可选的预排版。只有随后打开同一请求才显示，提前松手用 cancel 释放。 */
	prepare?(request: MioPopoverRequest<T>): boolean
	open(request: MioPopoverRequest<T>): boolean
	close(): void
	cancel(request: MioPopoverRequest<T>): void
}

export interface MioPopoverExpose {
	/** 外部排版移动锚点时，按当前可用区域重新定位。 */
	refresh(): void
}

export interface MioPopoverController<T = unknown> extends MioPopoverHost<T> {
	openAt(anchor: MioPopoverAnchor<T>): boolean
	refresh(): void
	/** 由面板挂载时绑定，返回解除绑定的方法。 */
	attach(host: MioPopoverHost<T>): () => void
}

export interface MioPopoverProps {
	/** 绑定时由 openAt 或长按触发器提供锚点和插槽值，省略时使用 anchor 插槽。 */
	controller?: MioPopoverController
	/** 普通触发器及其定位区域铺满容器，适用于整行按钮。 */
	anchorBlock?: boolean
	/** 内容期望宽度（px），最大为安全区内的可用宽度。默认自适应，传 0 恢复自适应。 */
	contentWidth?: number
	/** 必要动效下直接显示和收起面板，保留预览与滑选。 */
	motion?: MioMotion
	/** 面板展开后轻微回弹，默认开启。关闭后减速展开至原尺寸。 */
	elastic?: boolean
	/** 面板入场时长（ms），默认 250。0 跳过入场，保留退场和长按预览动效。 */
	duration?: number
	/** 每次打开时读取。iOS 26+ 启用后使用带按压回弹的 regular 玻璃。 */
	glass?: Pick<GlassOptions, 'enabled' | 'tintColor'>
	/** 作用于当前面板外壳，不影响触发元素。 */
	rootClass?: string
	/** 作用于当前面板外壳，定位和动画由外层单独管理。 */
	rootStyle?: StyleValue
}

export interface PopoverConfig extends Pick<MioGlobalConfig, 'motion'>,
	Pick<MioPopoverProps, 'contentWidth' | 'elastic' | 'duration'> {}
