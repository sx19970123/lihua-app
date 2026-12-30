import type { StyleValue } from 'vue'
import type { MioMotion, MioSize } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { GlassOptions } from '@/utils/mio/components/glass'

export type SegmentedOption = {
	label : string
	value : string
	disabled ?: boolean
	// 图标名，可用 #icon 插槽覆盖。
	icon ?: string
}

// 选项归一后的形态（icon 空串=无图标）
export type SegItem = { label : string, value : string, disabled : boolean, icon : string }

export interface SegmentedProps {
	/** 分段器的外壳。 */
	rootClass?: string
	rootStyle?: StyleValue
	/** 每项的值应唯一。字符串同时作为值和标签。对象可单项禁用或带图标，空标签用于纯图标段。 */
	options: (string | SegmentedOption)[]
	/** 省略时自行选中首个可用项。传入的值若找不到对应项则显示未选中。 */
	modelValue?: string
	/** 自绘尺寸，默认 medium。旧值 default 仍表示中档。 */
	size?: MioSize | 'default'
	/** 自绘分段器的胶囊形状。纵向时仅适用于 block=false 的纯图标组。 */
	shape?: 'default' | 'round'
	/** 纵向排列并沿上下方向拖动，默认横向。 */
	vertical?: boolean
	/** 全局禁用。 */
	disabled?: boolean
	/** 默认铺满父容器宽度，关闭后按内容定宽并靠左。 */
	block?: boolean
	/** 自绘分段器的按压高亮，默认开启。 */
	hover?: boolean
	/** 自绘滑块拖过端点时，轨道随之拉伸，默认开启。 */
	elastic?: boolean
	/** 自绘时 essential 保留跟手，松手直接落位。 */
	motion?: MioMotion
	/** 自绘拖动跨过可用段位时轻震，默认开启。 */
	haptic?: boolean
	/** iOS 26+ 横向时每段可用文字或图标。图文同段、插槽或原生字形不可用时整组回退。 */
	useNative?: boolean
	/** iOS 26+ 自绘分段器的玻璃滑块。系统分段器优先，整组禁用时自绘滑块使用普通材质。 */
	glass?: Pick<GlassOptions, 'enabled'>
}

export type SegmentedEmit = {
	/** 用户确定选择后同步业务值。 */
	(e: 'update:modelValue', value: string): void
	/** 选项值改变后通知调用方。 */
	(e: 'change', value: string): void
}

/** 整组配置只提供可复用的外观与交互偏好。 */
export interface SegmentedConfig extends Pick<MioGlobalConfig, 'size' | 'round' | 'disabled' | 'motion' | 'haptic'>,
	Pick<SegmentedProps, 'hover' | 'elastic'> {}
