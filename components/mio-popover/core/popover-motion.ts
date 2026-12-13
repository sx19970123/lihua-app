// 时间单位 ms。缩放先快速展开，过冲后平缓落定，内容比底色稍晚出现。
const MOTION = {
	start: 0.37, near: 0.94, peak: 1.027, end: 0.8,
	fastMs: 100, peakMs: 200, enterMs: 350, leaveMs: 110,
	fadeMs: 90, contentDelay: 30
}

const PREVIEW = { menuDelay: 48, liftMs: 300, dimMs: 180, returnMs: 220 }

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

/** 三次曲线衔接快速展开、减速和轻微回落，起点可承接尚未完成的退场。 */
export function enterScale(ms: number, from: number): number {
	const m = MOTION
	if (ms < m.fastMs) {
		const t = 1 - ratio(ms, m.fastMs)
		return m.near - (m.near - from) * t * (0.3 + 0.7 * t)
	}
	if (ms < m.peakMs) {
		const t = 1 - ratio(ms - m.fastMs, m.peakMs - m.fastMs)
		return m.peak - (m.peak - m.near) * t * t
	}
	const t = ratio(ms - m.peakMs, m.enterMs - m.peakMs)
	return m.peak + (1 - m.peak) * t * t * (3 - 2 * t)
}

/** 让缩放、面板透明度与内容透明度共享时钟。 */
export function motionFrame(open: boolean, from: MotionFrame, ms: number): MotionFrame {
	const m = MOTION
	if (open) {
		const scale = from.scale >= m.near
			? from.scale + (1 - from.scale) * ratio(ms, m.fastMs)
			: enterScale(ms, from.scale)
		return {
			scale,
			opacity: from.opacity + (1 - from.opacity) * ratio(ms, m.fadeMs),
			content: from.content + (1 - from.content) * ratio(ms - m.contentDelay, m.fadeMs)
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
export function previewFrame(open: boolean, from: MotionFrame, ms: number): MotionFrame {
	const start = from.preview ?? { lift: 0, press: 1, mask: 0 }
	const panel = motionFrame(open, from, open ? Math.max(0, ms - PREVIEW.menuDelay) : ms)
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
export function createPopoverMotion(write: (frame: MotionFrame) => void) {
	let current = initialFrame()
	let frameId: number | null = null
	let generation = 0

	/** 释放未执行的下一帧。 */
	function cancel() {
		generation++
		if (frameId == null) return
		// #ifdef APP || WEB
		cancelAnimationFrame(frameId)
		// #endif
		// #ifndef APP || WEB
		clearTimeout(frameId)
		// #endif
		frameId = null
	}

	/** 退场交接和动画共用一条可取消的帧队列。 */
	function nextFrame(callback: () => void) {
		// #ifdef APP || WEB
		frameId = requestAnimationFrame(callback)
		// #endif
		// #ifndef APP || WEB
		frameId = setTimeout(callback, 16)
		// #endif
	}

	/** 新一轮挂载前清除上次的终态。 */
	function reset() {
		cancel()
		current = initialFrame()
		// 先以原尺寸量测，待定位完成后的首帧再从起始缩放展开。
		write({ scale: 1, opacity: 0, content: 0 })
	}

	/** 每帧只写视觉属性，定位结果在动画期间保持不变。 */
	function play(open: boolean, done: () => void, preview = false) {
		cancel()
		const run = generation
		const from = current
		const duration = preview ? (open ? MOTION.enterMs + PREVIEW.menuDelay : PREVIEW.returnMs)
			: (open ? MOTION.enterMs : MOTION.leaveMs)
		const sample = preview ? previewFrame : motionFrame
		const start = Date.now()
		/** 用真实经过的时长补偿掉帧。 */
		function tick() {
			if (run !== generation) return
			frameId = null
			const elapsed = Math.max(0, Date.now() - start)
			current = sample(open, from, elapsed)
			write(current)
			if (run !== generation) return
			if (elapsed >= duration) {
				done()
				return
			}
			nextFrame(tick)
		}
		tick()
	}

	return { play, reset, cancel, nextFrame, sync: () => write(current), lift: () => current.preview?.lift ?? 0 }
}
