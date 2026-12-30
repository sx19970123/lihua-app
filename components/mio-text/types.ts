import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

export type MioTextSize = '2xs' | 'sm' | 'base' | 'lg' | 'xl' | '2xl' | '3xl'
export type MioTextVariant = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'body' | 'caption' | 'footnote'
export type MioTextOverflow = 'wrap' | 'ellipsis' | 'marquee'
export type MioTextEffect = 'none' | 'shimmer'
export type MioTextTransition = 'none' | 'fade' | 'reveal'
export type MioTextDecoration = 'none' | 'underline' | 'line-through'
export type MioTextEllipsisPosition = 'start' | 'middle' | 'end'

/** 实例决定文字内容、排版与播放状态，公共偏好只控制动效。 */
export type TextConfig = Pick<MioGlobalConfig, 'motion' | 'frameRate'>

export interface MioTextProps {
	/** 文本可视窗口的样式类。 */
	rootClass?: string
	/** 同一窗口的内联样式。 */
	rootStyle?: StyleValue
	/** 完整纯文本。 */
	text: string
	/** 默认换行，可选择省略或单行超宽时循环滚动。 */
	overflow?: MioTextOverflow
	/** 仅省略模式生效，默认一行。 */
	lines?: number
	/** 省略位置，默认保留开头、在尾部省略。 */
	ellipsisPosition?: MioTextEllipsisPosition
	/** 省略模式下，实际超出行数时提供展开入口。 */
	expandable?: boolean
	/** 传入时由调用方控制展开状态，支持 v-model:expanded。 */
	expanded?: boolean
	/** 收起状态的行内操作文案。 */
	expandText?: string
	/** 展开状态的行内操作文案。 */
	collapseText?: string
	/** 展开后隐藏收起入口。 */
	hideCollapse?: boolean
	/** 启用平台的文字选择能力。 */
	selectable?: boolean
	/** 提供复制完整原文的入口。 */
	copyable?: boolean
	/** 标题、阅读正文、说明或注脚。省略时沿用普通文字。 */
	variant?: MioTextVariant
	/** 覆盖预设的字号与配套行高。 */
	size?: MioTextSize
	/** 静止文字对齐方式。 */
	align?: 'start' | 'center' | 'end'
	/** 支持 emphasis、secondary、tertiary、fourth、disabled、primary、success、warning、danger，也可传 CSS 变量或自定义颜色。 */
	color?: string
	/** 使用半粗字重，显式 false 取消标题预设的加粗。 */
	strong?: boolean
	/** 使用斜体。 */
	italic?: boolean
	/** 为整段文字添加半透明荧光标记，展开操作保持原样。 */
	mark?: boolean
	/** 以中性底色展示代码或编号，优先使用等宽字体。与 mark 同时开启时使用代码样式。 */
	code?: boolean
	/** 下划线或删除线，默认无装饰。 */
	decoration?: MioTextDecoration
	/** 默认无特效。shimmer 只对能完整放入一行的换行模式正文扫光。 */
	effect?: MioTextEffect
	/** 单独扫光时两轮之间的停留毫秒数，默认 0。 */
	shimmerInterval?: number
	/** 文案变化时淡入淡出或从左向右渐显。默认直接替换，适用于换行和普通单行尾省略。 */
	transition?: MioTextTransition
	/** 是否播放换文、跑马灯和扫光，关闭时立即显示最新文案。 */
	active?: boolean
	/** 播放前和暂停时，对超宽单行文字显示省略号。 */
	staticEllipsis?: boolean
	/** 两份文案之间的空白，单位为 px。 */
	gap?: number
	/** 滚动速度，单位为 px/s。 */
	speed?: number
}

export interface MioTextEmits {
	/** 用户请求切换展开状态。 */
	(e: 'update:expanded', expanded: boolean): void
	/** 行内操作请求的目标状态，外部回写不重复触发。 */
	(e: 'change', expanded: boolean): void
	/** 已成功复制的原文。 */
	(e: 'copy', text: string): void
	/** 写入剪贴板失败。 */
	(e: 'copyError'): void
}
