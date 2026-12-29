import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { GlassOptions } from '@/utils/mio/components/glass'

export interface MioCardProps {
	/** 头部标题，可用 #title 替换。 */
	title?: string
	/** 头部附加信息，可用 #extra 替换。独立操作放入 #action。 */
	extra?: string
	/** 标题和附加信息的排列方向。独立操作始终靠右。 */
	headerLayout?: 'horizontal' | 'vertical'
	/** 底部内容，可用 #footer 替换。 */
	footer?: string
	/** 仅控制按压反馈，默认关闭。 */
	hover?: boolean
	/** 禁止整卡点击和按压，插槽内控件仍独立响应。 */
	disabled?: boolean
	/** 必要动效下保留即时反馈，跳过波纹和玻璃形变。 */
	motion?: MioGlobalConfig['motion']
	/** 在相邻的标题栏、正文和页脚之间绘制分隔线。 */
	divider?: boolean
	/** 正文四周内距（px），0 可贴边放置列表。 */
	bodyPadding?: number
	/** 卡片外轮廓的圆角半径（px）。 */
	radius?: number
	/** 默认允许插槽内容越过卡片边缘，关闭时沿外壳圆角裁剪。 */
	overflowVisible?: boolean
	/** 普通表面的可选描边。 */
	selectable?: boolean
	/** 可选描边的选中状态，由调用方控制。 */
	selected?: boolean
	/** 当前可见卡片外壳的外部类。 */
	rootClass?: string
	/** 当前可见卡片外壳的行内样式。 */
	rootStyle?: StyleValue
	/** 原生玻璃表面忽略 selectable 与 selected。 */
	glass?: GlassOptions
}

export interface CardConfig extends Pick<MioGlobalConfig, 'motion'>,
	Pick<MioCardProps, 'hover' | 'overflowVisible' | 'divider' | 'bodyPadding' | 'radius'> {}
