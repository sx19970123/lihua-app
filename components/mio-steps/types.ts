import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { MioMotion, MioSize } from '@/shared/mio/config/types/base'

export type StepsValue = string | number
export type StepsStatus = 'wait' | 'process' | 'finish' | 'error'
export type StepsVariant = 'number' | 'dot' | 'avatar'

export interface StepsItem {
	/** 每项的唯一标识，省略时使用从零开始的下标。 */
	value?: StepsValue
	/** 节点标题。 */
	title?: string
	/** 标题下的说明。 */
	description?: string
	/** 标题行末的时间或标签。 */
	extra?: string
	/** 替换默认序号的图标。 */
	icon?: string
	/** 头像模式的图片地址，加载失败时回退到标题或默认头像。 */
	avatar?: string
	/** 只覆盖本节点的状态。 */
	status?: StepsStatus
	/** 禁用本项点选，保留内容区的独立操作。 */
	disabled?: boolean
}

export interface MioStepsProps {
	/** 字符串作为标题，动态列表建议为每项指定稳定的 value。 */
	items?: string[] | StepsItem[]
	/** 省略时指向首项，null 或未匹配时不指定当前步骤。 */
	current?: StepsValue | null
	/** 当前步骤的状态，单项状态优先。 */
	status?: StepsStatus
	/** 纵向支持逐项内容，横向由调用方在组件外展示当前内容。 */
	direction?: 'horizontal' | 'vertical'
	/** 序号、圆点或头像。 */
	variant?: StepsVariant
	/** 节点尺寸档位。 */
	size?: MioSize
	/** 允许点击节点或标题发出选择请求。 */
	clickable?: boolean
	/** 整组禁止点选，仍可滚动浏览。 */
	disabled?: boolean
	/** 横向长列表允许滚动，切换步骤时定位到当前项。 */
	scrollable?: boolean
	/** 激活色，支持主题色名和十六进制色。 */
	color?: string
	/** 序号模式下替换已完成项的数字或图标。 */
	finishIcon?: string
	/** 必要动效下直接呈现确认后的状态。 */
	motion?: MioMotion
	/** 步骤条外壳类名。 */
	rootClass?: string
	/** 步骤条外壳样式。 */
	rootStyle?: StyleValue
}

export interface StepsClickEvent {
	item: StepsItem
	index: number
	value: StepsValue
}

export interface StepsSlotProps extends StepsClickEvent {
	status: StepsStatus
	isCurrent: boolean
	disabled: boolean
}

export interface StepsIconSlotProps extends StepsSlotProps {
	/** 节点直径和当前前景色，供自定义头像或图标使用。 */
	size: number
	color: string
}

export interface StepsConfig extends Pick<MioGlobalConfig, 'size' | 'disabled' | 'motion'>,
	Pick<MioStepsProps, 'variant'> {}
