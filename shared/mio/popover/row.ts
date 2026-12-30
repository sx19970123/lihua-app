import { computed, inject, onScopeDispose, provide, shallowRef } from 'vue'
import type { ComputedRef, InjectionKey, Ref, ShallowRef } from 'vue'
import { MIO_LIST, type ListContext } from '../list-context'

/** 行决定是否画线和缩进，触发器负责把线留在未缩放的占位上。 */
type RowDivider = {
	auto: boolean
	color: string
	/** 自定义图标由内容列定位分隔线。 */
	left: string | null
	plain: boolean
}

type PreviewRow = {
	readonly disabled: boolean
	divider(): RowDivider | null
}

type RowHost = {
	group: ListContext
	anchor: ShallowRef<UniElement | null>
	active: ComputedRef<boolean>
	row: ShallowRef<PreviewRow | null>
	canClick(): boolean
}

const ROW_HOST: InjectionKey<RowHost> = Symbol('mio-popover-row')
export const MIO_ROW_COPY: InjectionKey<boolean> = Symbol('mio-popover-row-copy')

/** 仅在列表内等待行登记。普通卡片、嵌套分组和行内按钮各自保留原有行为。 */
export function useRowHost(anchor: ShallowRef<UniElement | null>, lifting: Readonly<Ref<boolean>>, canClick: () => boolean) {
	const group = inject(MIO_LIST, null)
	if (!group) return null
	const row = shallowRef<PreviewRow | null>(null)
	const native = shallowRef(false)
	const active = computed(() => row.value != null && (lifting.value || native.value))
	provide(ROW_HOST, { group, anchor, active, row, canClick })
	return { row, native, active }
}

/** 只把同一列表中的单行交给最近的触发器，卸载时释放该行的读取函数。 */
export function registerPreviewRow(group: ListContext | null, props: { disabled?: boolean }, divider: PreviewRow['divider']) {
	if (!group) return null
	const host = inject(ROW_HOST, null)
	if (!host || host.group !== group || host.row.value != null) return null
	const item = { get disabled() { return props.disabled === true }, divider }
	host.row.value = item
	onScopeDispose(() => {
		if (host.row.value === item) host.row.value = null
	})
	return host
}
