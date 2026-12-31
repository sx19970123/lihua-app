import { computed, nextTick, shallowRef, watch } from 'vue'
import { usePopover } from '@/components/mio-popover/popover'
import type { ElementBox } from '@/utils/mio/components/measure'
import type { GroupContext } from '../avatar-group-context'
import { selectedPose, type Member } from './layout'
import type { createAvatarGroupMotion } from './motion'

/** 全组共用一个普通弹层。业务移除成员后保留退场内容，不再按旧索引读取新成员。 */
export function createGroupDetail(ctx: GroupContext, motion: ReturnType<typeof createAvatarGroupMotion>,
	measure: () => Promise<ElementBox | null>) {
	const { layout, detailId } = ctx
	const popover = usePopover<Member>()
	const selected = computed(() => detailId.value == null ? null :
		layout.value.cells.find(cell => cell.id === detailId.value))
	const detailMember = computed(() => selected.value?.member ?? null)
	const content = shallowRef<(Member & { close(): void }) | null>(null)
	let turn = 0

	// 同值名单不重复排版。布局切换后等同一成员重新聚焦，再按实际轮廓刷新一次。
	watch([detailId, ctx.focusAnimated, () => selected.value?.x, () => selected.value?.y,
		() => detailMember.value?.index, () => detailMember.value?.label,
		() => detailId.value && layout.value.width, () => detailId.value && layout.value.diameter],
	([id, animated], [previous]) => {
		if (id == null || id !== previous) return
		nextTick(() => {
			if (id === detailId.value && animated === ctx.focusAnimated.value) popover.refresh()
		})
	}, { flush: 'post' })

	async function anchorRect(id: string): Promise<ElementBox | null> {
		const viewport = await measure()
		if (id !== detailId.value || !viewport || ctx.hidden) return null
		const l = layout.value
		const cell = selected.value
		if (!cell) return null
		const x = cell.x - ctx.scrollLeft
		if (x >= l.port || x + l.diameter <= 0) return null
		const pose = ctx.focusAnimated.value ? selectedPose(l, cell, ctx.scrollLeft) : { x: 0, y: 0, scale: 1 }
		const size = l.diameter * pose.scale
		const inset = (l.diameter - size) / 2
		return { left: viewport.left + x + pose.x + inset, top: viewport.top + cell.y + pose.y + inset,
			width: size, height: size }
	}

	function closeDetail() {
		if (detailId.value != null) popover.close()
	}

	function openDetail(member: Member) {
		if (!ctx.canDetail.value || ctx.hidden) return
		if (detailId.value === member.id) { closeDetail(); return }
		if (content.value != null) return
		const current = ++turn
		const opened = popover.openAt({
			value: member,
			readRect: () => anchorRect(member.id),
			onClose() {
				if (current !== turn) return
				detailId.value = null
				motion.releaseFocus()
			},
			onClosed() {
				nextTick(() => { if (current === turn) content.value = null })
			}
		})
		if (!opened) return
		// 插槽中的异步操作完成时，只允许收起当次打开的名片。
		content.value = { ...member, close: () => { if (current === turn) closeDetail() } }
		detailId.value = member.id
		motion.select(member.id)
	}

	/** 换序时跟随同一身份，成员删除或收拢隐藏时关闭面板。 */
	function syncDetail() {
		if (detailId.value == null) return
		if (!ctx.canDetail.value || !detailMember.value || !content.value) { closeDetail(); return }
		if (content.value.item !== detailMember.value.item || content.value.index !== detailMember.value.index) {
			content.value = { ...detailMember.value, close: content.value.close }
		}
	}

	return { popover, detailMember, content, openDetail, closeDetail, syncDetail }
}
