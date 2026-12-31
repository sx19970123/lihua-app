import { computed, ref, shallowRef } from 'vue'
import { MIO_GAP_SM, MIO_TEXT_SM } from '@/utils/mio/tokens'
import type { MioConfigScope } from '@/shared/mio/config/context'
import { useAvatarGroupConfig } from './core/config'
import { TIP_WIDTH, type Cell, type Member } from './core/layout'
import type { Fold } from './core/fold'
import type { Change } from './core/reflow'
import type { AvatarGroupProps } from './types'

let sequence = 0

/** 每个头像组独立持有节点和当前交互状态。只有 defaults 提供给子头像。 */
export function createAvatarGroupContext(props: AvatarGroupProps,
	slots: { item?: unknown, tip?: unknown, detail?: unknown } = {}, scope?: MioConfigScope) {
	const width = ref(0)
	const open = ref(false)
	const viewport = shallowRef<UniElement | null>(null)
	const nodes = shallowRef<UniElement[]>([])
	const control = shallowRef<UniElement | null>(null)
	const arrow = shallowRef<UniElement | null>(null)
	const fold = shallowRef<Fold | null>(null)
	const change = shallowRef<Change | null>(null)
	const folding = computed(() => fold.value != null)
	const tip = shallowRef<UniElement | null>(null)
	const focusAnimated = ref(false)
	const tipMember = shallowRef<Member | null>(null)
	const focused = shallowRef<Member | null>(null)
	const hasItem = ref(Boolean(slots.item))
	const hasTip = ref(Boolean(slots.tip))
	const hasDetail = ref(Boolean(slots.detail))
	function syncSlots() {
		hasItem.value = Boolean(slots.item)
		hasTip.value = Boolean(slots.tip)
		hasDetail.value = Boolean(slots.detail)
	}
	const detailId = ref<string | null>(null)
	const config = useAvatarGroupConfig(props, width, open, hasDetail, scope)
	// 日常展示直接使用最新布局。收展期间仅保留参与过渡的成员，资料仍跟随原名单。
	const rows = computed(() => {
		if (fold.value) return fold.value.tracks.map(({ cell, index }) =>
			index < 0 ? cell : { ...cell, member: config.members.value[index] })
		const { cells, memberCount } = config.layout.value
		const leaving = change.value?.leaving
		if (!leaving?.length) return cells
		// 退出成员放在正式成员之后。计数按钮始终单独绘制在最后。
		const rows = cells.slice(0, memberCount).concat(leaving)
		if (cells[memberCount]) rows.push(cells[memberCount])
		return rows
	})
	const activeId = computed(() => detailId.value ?? focused.value?.id)
	const counterHidden = computed(() => !config.layout.value.grid && config.layout.value.count > 0 && activeId.value != null)
	// 一次聚焦过程中保持提示容器宽度稳定。短昵称贴近首尾头像的中心。
	const tipWidth = computed(() => {
		if (hasTip.value) return Math.min(width.value, TIP_WIDTH)
		let length = 1
		for (const cell of config.layout.value.cells) length = Math.max(length, cell.member?.label.length ?? 0)
		return Math.min(width.value, TIP_WIDTH, length * MIO_TEXT_SM + 2 * MIO_GAP_SM + 2)
	})
	const scrollable = computed(() => !folding.value && config.layout.value.track > config.layout.value.port + .5)
	const prefix = 'mio-avatar-group-' + ++sequence + '-'
	/** 以成员身份生成安全的元素 ID，挂载顺序和成员换序不影响寻址。 */
	function nodeId(cell: Cell) {
		return prefix + cell.id.replace(/[^a-zA-Z0-9-]/g, char => '_' + char.charCodeAt(0).toString(16) + '_')
	}
	return {
		...config, width, open, viewport, nodes, tip, tipWidth, focusAnimated, tipMember, rows, focused, scrollable,
		control, arrow, fold, folding, change, hasItem, syncSlots, activeId, counterHidden,
		detailId, nodeId, scrollLeft: 0, hidden: false
	}
}

export type GroupContext = ReturnType<typeof createAvatarGroupContext>
