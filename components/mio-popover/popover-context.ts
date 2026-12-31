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
export type PopoverState = ReturnType<typeof createPopoverState>

/** 定位、动效和滑选共用当前请求与节点。 */
function createPopoverState(page: UniPage | null, createPlatform: (target: MotionTarget) => PopoverPlatform,
	motionOptions: () => PopoverMotionOptions) {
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
	const layout = computed(() => panelStyles(placement.value))
	return {
		page, anchor, dynamicAnchor, layer, frame, viewport, body, preview, previewShadow, dragEl, mask,
		request, widthLimit, placement, phase, motion, scroll, bounds, branches, rendered, platform, layout, syncMask
	}
}

/** 每个实例只绑定一个宿主，预排版和直接打开共用同一套检查。 */
export function createPopoverContext(page: UniPage | null, createPlatform: (target: MotionTarget) => PopoverPlatform,
	isAndroid: boolean, motionOptions: () => PopoverMotionOptions, canPreview: () => boolean) {
	const ctx = createPopoverState(page, createPlatform, motionOptions)
	const visibility = createPopoverVisibility(ctx, isAndroid)

	/** 预排版只能由原请求确认，交接时保留原卡实时缩放比例。 */
	function present(next: MioPopoverRequest, prepare: boolean) {
		if (!canPreview()) return false
		if (ctx.phase.value === 'preparing') return !prepare && ctx.request.value === next && visibility.open()
		if (!visibility.available() || !validBox(next.rect) || !Number.isFinite(next.scale) || next.scale <= 0) return false
		if (next.previewScale != null && (!Number.isFinite(next.previewScale) || next.previewScale <= 0)) return false
		ctx.request.value = next
		return prepare ? visibility.prepare() : visibility.open()
	}

	const host: MioPopoverHost = {
		canPreview,
		prepare: isAndroid ? next => present(next, true) : undefined,
		open: next => present(next, false),
		openAt(next) {
			if (!visibility.available()) return false
			ctx.dynamicAnchor.value = next
			return visibility.open()
		},
		refresh: visibility.refresh,
		close: visibility.close,
		cancel(target) {
			if (ctx.request.value === target) visibility.dismiss()
		}
	}
	return { ...ctx, host, visibility }
}
