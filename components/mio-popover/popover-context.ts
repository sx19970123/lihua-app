import { computed, ref, shallowRef } from 'vue'
import type { MioMaskExpose } from '@/components/mio-mask/types'
import type { MioPopoverAnchor, MioPopoverHost, MioPopoverRequest } from './types'
import type { MotionTarget, PopoverPlatform } from './core/popover-platform'
import { validBox } from '@/utils/mio/components/measure'
import type { Box } from './core/popover-layout'
import type { PanelPlan } from './core/preview-presentation'
import { panelStyles, previewTransform } from './core/preview-presentation'
import { createPopoverMotion } from './core/popover-motion'
import type { PopoverMotionOptions } from './core/popover-motion'
import { createPopoverScroll } from './core/popover-scroll'
import { createPopoverVisibility } from './core/popover-visibility'

export type Phase = 'hidden' | 'preparing' | 'measuring' | 'entering' | 'open' | 'leaving'

/** 每个实例仅持有正在显示的请求，无需监听整份业务列表。 */
export function createPopoverContext(page: UniPage | null, createPlatform: (target: MotionTarget) => PopoverPlatform,
	deferPreviewRelease: boolean, motionOptions: () => PopoverMotionOptions) {
	const anchor = ref<UniElement | null>(null)
	const layer = ref<UniElement | null>(null)
	const frame = ref<UniElement | null>(null)
	const viewport = ref<UniElement | null>(null)
	const body = ref<UniElement | null>(null)
	const preview = ref<UniElement | null>(null)
	const previewShadow = ref<UniElement | null>(null)
	const dragEl = ref<UniElement | null>(null)
	const mask = ref<MioMaskExpose | null>(null)
	const request = shallowRef<MioPopoverRequest | null>(null)
	const dynamicAnchor = shallowRef<MioPopoverAnchor | null>(null)
	const widthLimit = ref<number | null>(null)
	const placement = shallowRef<PanelPlan | null>(null)
	const bounds = shallowRef<{ area: Box, top: number } | null>(null)
	const branches = ref(0)
	const phase = ref<Phase>('hidden')
	const rendered = computed(() => phase.value !== 'hidden')
	const platform = createPlatform({ frame, body, preview, previewShadow, dragEl })
	let lastDim = 0
	/** 遮罩引用可能晚于定位返回，补写这一帧，零进度也保持挂载。 */
	function syncMask() {
		if (request.value != null) mask.value?.setProgress(lastDim, true)
	}
	const motion = createPopoverMotion(value => {
		const plan = placement.value
		const current = request.value
		if (value.preview == null || current == null || plan == null || !('preview' in plan)) {
			lastDim = 0
			platform.write(value)
			return
		}
		const transform = previewTransform(plan, value.preview, current.scale)
		platform.write(value, transform)
		// 内容可见即可交接原手指，新的点击仍等到开场动画完成。
		if (value.content > 0) current.slide?.frame(value.scale, transform.offsetY)
		if (lastDim !== value.preview.mask) {
			lastDim = value.preview.mask
			syncMask()
		}
	}, motionOptions, placement)
	const scroll = createPopoverScroll(placement)
	const ctx = { page, anchor, dynamicAnchor, layer, frame, viewport, body, preview, mask, request, widthLimit, placement, phase, motion, scroll, bounds, branches }
	const visibility = createPopoverVisibility(ctx, deferPreviewRelease)

	/** 接受预览前检查原卡尺寸和缩放比例。 */
	function accept(next: MioPopoverRequest) {
		if (!visibility.available() || !validBox(next.rect) || !Number.isFinite(next.scale) || next.scale <= 0) return false
		if (next.previewScale != null && (!Number.isFinite(next.previewScale) || next.previewScale <= 0)) return false
		request.value = next
		return true
	}

	/** 预排版不隐藏原卡、不挂载遮罩，复用正常打开时的量测和取消逻辑。 */
	function prepare(next: MioPopoverRequest) {
		if (!accept(next)) return false
		visibility.prepare()
		return true
	}

	const host: MioPopoverHost = {
		openAt(next) {
			if (!visibility.available()) return false
			dynamicAnchor.value = next
			return visibility.open()
		},
		refresh: visibility.refresh,
		open(next) {
			if (phase.value === 'preparing' ? request.value !== next : !accept(next)) return false
			return visibility.open()
		},
		close: visibility.close,
		cancel(target) {
			if (request.value === target) visibility.dismiss()
		}
	}
	const layout = computed(() => panelStyles(placement.value))
	return { ...ctx, previewShadow, dragEl, rendered, platform, layout, host, prepare, syncMask, visibility }
}
