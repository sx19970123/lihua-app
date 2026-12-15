import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import { damp } from '@/utils/mio/damping'
import { createSpringControl } from '@/utils/mio/spring'
import { createMagneticSliderMotion, createSliderPlayback, type SliderFrame } from '@/utils/mio/slider-motion'
import { SWITCH_CAPSULE_TRAVEL, SWITCH_CAPSULE_WIDTH } from '../tokens'
import type { SwitchProps } from '../types'

// 甩动速度阈值，单位为 px/ms。
export const FLING_SPEED = 0.5
const PRESS_DURATION = 36
const STANDARD_TAP_STRETCH_PX = 9.5
const PRESS_SHARE = 0.35
const DEFAULT_MAX_STRETCH = 12
export const TRACK_PULL_LIMIT = 6
const LOADING_STRETCH = 0.13

// 从松手时显示的宽度连续采样；已经拉到峰值时直接进入复原。
function releaseShape(from: number, peak: number, riseMs: number, recoverMs: number) {
	if (peak <= from) riseMs = 0
	if (peak === 0) recoverMs = 0
	function sample(ms: number) {
		if (ms < riseMs) {
			const t = ms / riseMs
			return from + (peak - from) * t * (2 - t)
		}
		if (ms >= riseMs + recoverMs) return 0
		const t = (ms - riseMs) / recoverMs
		return peak * (1 - t) ** 2 * (1 + 2 * t)
	}
	return { sample, duration: riseMs + recoverMs }
}

/** 管理滑钮的按压、移动、碰撞和等待形变。 */
export function useSwitchMotion(props: SwitchProps, native: () => boolean, travel: () => number, thumbWidth: () => number,
	endpoint: () => number, busy: ComputedRef<boolean>) {
	let dragTravel = 1
	let gliding = false
	const progress = ref(endpoint())
	// 轨道形变独立于开关进度，回弹中重新抓取时沿用可见位移。
	const pull = ref(0)
	const recovery = createSliderPlayback()
	let held = 0
	function clearPull() {
		recovery.cancel()
		held = pull.value = 0
	}
	watch(() => props.elastic, enabled => { if (!enabled) clearPull() })
	function pullEdge(over: number) {
		if (!props.elastic) return
		// 接管时仅向原侧继续外拉才继承形变，不把上次位移计入切换行程。
		if (over * held <= 0) held = 0
		pull.value = held + damp(over, 0.35, TRACK_PULL_LIMIT - Math.abs(held))
	}
	function restorePull() {
		const from = pull.value
		if (!from) return
		recovery.play(ms => {
			const remaining = Math.max(0, 1 - ms / 200)
			pull.value = from * remaining ** 3
			return remaining === 0
		})
	}
	// 相对静止宽度的变化量：正值拉长，负值压短。
	const thumbStretch = ref(0)
	const maxStretch = computed(() => {
		const limit = props.maxStretch ?? DEFAULT_MAX_STRETCH
		return Number.isFinite(limit) ? Math.max(0, limit) : DEFAULT_MAX_STRETCH
	})
	const tapStretch = computed(() => {
		const width = thumbWidth()
		// 圆钮按直径、胶囊按行程计算拉伸上限。
		const circle = props.thumbShape === 'circle'
		const travelRatio = circle ? 0.5 : STANDARD_TAP_STRETCH_PX / SWITCH_CAPSULE_TRAVEL
		const widthRatio = circle ? 0.5 : 0.4
		const px = Math.min(travel() * travelRatio, width * widthRatio, maxStretch.value)
		return width > 0 ? Math.max(0, px) / width : 0
	})
	const pressStretch = computed(() => tapStretch.value * PRESS_SHARE)
	const pressPlayback = createSliderPlayback()
	let stopPress: (() => void) | null = null
	/** 从当前形变平滑过渡到按下态。 */
	function pressThumb(stretch: Ref<number>) {
		stopPress?.()
		const from = Math.min(stretch.value, tapStretch.value)
		const target = pressStretch.value
		if (from === target) { stretch.value = target; return }
		const started = Date.now()
		// 接住压扁的把手时行程更长，按静止把手相同的拉伸速度接回按压态。
		const referenceStretch = STANDARD_TAP_STRETCH_PX * PRESS_SHARE / SWITCH_CAPSULE_WIDTH
		const duration = Math.ceil(PRESS_DURATION * Math.max(1, (target - from) / Math.max(target, referenceStretch)))
		const sample = (elapsed: number) => {
			stretch.value = from + (target - from) * Math.min(1, elapsed / duration)
			return elapsed >= duration
		}
		stopPress = () => {
			pressPlayback.cancel()
			sample(Math.max(0, Date.now() - started))
			stopPress = null
		}
		pressPlayback.play(sample, () => { stopPress = null })
	}
	const glide = createSliderPlayback()
	const collision = ref<SliderFrame | null>(null)
	const flingMotion = createMagneticSliderMotion({ stiffness: 820, restitution: 0.28, attraction: 2400,
		compressionRatio: 0.22, maxCompressionRatio: 0.15 })
	let flingTarget: number | null = null
	/** 清理碰撞动画和边缘形变。 */
	function stopFling() {
		flingMotion.cancel()
		flingTarget = null
		collision.value = null
	}
	/** 按释放速度滑向端点并回弹。 */
	function flingTo(target: number, speed: number) {
		flingTarget = target
		stopPress?.()
		const started = Date.now()
		const held = Math.min(thumbStretch.value, tapStretch.value)
		const press = pressStretch.value
		const peak = progress.value !== target && held < press ? press + Math.max(0, held) * 0.25 : held
		const shape = releaseShape(held, peak, 32, 80)
		const travelPx = dragTravel
		const width = thumbWidth()
		const from = progress.value * travelPx
		flingMotion.run({ from, edge: target === 1 ? 1 : -1, speed: Math.min(speed, 1.5) * 1000,
			travel: travelPx, thumbLength: width }, frame => {
			const stretch = shape.sample(Date.now() - started)
			// 在途时延续拉伸，触壁后由压缩接管，离壁时使用原宽。
			if (frame.edge === 0) thumbStretch.value = stretch
			else {
				thumbStretch.value = Math.min(thumbStretch.value, stretch)
				if (frame.rebound > 0 || frame.compression >= width * thumbStretch.value) thumbStretch.value = 0
			}
			progress.value = frame.edge === 0 ? frame.position / travelPx : Number(frame.edge > 0)
			collision.value = frame
		}, () => { flingTarget = null; collision.value = null })
	}
	const guardedPress = ref(false)
	const waitingStretch = ref(0)
	const waitingSpring = createSpringControl(250, 22, 0.001, 0.02)
	watch(() => native() ? 'idle' : busy.value ? 'loading' : guardedPress.value ? 'pressed' : 'idle', (state, previous) => {
		if (previous === 'pressed') stopPress?.()
		if (state === 'pressed') {
			waitingSpring.cancel()
			pressThumb(waitingStretch)
		} else {
			const target = state === 'loading' ? LOADING_STRETCH : 0
			waitingSpring.run(waitingStretch.value, target, 0, stretch => { waitingStretch.value = stretch })
		}
	}, { immediate: true })
	// 绘制和中断接管都使用把手的实际宽度：碰撞先抵消拉伸，再压入静止宽度以内。
	const visibleStretch = computed(() => {
		const stretch = Math.min(tapStretch.value, Math.max(0, waitingStretch.value, thumbStretch.value)) + Math.min(0, thumbStretch.value)
		const compression = collision.value?.compression ?? 0
		if (compression === 0) return stretch
		const ratio = compression / thumbWidth()
		return Math.max(0, stretch - ratio) - ratio
	})
	/** 把在途的反弹和压缩换算为拖动位置。 */
	function takeOverFling() {
		const frame = collision.value
		if (!frame) return
		const stretch = visibleStretch.value
		const waiting = Math.min(tapStretch.value, Math.max(0, waitingStretch.value))
		thumbStretch.value = stretch < waiting ? stretch - waiting : stretch
		// 反弹时轨道进度已到端点，但把手仍在轨道内，把可见位移折回拖动进度。
		if (frame.rebound > 0) {
			const span = Math.max(1, travel() - thumbWidth() * stretch)
			progress.value = Math.max(0, Math.min(1, progress.value - frame.edge * frame.rebound / span))
		}
		stopFling()
	}

	/** 轻触运动中的滑钮时，已有动画继续运行。 */
	function press() {
		if (props.beforeChange) guardedPress.value = true
		else if (!gliding && flingTarget == null) pressThumb(thumbStretch)
	}

	/** 确认横拖后从当前可见位置接管，锁定本次手势的行程。 */
	function beginDrag() {
		recovery.cancel()
		held = pull.value
		dragTravel = Math.max(1, travel())
		if (!props.beforeChange) {
			const moving = gliding || flingTarget != null
			stopGlide()
			takeOverFling()
			if (moving) pressThumb(thumbStretch)
		}
		return dragTravel
	}

	/** 横拖改向后将碰撞中的可见位移并入手势起点。 */
	function resumeDrag() {
		const before = progress.value
		takeOverFling()
		pressThumb(thumbStretch)
		return progress.value - before
	}

	/** 松开时保留当前帧宽度，供确认动画接手。 */
	function release() {
		stopPress?.()
		guardedPress.value = false
	}

	/** 同步确认时继承等待通道的按压宽度。 */
	function approve() {
		waitingSpring.cancel()
		thumbStretch.value = Math.max(thumbStretch.value, waitingStretch.value)
		waitingStretch.value = 0
	}

	/** 停止普通滑行动画。 */
	function stopGlide() {
		glide.cancel()
		gliding = false
	}

	/** 外部接管或模式切换时立即回到已提交的值。 */
	function reset() {
		clearPull()
		release()
		stopGlide()
		stopFling()
		thumbStretch.value = 0
		progress.value = endpoint()
	}
	onBeforeUnmount(() => { reset(); waitingSpring.cancel() })

	/** 只移动到已确定的目标；外部改值与用户提交共用同一段动画。 */
	function slideTo(target: number, releaseVelocity = 0, tapImpulse = 0) {
		release()
		stopGlide()
		// @mio:standard
		if (native()) {
			progress.value = target
			return
		}
		// @mio:end
		if (flingTarget === target && progress.value === target) return
		if (flingTarget != null) takeOverFling()
		const from = progress.value
		if (from !== target) {
			const speed = (target === 1 ? 1 : -1) * releaseVelocity
			if (speed > FLING_SPEED) {
				flingTo(target, speed)
				return
			}
		}
		const duration = Math.round(180 * Math.abs(target - from))
		const tap = from !== target ? tapImpulse : 0
		const held = Math.min(thumbStretch.value, tapStretch.value)
		const peak = tap > 0 ? Math.max(held, pressStretch.value + (tapStretch.value - pressStretch.value) * tap) : held
		const shape = releaseShape(held, peak, 56 * tap, 80 + 32 * tap)
		gliding = true
		glide.play(ms => {
			const t = duration === 0 ? 1 : Math.min(1, ms / duration)
			// 轻点时位移缓起，先让前缘伸出，再由后缘追上；长按松手直接滑出。
			const remaining = (1 - t) ** 2 * (1 + 2 * t * tap)
			progress.value = target + (from - target) * remaining
			thumbStretch.value = shape.sample(ms)
			return ms >= duration && ms >= shape.duration
		}, () => { gliding = false })
	}

	/** 非横向触摸让位，保留仍在运行的移动动画。 */
	function cancelPress() {
		release()
		if (!gliding && flingTarget == null && !props.beforeChange) slideTo(endpoint())
	}

	return { progress, pull, maxStretch, pullEdge, restorePull, thumbStretch: visibleStretch, collision, press, beginDrag, resumeDrag,
		release, approve, reset, slideTo, flingTo, cancelPress }
}
