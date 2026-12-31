import { computed, getCurrentScope, type Ref } from 'vue'
import { useReducedMotion, prefersReducedMotion } from '@/utils/mio/components/reduced-motion'
import { createAvatarAppearance } from '@/shared/mio/avatar-appearance'
import type { MioConfigScope } from '@/shared/mio/config/context'
import { createMioConfigReader } from '@/shared/mio/config/use-config'
import { resolveAvatarSize } from '@/shared/mio/avatar-size'
import type { AvatarGroupContext } from '@/shared/mio/avatar-context'
import type { AvatarGroupProps } from '../types'
import { layoutGroup, membersOf } from './layout'

/** 组内尺寸、描边和间距统一在这里解析，保留单项的显式覆盖。 */
export function useAvatarGroupConfig(props: AvatarGroupProps, width: Ref<number>, open: Ref<boolean>, hasDetail: Ref<boolean>, scope?: MioConfigScope) {
	const config = createMioConfigReader(scope, 'avatarGroup')
	const reduced = getCurrentScope() ? useReducedMotion() : null
	const essential = computed(() => config.get('motion') === 'essential' || (reduced?.value ?? prefersReducedMotion()))
	const requestedSize = computed(() => props.size ?? config.get('size'))
	const requestedGap = computed(() => props.gap ?? config.get('gap'))
	const stackOrder = computed(() => props.stackOrder ?? config.get('stackOrder') ?? 'right')
	const dataMode = computed(() => Array.isArray(props.items))
	const trigger = computed(() => props.previewTrigger ?? (hasDetail.value ? 'click' : 'press'))
	const canDetail = computed(() => dataMode.value && hasDetail.value && trigger.value === 'click')
	const size = computed(() => resolveAvatarSize(requestedSize.value))
	const gap = computed(() => requestedGap.value != null && Number.isFinite(requestedGap.value) ? requestedGap.value : -size.value / 4)
	const halfGap = computed(() => dataMode.value ? 0 : gap.value / 2)
	const members = computed(() => membersOf(props.items ?? [], index => {
		if (process.env.NODE_ENV !== 'production') console.warn('[mio-avatar-group] 忽略缺失或重复 key 的成员', index)
	}))
	const expanded = computed(() => props.expanded ?? (props.expandable === true && open.value))
	const layout = computed(() => layoutGroup(members.value, {
		width: width.value, size: size.value, gap: gap.value, limit: props.max, grid: props.mode === 'grid',
		columns: props.columns, leftTop: stackOrder.value === 'left', expanded: expanded.value,
		collapseIfFits: props.expanded === undefined,
		showCollapse: props.expandable === true, detail: canDetail.value,
		focus: props.previewTrigger != null ? !canDetail.value : props.focusOnPress === true,
		autoSize: requestedSize.value === undefined && requestedGap.value === undefined
	}))
	const appearance = createAvatarAppearance(scope, props)
	const defaults: AvatarGroupContext = {
		...appearance,
		appearanceFor: child => child === scope ? appearance : createAvatarAppearance(child, props),
		size: computed(() => dataMode.value ? layout.value.diameter : size.value),
		halfGap
	}
	return { dataMode, defaults, members, layout, halfGap, stackOrder, trigger, canDetail, essential }
}
