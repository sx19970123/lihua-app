import type { StyleValue } from 'vue'
import type { AvatarShape, AvatarSize } from '@/shared/mio/avatar-context'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export type { AvatarPresetSize, AvatarShape, AvatarSize } from '@/shared/mio/avatar-context'

/** 头像内部实际渲染的内容类型。 */
export type AvatarContentKind = 'slot' | 'image' | 'text' | 'icon'

/** 自定义内容可复用头像根据背景和主题解析的前景色。 */
export interface AvatarDefaultSlotProps {
	color: string
}

/** 装饰层作用域插槽参数。 */
export interface AvatarDecorationSlotProps {
	/** 头像实际渲染尺寸（px），描边计入在内。 */
	size: number
	/** 头像外轮廓圆角半径（px）。 */
	radius: number
}

/** 头像组件公开属性。 */
export interface AvatarProps {
	/** 作用于头像外层容器的外部类。 */
	rootClass?: string
	/** 作用于头像外层容器的内联样式。 */
	rootStyle?: StyleValue
	/** 尺寸预设或数值（px），文本与图标占比由内部按尺寸自动维护。 */
	size?: AvatarSize
	/** 轮廓形状。 */
	shape?: AvatarShape
	/** 自定义外轮廓圆角半径（px），显式设置时优先于 shape。 */
	radius?: number
	/** 图片地址，默认居中裁切。 */
	src?: string
	/** 非空文本内容，未提供有效图片时展示，超过 maxLength 的字符会被截去。 */
	text?: string
	/** 文本最大显示字符数（按完整字素计数），默认 2；内部按可用空间计算字号。 */
	maxLength?: number
	/** mio-icon 图标名，未提供有效图片与非空文本时展示。 */
	icon?: string
	/** 文本或图标前景色，经 color.ts 随亮暗主题自动换算。 */
	color?: string
	/** 内容背景色，经 color.ts 随亮暗主题自动换算。 */
	background?: string
	/** 纯色描边颜色，未指定且未从头像组继承时使用主题表面色。 */
	borderColor?: string
	/** 描边宽度（px），计入总尺寸。 */
	borderWidth?: number
}

/** 头像专属尺寸同时接受 xl 和像素值。 */
export interface AvatarConfig extends
	Pick<MioGlobalConfig, 'motion'>,
	Pick<AvatarProps, 'size' | 'shape' | 'radius' | 'color' | 'background' | 'borderColor' | 'borderWidth'> {}
