// 分段器·手势：方向判定、滑块拖动、速度采样、松手选段与到位轻震
import { findTouch, touchHasEnded } from '@/utils/components/touch'
import { damp } from '@/utils/damping'
import { haptic } from '@/utils/haptic'
import type { SegmentedContext } from './segmented-context'

// 拖过尽头时越界量的阻尼
const OVER_DRAG = 0.3

export type SegmentedGesture = {
	onTouchStart : (e : UniTouchEvent) => void
	onTouchMove : (e : UniTouchEvent) => void
	onTouchEnd : (e : UniTouchEvent) => void
	onTouchCancel : (e ?: UniTouchEvent, settle ?: boolean) => void
}

export const createSegmentedGesture = (ctx : SegmentedContext) : SegmentedGesture => {
	let startX = 0
	let startY = 0
	let lockPosition = 0
	let baseOffset = 0
	let dragging : boolean | null = null
	let startClient = 0
	// fling 末速度追踪（EMA 平滑；松手前停顿>80ms 视为有意停住，速度作废）
	let velMs = 0
	let lastOffset = 0
	let trackT = 0

	// 到位轻震：滑块最近段每变一下；松手目标不同于已震位置再补一下（fling 越段）。点选不震
	let tickIndex = -1
	const tick = () : void => {
		haptic('light')
	}


	// 松手目标段回避禁用段：按与落点距离向外扫描最近可用段
	const resolveTarget = (target : number) : number => {
		const arr = ctx.items.value
		for (let d = 0; d < arr.length; d++) {
			const lo = target - d
			if (lo >= 0 && lo < arr.length && !arr[lo].disabled) {
				return lo
			}
			const hi = target + d
			if (d > 0 && hi >= 0 && hi < arr.length && !arr[hi].disabled) {
				return hi
			}
		}
		return ctx.index.value
	}

	const clampIndex = (i : number) : number => {
		const n = ctx.items.value.length
		return Math.max(0, Math.min(n - 1, i))
	}

	// 按下不冻结动画：确认沿排列方向拖动滑块才冻结，轻点/其他方向滑动时动画照常走完
	const onTouchStart = (e : UniTouchEvent) => {
		if (ctx.dragTouchId != null || ctx.index.value < 0 || ctx.isDisabledAll.value || ctx.items.value.length < 2) {
			return
		}
		const t = e.changedTouches.length > 0 ? e.changedTouches[0] : e.touches[0]
		if (t == null) {
			return
		}
		ctx.dragTouchId = t.identifier
		startX = t.screenX
		startY = t.screenY
		dragging = null
		velMs = 0
		trackT = Date.now()
		startClient = ctx.props.vertical ? t.clientY : t.clientX
		const x0 = ctx.motion.visualOffset()
		tickIndex = ctx.segmentLength.value > 0 ? Math.round(Math.max(0, Math.min((ctx.items.value.length - 1) * ctx.segmentLength.value, x0)) / ctx.segmentLength.value) : ctx.index.value
		ctx.layout.measure(true)
	}

	const onTouchMove = (e : UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id == null || ctx.segmentLength.value <= 0 || ctx.isDisabledAll.value) {
			return
		}
		const p = findTouch(e.changedTouches, id) ?? findTouch(e.touches, id)
		if (p == null) {
			return
		}
		const position = ctx.props.vertical ? p.screenY : p.screenX
		if (dragging == null) {
			const dx = p.screenX - startX
			const dy = p.screenY - startY
			// 位移过 5px 才定方向，垂直于主轴的手势交给页面
			if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
				ctx.pressIdx.value = -1
				const along = ctx.props.vertical ? dy : dx
				const across = ctx.props.vertical ? dx : dy
				if (Math.abs(along) <= Math.abs(across)) {
					dragging = false
					return
				}
				// 容器可能已滚动或换位，等本轮坐标就绪再判断是否按在滑块上。
				const origin = ctx.groupStart
				if (origin == null) return
				const thumbOffset = ctx.motion.visualOffset()
				dragging = startClient >= origin + thumbOffset - 4 && startClient <= origin + thumbOffset + ctx.segmentLength.value + 4
				if (dragging) {
					e.preventDefault()
					// 锁定拖动这一刻才冻结动画，冻结位即起拖点
					ctx.springCtl.cancel()
					const cur = ctx.motion.visualOffset()
					ctx.animatedOffset.value = null
					ctx.dragOffset.value = cur
					baseOffset = cur
					lastOffset = cur
					trackT = Date.now()
					lockPosition = position
				}
			}
			return
		}
		if (dragging !== true) {
			return
		}
		e.preventDefault()
		const maxOffset = (ctx.items.value.length - 1) * ctx.segmentLength.value
		const raw = baseOffset + (position - lockPosition)
		// 拖过尽头：越界量按阻尼计入，渲染时转成滑块压缩
		const x = raw > maxOffset ? maxOffset + damp(raw - maxOffset, OVER_DRAG) : (raw < 0 ? damp(raw, OVER_DRAG) : raw)
		ctx.dragOffset.value = x
		// 末速度 EMA（px/ms）
		const now = Date.now()
		const dt = now - trackT
		if (dt > 0) {
			velMs = velMs * 0.7 + ((x - lastOffset) / dt) * 0.3
		}
		lastOffset = x
		trackT = now
		// 到位轻震（排在最后：震动异常不影响手势）
		const near = Math.round(Math.max(0, Math.min(maxOffset, x)) / ctx.segmentLength.value)
		if (near !== tickIndex) {
			tickIndex = near
			tick()
		}
	}

	const onTouchEnd = (e : UniTouchEvent) => {
		const id = ctx.dragTouchId
		if (id != null && !touchHasEnded(e, id)) return
		ctx.pressIdx.value = -1
		if (id == null) return
		if (ctx.isDisabledAll.value || ctx.segmentLength.value <= 0) {
			onTouchCancel()
			return
		}
		ctx.dragTouchId = null
		// 未成拖动（轻点/纵向让位/没按在滑块上）：动画没停过，无需复位
		if (dragging !== true) {
			dragging = null
			return
		}
		dragging = null
		if (ctx.segmentLength.value <= 0) {
			return
		}
		const cur = ctx.dragOffset.value != null ? ctx.dragOffset.value : ctx.index.value * ctx.segmentLength.value
		// fling：末速够猛→目标至少推进到方向上的下一分界（快甩飞段）；否则落最近段
		const vel = (Date.now() - trackT < 80) ? velMs : 0
		let idx : number
		if (Math.abs(vel) > 0.5) {
			const pos = cur / ctx.segmentLength.value
			idx = clampIndex(vel > 0 ? Math.ceil(pos + 0.001) : Math.floor(pos - 0.001))
		} else {
			idx = clampIndex(Math.round(cur / ctx.segmentLength.value))
		}
		const target = resolveTarget(idx)
		ctx.motion.commit(target, vel * 1000)
		if (target !== tickIndex) {
			tickIndex = target
			tick()
		}
	}
	const onTouchCancel = (e ?: UniTouchEvent, settle : boolean = true) => {
		const id = ctx.dragTouchId
		if (e != null && id != null && e.changedTouches.length > 0 && findTouch(e.changedTouches, id) == null) return
		ctx.dragTouchId = null
		ctx.pressIdx.value = -1
		dragging = null
		if (ctx.dragOffset.value != null) {
			if (settle) ctx.motion.commit(ctx.index.value, 0, false)
			else ctx.dragOffset.value = null
		}
	}
	return { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel }
}
