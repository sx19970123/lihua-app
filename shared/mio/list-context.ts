import type { ComputedRef, InjectionKey, ShallowRef } from 'vue'
import type { MioListVariant } from '@/components/mio-list/types'

/** 每个挂载的行只订阅自己的顶线，组外的独立行不登记。 */
export interface ListLine {
	/** 普通插槽可由样式直接判断首行。 */
	direct?: boolean
	first: boolean
}

export interface ListContext {
	variant: ComputedRef<MioListVariant>
	/** 默认实底省略。透明或自定义底色上的分隔线和按压层需要保留透底效果。 */
	background: ComputedRef<string | undefined>
	/** 默认关闭分隔线的组里，仍可由个别行显式开启。 */
	hasExplicitDivider: ComputedRef<boolean>
	useLine(row: ShallowRef<UniElement | null>, explicit: () => boolean): ListLine | undefined
	track(line: ListLine, cancel?: () => void): void
	recycle(line: ListLine): void
	reuse(): void
}

export const MIO_LIST: InjectionKey<ListContext | null> = Symbol('mio-list')
