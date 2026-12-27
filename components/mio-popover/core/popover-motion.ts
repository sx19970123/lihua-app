import { computed } from 'vue'
import type { Ref } from 'vue'
import { clock } from '@/shared/mio/motion/core/clock'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import type { Placement } from './popover-layout'

// 时间单位 ms。缩放先快速展开，过冲后平缓落定，内容比底色稍晚出现。
const MOTION = {
	start: 0.37, near: 0.94, peak: 1.027, end: 0.8,
	peakMs: 160, enterMs: 250, leaveMs: 110, resumeMs: 80,
	fadeMs: 90, contentDelay: 30
}

const PREVIEW = { menuDelay: 48, liftMs: 300, dimMs: 180, returnMs: 220 }

export type PopoverMotionOptions = { instant: boolean, elastic: boolean, duration?: number }
export type LiftFrame = { lift: number, press: number, mask: number }
export type MotionFrame = { scale: number, opacity: number, content: number, preview?: LiftFrame }

/** 收起态用于首次量测完成后的第一帧。 */
function initialFrame(): MotionFrame {
	return { scale: MOTION.start, opacity: 0, content: 0 }
}

/** 将时间限制在一段动画的有效进度内。 */
function ratio(elapsed: number, duration: number): number {
	return Math.min(1, Math.max(0, elapsed / duration))
}

/** 上下两端中离原点更远的一端最多回弹一个边距。提前确定峰值，逐帧截断会在峰顶停顿。 */
function panelPeak(panel: Placement | null | undefined): number {
	if (panel == null) return MOTION.peak
	const reach = Math.max(panel.originY, panel.height - panel.originY)
	return Math.min(MOTION.peak, 1 + MIO_GAP_SM / reach, panel.maxScale ?? MOTION.peak)
}

/** 无回弹时用完整入场时间减速至原尺寸，不在峰值处停等。 */
export function enterScale(ms: number, from: number, peak = MOTION.peak): number {
	const m = MOTION
	const riseMs = peak > 1 ? m.peakMs : m.enterMs
	if (ms < riseMs) {
		// 混合二次和三次缓出，短菜单约 96ms 展开到 94%。
		const t = 1 - ratio(ms, riseMs)
		return from + (peak - from) * (1 - t * t * (0.7 + 0.3 * t))
	}
	const t = ratio(ms - m.peakMs, m.enterMs - m.peakMs)
	return peak + (1 - peak) * t * t * (3 - 2 * t)
}

/** 让缩放、面板透明度与内容透明度共享时钟。 */
export function motionFrame(open: boolean, from: MotionFrame, ms: number, peak = MOTION.peak, enterMs = MOTION.enterMs): MotionFrame {
	const m = MOTION
	if (open) {
		// 面板各阶段等比调整。负值表示预览仍在抬起，零时长也要等到菜单开始时再落位。
		const elapsed = ms < 0 ? 0 : ms >= enterMs ? m.enterMs : ms / enterMs * m.enterMs
		// 刚开始收起就重开时，已接近原尺寸的面板直接归位。
		const scale = from.scale >= m.near
			? from.scale + (1 - from.scale) * ratio(elapsed, m.resumeMs)
			: enterScale(elapsed, from.scale, peak)
		return {
			scale,
			opacity: from.opacity + (1 - from.opacity) * ratio(elapsed, m.fadeMs),
			content: from.content + (1 - from.content) * ratio(elapsed - m.contentDelay, m.fadeMs)
		}
	}
	const t = ratio(ms, m.leaveMs)
	return {
		scale: from.scale * (1 - (1 - m.end) * t * t),
		opacity: from.opacity * (1 - t),
		content: from.content * (1 - t)
	}
}

/** 预览先抬起，菜单稍后展开。反向时从当前帧回到原卡，不重播按压。 */
export function previewFrame(open: boolean, from: MotionFrame, ms: number, peak = MOTION.peak, enterMs = MOTION.enterMs): MotionFrame {
	const start = from.preview ?? { lift: 0, press: 1, mask: 0 }
	const panel = motionFrame(open, from, open ? ms - PREVIEW.menuDelay : ms, peak, enterMs)
	const t = ratio(ms, open ? PREVIEW.liftMs : PREVIEW.returnMs)
	const progress = open ? 1 - Math.pow(1 - t, 3) : t * t * (3 - 2 * t)
	const dim = ratio(ms, open ? PREVIEW.dimMs : PREVIEW.returnMs)
	panel.preview = {
		lift: start.lift + ((open ? 1 : 0) - start.lift) * progress,
		press: start.press * (1 - progress),
		mask: start.mask + ((open ? 1 : 0) - start.mask) * dim
	}
	return panel
}

/** 切换方向保留当前画面，只有最后一轮动画可以通知完成。 */
export function createPopoverMotion(write: (frame: MotionFrame) => void, options: () => PopoverMotionOptions,
	placement: Readonly<Ref<Placement | null | undefined>>) {
	const peak = computed(() => panelPeak(placement.value))
	let current = initialFrame()
	let track: ReturnType<typeof createNumberTrack> | undefined
	let finish: (() => void) | undefined
	let detach: (() => void) | undefined

	/** 释放开合轨道和 Android 尚未完成的原卡交接。 */
	function cancel() {
		finish = undefined
		track?.cancel()
		detach?.()
		detach = undefined
	}

	/** 原卡交接只订阅一帧，时钟不可用时同步完成。 */
	function nextFrame(callback: () => void) {
		try {
			detach = clock.subscribe(() => {
				detach?.()
				detach = undefined
				callback()
			})
		} catch {
			callback()
		}
	}

	/** 新一轮挂载前清除上次的终态。 */
	function reset() {
		cancel()
		current = initialFrame()
		// 先以原尺寸量测，待定位完成后的首帧再从起始缩放展开。
		write({ scale: 1, opacity: 0, content: 0 })
	}

	/** 面板、预览、遮罩和滑选命中共用一条 Motion 时间线。 */
	function play(open: boolean, done: () => void, preview = false) {
		cancel()
		const from = current
		// 本轮沿用起播时的面板偏好。预览抬起和退场仍按各自的时长播放。
		const { instant, elastic, duration: custom } = options()
		const enterMs = custom != null && Number.isFinite(custom) && custom >= 0 ? custom : MOTION.enterMs
		const duration = preview ? (open ? Math.max(PREVIEW.liftMs, enterMs + PREVIEW.menuDelay) : PREVIEW.returnMs)
			: (open ? enterMs : MOTION.leaveMs)
		const sample = preview ? previewFrame : motionFrame

		/** 从最后一次实际绘制的帧接续。 */
		function render(elapsed: number) {
			current = sample(open, from, elapsed, elastic ? peak.value : 1, enterMs)
			write(current)
		}
		/** 写入末帧时可能已经被另一轮开合接管。 */
		function complete() {
			if (finish !== settle) return
			finish = undefined
			done()
		}
		/** 必要动效直接落位，仍执行当前方向的完成通知。 */
		function settle() {
			track?.cancel()
			render(duration)
			complete()
		}
		finish = settle
		if (instant || duration === 0) return settle()
		track ??= createNumberTrack()
		try {
			track.play(duration, render, complete)
		} catch {
			if (finish === settle) settle()
		}
	}

	return { play, reset, cancel, nextFrame, settle: () => finish?.(), sync: () => write(current), lift: () => current.preview?.lift ?? 0 }
}
