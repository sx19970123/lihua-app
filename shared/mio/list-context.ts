import type { ComputedRef, InjectionKey, ShallowRef } from 'vue'
import type { MioListVariant } from '@/components/mio-list/types'

/** 只跟踪已挂载行的边界，组外的独立行不登记。 */
export interface ListLine {
	/** 普通插槽可由样式直接判断首行。 */
	direct?: boolean
	first: boolean
	/** App 挂载前末行未知，登记后按实际顺序标记。虚拟列表由滚动视口处理外缘。 */
	last?: boolean
}

export interface ListContext {
	variant: ComputedRef<MioListVariant>
	virtual: ComputedRef<boolean>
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
