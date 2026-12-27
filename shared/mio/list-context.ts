import type { ComputedRef, InjectionKey, ShallowRef } from 'vue'
import type { MioListVariant } from '@/components/mio-list/types'

/** 每个挂载的行只订阅自己的顶线，组外的独立行不登记。 */
export interface ListLine {
	readonly row: ShallowRef<UniElement | null>
	/** 视图层可以直接定位同级行时，交给样式处理首行和相邻行。 */
	direct?: boolean
	first: boolean
	hidden: boolean
}

/** track 只跟踪触点归属，不占用分隔线。 */
export type ListFeedback = 'start' | 'track' | 'end' | 'cancel'

export interface ListContext {
	variant: ComputedRef<MioListVariant>
	useLine(row: ListLine['row']): ListLine | undefined
	feedback(line: ListLine, phase: ListFeedback, stay: number, cancel: () => void): void
	recycle(line: ListLine): void
	reuse(): void
}

export const MIO_LIST: InjectionKey<ListContext> = Symbol('mio-list')
