// 分段器·运动：滑块视觉位置、落位弹簧与提交选中
import type { SegmentedContext } from '../segmented-context'

export type SegmentedMotion = {
	// 当前视觉位置（手势抢断/弹簧起点取值用）
	visualOffset : () => number
	// 提交选中：弹簧滑到位 + 对外回传（值未变不 emit）
	commit : (idx : number, velPxPerS ?: number, notify ?: boolean) => void
}

export const createSegmentedMotion = (ctx : SegmentedContext) : SegmentedMotion => {
	// 当前视觉位置（手势抢断/弹簧起点取值用）
	const visualOffset = () : number => ctx.dragOffset.value != null ? ctx.dragOffset.value : (ctx.animatedFrame.value != null ? ctx.animatedFrame.value.raw : Math.max(0, ctx.index.value) * ctx.segmentLength.value)

	const springDone = () : void => { ctx.animatedFrame.value = null }

	// 提交选中：弹簧滑到位 + 对外回传（值未变不 emit）
	const commit = (idx : number, velPxPerS ?: number, notify : boolean = true) => {
		// 点选改向时承接这一帧的惯性；拖动松手或取消则使用手势给出的速度（可为 0）。
		const velocity = velPxPerS ?? ctx.animatedFrame.value?.velocity ?? 0
		ctx.springCtl.cancel()
		const previousValue = ctx.selection.valueAt(ctx.index.value)
		const from = visualOffset()
		// 只有越界松手才带动轨道回弹，点选和普通甩动保留撞边压缩。
		const travel = (ctx.items.value.length - 1) * ctx.segmentLength.value
		const edge = from < 0 ? -1 : from > travel ? 1 : 0
		let releasing = edge !== 0 && (ctx.dragOffset.value != null || ctx.animatedFrame.value?.elasticRelease === true)
		const to = Math.max(0, idx) * ctx.segmentLength.value
		ctx.index.value = idx
		ctx.dragOffset.value = null
		if (ctx.segmentLength.value > 0 && (Math.abs(to - from) >= 0.5 || velocity !== 0)) {
			const length = ctx.segmentLength.value
			ctx.springCtl.run({ from, distance: to - from, velocity,
				travel, thumbLength: length }, frame => {
				if (releasing && (frame.raw - frame.position) * edge <= 0) releasing = false
				ctx.animatedFrame.value = releasing ? { ...frame, elasticRelease: true } : frame
			}, springDone)
		} else {
			ctx.animatedFrame.value = null
		}
		const v = ctx.selection.valueAt(idx)
		if (notify && v != null && v !== previousValue) {
			ctx.emit('update:modelValue', v)
			ctx.emit('change', v)
		}
	}
	return { visualOffset, commit }
}
