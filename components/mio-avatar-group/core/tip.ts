import { computed, shallowRef } from 'vue'
import type { ElementBox } from '@/utils/mio/components/measure'
import { nextOverlayLayer } from '@/utils/mio/components/overlay-layer'
import { MIO_GAP_XS } from '@/utils/mio/tokens'
import type { GroupContext } from '../avatar-group-context'
import { TIP_HEIGHT } from './layout'

/** 固定层在预览开始或宿主刷新时定位，横向切换成员由同一条 Motion 轨迹驱动。 */
export function createGroupTip(ctx: GroupContext, measure: () => Promise<ElementBox | null>, area: () => ElementBox) {
	const origin = shallowRef<{ left: number, top: number, layer: number } | null>(null)
	let turn = 0

	/** 优先复用命中时的视口坐标，顶部空间不足时把昵称放到头像下方。 */
	async function placeTip(known?: ElementBox) {
		const current = ++turn
		origin.value = null
		const box = known ?? await measure()
		if (box && current === turn) positionTip(box)
	}

	/** 刷新只更新量测开始时的那次预览。即使重新点开同一成员，旧坐标也不再适用。 */
	function prepareTipRefresh() {
		if (!ctx.focused.value) return null
		const current = turn
		return (box: ElementBox) => {
			if (current !== turn) return
			turn++
			positionTip(box)
		}
	}

	/** 同一次预览复用已有浮层层级。 */
	function positionTip(box: ElementBox) {
		if (ctx.hidden || !ctx.focused.value) return
		const bounds = area()
		const above = box.top - TIP_HEIGHT - MIO_GAP_XS
		const below = box.top + box.height + MIO_GAP_XS
		const bottom = bounds.top + bounds.height - TIP_HEIGHT
		const top = Math.max(bounds.top, Math.min(bottom, above >= bounds.top ? above : below))
		origin.value = { left: box.left, top, layer: origin.value?.layer ?? nextOverlayLayer() }
	}

	const tipStyle = computed(() => {
		const { port, cells, diameter } = ctx.layout.value
		const width = Math.min(port, ctx.tipWidth.value)
		const anchor = origin.value
		let left = anchor?.left ?? 0
		if (!ctx.focusAnimated.value) {
			const cell = cells.find(entry => entry.id === ctx.focused.value?.id)
			const x = (cell?.x ?? 0) + (diameter - width) / 2 - ctx.scrollLeft
			left += Math.max(0, Math.min(port - width, x))
		}
		return {
			left: left + 'px', top: (anchor?.top ?? -TIP_HEIGHT) + 'px', zIndex: anchor?.layer ?? 0,
			width: width + 'px', height: TIP_HEIGHT + 'px',
			...(!ctx.focusAnimated.value && ctx.tipMember.value ? { opacity: 1 } : {})
		}
	})

	return { placeTip, prepareTipRefresh, tipStyle }
}
