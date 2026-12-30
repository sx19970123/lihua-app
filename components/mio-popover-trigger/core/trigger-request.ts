import type { Ref } from 'vue'
import type { MioPopoverController, MioPopoverRequest } from '@/components/mio-popover/types'
import { HOLD_PREVIEW_SCALE } from '@/shared/mio/popover/hold'
import { createPreviewSlide, type PreviewSlide } from '@/shared/mio/popover/slide'
import { readElementRect, validBox, type ElementBox } from '@/utils/mio/components/measure'

type Source = { popover: MioPopoverController, x: number, y: number }

/** 一次长按共用原卡量测、首指滑选和弹层请求。预排版期间仍允许滚动和轻点。 */
export function createTriggerRequest(anchor: Ref<UniElement | null>, source: Source, value: unknown,
	scale: () => number, shape: () => Pick<MioPopoverRequest, 'previewRadius' | 'previewRow'>, onHidden: (hidden: boolean) => void) {
	let active = true
	let slide: PreviewSlide | null = null
	let request: MioPopoverRequest | null = null
	let pending: Promise<ElementBox | null> | null = null

	/** 只读取本次触发器未缩放的外壳。归位时允许原卡移动。 */
	async function readRect() {
		if (!active) return null
		const element = anchor.value
		const rect = await readElementRect(element)
		if (!active || element !== anchor.value || !validBox(rect)) return null
		return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
	}

	/** 交接前沿用原卡当前比例，副本接管后锁定入场起点。 */
	function makeRequest(rect: ElementBox, contact: PreviewSlide): MioPopoverRequest {
		let initial: number | undefined
		const next: MioPopoverRequest = {
			value, rect, slide: contact, readRect, previewScale: HOLD_PREVIEW_SCALE, ...shape(),
			get scale() { return initial ?? scale() },
			setHidden(hidden) {
				if (!active || request !== next) return
				if (!hidden) request = null
				if (slide == null) return
				if (hidden) initial ??= scale()
				onHidden(hidden)
			}
		}
		return next
	}

	/** 预读跨过长按阈值时，由正式打开接续，避免重复提交。 */
	async function prepare() {
		pending = readRect()
		const rect = await pending
		pending = null
		if (!active || slide != null || rect == null) return
		const next = makeRequest(rect, createPreviewSlide(source.x, source.y))
		request = next
		try {
			if (!source.popover.prepare?.(next)) request = null
		} catch {
			request = null
			source.popover.cancel(next)
		}
	}

	/** 已就绪的预排版可同步入场，尚未返回时立即接收首指移动。 */
	async function open() {
		// 只继承仍在宿主中的滑选。旧预览卸载时会取消它持有的触点。
		slide = request?.slide ?? createPreviewSlide(source.x, source.y)
		if (request == null) {
			const rect = await (pending ?? readRect())
			if (!active || rect == null) return false
			request = makeRequest(rect, slide)
		}
		return source.popover.open(request)
	}

	/** 先作废原卡回调，再撤销仍由宿主持有的请求。 */
	function cancel() {
		active = false
		slide?.cancel()
		if (request != null) source.popover.cancel(request)
	}

	return {
		prepare, open, cancel,
		get slide() { return slide },
		get opened() { return slide != null && request != null }
	}
}
