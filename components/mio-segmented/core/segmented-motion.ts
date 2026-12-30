import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { createSliderMotion } from '@/utils/mio/slider-motion'
import type { SegmentedContext } from '../segmented-context'

const SETTLE_LIMIT_MS = 1000

/** 各实例独立取消，弹簧按 Motion 共享时钟经过的毫秒数采样。 */
export function createSegmentedMotion(ctx: SegmentedContext) {
	const track = createNumberTrack()
	const spring = createSliderMotion({
		stiffness: 300, damping: 27, compressionRatio: 0.32, maxCompressionRatio: 0.14
	}, {
		cancel: track.cancel,
		play(render, done) {
			track.play(SETTLE_LIMIT_MS, elapsed => {
				if (!render(elapsed) && elapsed < SETTLE_LIMIT_MS) return
				track.cancel()
				done?.()
			})
		}
	})

	/** 手势接管或动画改向时，优先取当前物理位置。 */
	function visualOffset(): number {
		return ctx.dragOffset.value ?? ctx.animatedFrame.value?.raw ?? Math.max(0, ctx.index.value) * ctx.segmentLength.value
	}

	/** 释放当前帧，静止时位置直接由选中段决定。 */
	function stop() {
		spring.cancel()
		ctx.animatedFrame.value = null
	}

	/** 仅越界拖动松手时带动轨道，普通点选和快速甩动沿用滑块撞边压缩。 */
	function settle(from: number, velocity: number, pulled: boolean) {
		const length = ctx.segmentLength.value
		const to = ctx.index.value * length
		if (ctx.hidden.value || ctx.config.essential.value || ctx.index.value < 0 || length <= 0 ||
			(Math.abs(to - from) < 0.5 && velocity === 0)) return stop()
		const travel = (ctx.items.value.length - 1) * length
		const edge = from < 0 ? -1 : from > travel ? 1 : 0
		let releasing = pulled && edge !== 0
		spring.run({ from, distance: to - from, velocity, travel, thumbLength: length }, frame => {
			if (releasing && (frame.raw - frame.position) * edge <= 0) releasing = false
			ctx.animatedFrame.value = releasing ? { ...frame, elasticRelease: true } : frame
		}, stop)
	}

	/** 松手带入手势速度，点选继承上一帧的速度。仅用户选中不同的值才回传。 */
	function commit(idx: number, velPxPerS?: number, notify = true) {
		const previous = ctx.selection.valueAt(ctx.index.value)
		const from = visualOffset()
		const frame = ctx.animatedFrame.value
		const pulled = ctx.dragOffset.value != null || frame?.elasticRelease === true
		ctx.index.value = idx
		ctx.dragOffset.value = null
		if (previous == null) stop()
		else settle(from, velPxPerS ?? frame?.velocity ?? 0, pulled)
		const value = ctx.selection.valueAt(idx)
		if (notify && value != null && value !== previous) {
			ctx.emit('update:modelValue', value)
			ctx.emit('change', value)
		}
	}

	/** 段长变化时，位置和速度一起换算到新的像素坐标。 */
	function resize(ratio: number) {
		const frame = ctx.animatedFrame.value
		if (frame) settle(frame.raw * ratio, frame.velocity * ratio, frame.elasticRelease === true)
	}

	return { visualOffset, commit, resize, stop, project: spring.project }
}

export type SegmentedMotion = ReturnType<typeof createSegmentedMotion>
