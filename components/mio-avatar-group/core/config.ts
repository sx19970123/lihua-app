import { computed, type Ref } from 'vue'
import { resolveAvatarSize } from '@/shared/mio/avatar-size'
import type { AvatarGroupContext } from '@/shared/mio/avatar-context'
import type { AvatarGroupProps } from '../types'
import { layoutGroup, membersOf } from './layout'

/** 组内尺寸、描边和间距统一在这里解析，保留单项的显式覆盖。 */
export function useAvatarGroupConfig(props: AvatarGroupProps, width: Ref<number>, open: Ref<boolean>, hasDetail: Ref<boolean>) {
	const dataMode = computed(() => Array.isArray(props.items))
	const trigger = computed(() => props.previewTrigger ?? (hasDetail.value ? 'click' : 'press'))
	const canDetail = computed(() => dataMode.value && hasDetail.value && trigger.value === 'click')
	const size = computed(() => resolveAvatarSize(props.size))
	const gap = computed(() => props.gap != null && Number.isFinite(props.gap) ? props.gap : -size.value / 4)
	const halfGap = computed(() => dataMode.value ? 0 : gap.value / 2)
	const members = computed(() => membersOf(props.items ?? [], index => {
		if (process.env.NODE_ENV !== 'production') console.warn('[mio-avatar-group] 忽略缺失或重复 key 的成员', index)
	}))
	const expanded = computed(() => props.expanded ?? (props.expandable === true && open.value))
	const layout = computed(() => layoutGroup(members.value, {
		width: width.value, size: size.value, gap: gap.value, limit: props.max, grid: props.mode === 'grid',
		columns: props.columns, leftTop: props.stackOrder === 'left', expanded: expanded.value,
		showCollapse: props.expandable === true, detail: canDetail.value,
		focus: props.focusOnPress === true || (props.previewTrigger != null && !canDetail.value),
		autoSize: props.size == null && props.gap == null
	}))
	const defaults: AvatarGroupContext = {
		size: computed(() => dataMode.value ? layout.value.diameter : size.value),
		shape: computed(() => props.avatarProps?.shape),
		radius: computed(() => props.avatarProps?.radius),
		borderWidth: computed(() => props.avatarProps?.borderWidth ?? 2),
		borderColor: computed(() => props.avatarProps?.borderColor),
		halfGap
	}
	return { dataMode, defaults, layout, halfGap, trigger, canDetail }
}
