import type { ComputedRef, InjectionKey, ShallowRef } from 'vue'
import type { MioListVariant } from '@/components/mio-list/types'

/** 只跟踪已挂载行的边界，组外的独立行不登记。 */
export interface ListLine {
	/** 微信插槽换序时用于校对实际顺序。 */
	id?: string
	/** 普通网格的行号或虚拟行在原数组中的下标。 */
	index?: number
	inset?: () => number | false
	/** 虚拟行顶部留给分隔线的高度。 */
	trackHeight?: string
	/** 整行外壳管理底线时，下一行只提供标题缩进。 */
	bottom?: ComputedRef<boolean>
	/** 上一行指定的底线开关，随行序重新关联。 */
	above?: ComputedRef<boolean>
	first: boolean
	/** App 挂载前末行未知，登记后按实际顺序标记。虚拟列表由滚动视口处理外缘。 */
	last?: boolean
}

export interface ListContext {
	variant: ComputedRef<MioListVariant>
	virtual: ComputedRef<boolean>
	/** 默认实底省略。透明或自定义底色上的分隔线和按压层需要保留透底效果。 */
	background: ComputedRef<string | undefined>
	/** 单行容器只认领一条正文，其余内容留在行内。 */
	useLine(row: ShallowRef<UniElement | null>, inset: () => number | false): ListLine | undefined
	paint(line: ListLine, color: string): void
	track(line: ListLine, cancel?: () => void): void
	/** 微信复用窗口位置时，仅自定义前缀按数据身份重新量宽。 */
	iconTarget?(index: number): readonly unknown[]
}

export const MIO_LIST: InjectionKey<ListContext | null> = Symbol('mio-list')
