import type { ComputedRef, InjectionKey, ShallowRef } from 'vue'
import type { MioListVariant } from '@/components/mio-list/types'

/** 只跟踪已挂载行的边界，组外的独立行不登记。 */
export interface ListLine {
	/** 微信插槽换序时用于校对实际顺序。 */
	id?: string
	/** 普通网格中的位置及顶线，虚拟行仍由视口独立管理。 */
	index?: number
	inset?: () => number | false
	first: boolean
	/** App 挂载前末行未知，登记后按实际顺序标记。虚拟列表由滚动视口处理外缘。 */
	last?: boolean
}

export interface ListContext {
	variant: ComputedRef<MioListVariant>
	virtual: ComputedRef<boolean>
	/** 默认实底省略。透明或自定义底色上的分隔线和按压层需要保留透底效果。 */
	background: ComputedRef<string | undefined>
	useLine(row: ShallowRef<UniElement | null>, inset: () => number | false): ListLine
	paint(line: ListLine, color: string): void
	track(line: ListLine, cancel?: () => void): void
	recycle(line: ListLine): void
	reuse(): void
}

export const MIO_LIST: InjectionKey<ListContext | null> = Symbol('mio-list')
