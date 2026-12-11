import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { findTouch, smoothDragVelocity, touchHasEnded } from '@/utils/components/touch'
import { createSpringControl } from '@/utils/spring'
import { haptic } from '@/utils/haptic'
import { createMagneticSliderMotion, createSliderPlayback, type SliderFrame } from '@/utils/slider-motion'
import type { SwitchProps, SwitchValue } from './types'

// 与分段器一致，末速度超过 0.5 px/ms 才视为甩动。
const FLING_SPEED = 0.5
const PRESS_DURATION = 36
const STANDARD_TAP_STRETCH_PX = 9.5
const PRESS_SHARE = 0.35
const DEFAULT_MAX_STRETCH = 12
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

/** 管理单指拖动、吸附动画及异步提交，外部改值或锁定可接管在途操作。 */
export function useSwitchInteraction(props: SwitchProps, native: () => boolean, travel: () => number, thumbWidth: () => number,
	measure: () => void, emitValue: (value: SwitchValue) => void) {
	const off = () => props.uncheckedValue ?? false
	const on = () => props.checkedValue ?? true
	const value = ref<SwitchValue>(props.modelValue ?? off())
	const endpoint = () => value.value === on() ? 1 : 0
	const progress = ref(endpoint())
	// 相对静止宽度的变化量：正值拉长，负值压短。
	const thumbStretch = ref(0)
	const tapStretch = computed(() => {
		const width = thumbWidth()
		const limit = props.maxStretch ?? DEFAULT_MAX_STRETCH
		// 圆钮可拉长半个直径；胶囊按中号 22px 行程标定。
		const circle = props.thumbShape === 'circle'
		const travelRatio = circle ? 0.5 : STANDARD_TAP_STRETCH_PX / 22
		const widthRatio = circle ? 0.5 : 0.4
		const px = Math.min(travel() * travelRatio, width * widthRatio, Number.isFinite(limit) ? limit : DEFAULT_MAX_STRETCH)
		return width > 0 ? Math.max(0, px) / width : 0
	})
	const pressStretch = computed(() => tapStretch.value * PRESS_SHARE)
	const pressPlayback = createSliderPlayback()
	let stopPress: (() => void) | null = null
	function pressThumb(stretch: Ref<number>) {
		stopPress?.()
		const from = Math.min(stretch.value, tapStretch.value)
		const target = pressStretch.value
		if (from === target) { stretch.value = target; return }
		const started = Date.now()
		// 接住压扁的把手时行程更长，按静止把手相同的拉伸速度接回按压态。
		const referenceStretch = STANDARD_TAP_STRETCH_PX * PRESS_SHARE / 37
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
	function stopFling() {
		flingMotion.cancel()
		flingTarget = null
		collision.value = null
	}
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
	const pending = ref(false)
	const busy = computed(() => pending.value || props.loading === true)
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
	let revision = 0
	let requested: { value: SwitchValue, velocity: number, impulse: number, feedbackOnCommit: boolean } | null = null
	let pressStarted = 0
	let id: number | null = null
	let startX = 0, startY = 0, origin = 0
	let horizontal = false
	let dragProgress = 0
	let dragTravel = 1
	let edgeZone: number | null = null
	let lastFeedbackEdge: number | null = null
	let sampleX = 0, sampleTime = 0, velocity = 0
	let lastTouch = -Infinity

	/** 切换渲染方式只清理画面和手势，正在等待的业务确认继续有效。 */
	function stopMotion() {
		stopPress?.()
		glide.cancel()
		id = null
		guardedPress.value = false
	}
	function resetMotion() {
		stopMotion()
		stopFling()
		thumbStretch.value = 0
		progress.value = endpoint()
	}
	function invalidateRequest() {
		revision++
		requested = null
		pending.value = false
	}
	watch(() => [props.modelValue, props.checkedValue, props.uncheckedValue], (next, prev) => {
		const accepted = requested && next[0] === requested.value && next[1] === prev[1] && next[2] === prev[2] ? requested : null
		invalidateRequest()
		const wasChecked = value.value === (prev[1] ?? true)
		value.value = props.modelValue ?? (wasChecked ? on() : off())
		if (accepted?.feedbackOnCommit) tick()
		slideTo(endpoint(), accepted?.velocity ?? 0, accepted?.impulse ?? 0)
	})
	watch(() => !!(props.disabled || props.readonly), locked => {
		if (locked && (id != null || pending.value)) {
			invalidateRequest()
			resetMotion()
		}
	})
	watch(() => props.loading, loading => { if (loading && id != null) resetMotion() })
	watch(native, resetMotion, { flush: 'sync' })
	onBeforeUnmount(() => { invalidateRequest(); resetMotion(); waitingSpring.cancel() })

	/** 只移动到已确定的目标；外部改值与用户提交共用同一段动画。 */
	function slideTo(target: number, releaseVelocity = 0, tapImpulse = 0) {
		stopMotion()
		if (native()) {
			progress.value = target
			return
		}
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
		glide.play(ms => {
			const t = duration === 0 ? 1 : Math.min(1, ms / duration)
			// 轻点时位移缓起，先让前缘伸出，再由后缘追上；长按松手直接滑出。
			const remaining = (1 - t) ** 2 * (1 + 2 * t * tap)
			progress.value = target + (from - target) * remaining
			thumbStretch.value = shape.sample(ms)
			return ms >= duration && ms >= shape.duration
		})
	}

	function tick() {
		if (native() || props.haptic === false) return false
		haptic('light')
		return true
	}

	// 端点区取行程的 18%，最多 6px。离开时留一点余量，避免手指抖动连震。
	function edgeAt(position: number, previous: number | null) {
		const band = Math.min(0.18, 6 / dragTravel)
		const exit = band + Math.min(0.08, 2 / dragTravel)
		if (position <= (previous === 0 ? exit : band)) return 0
		if (1 - position <= (previous === 1 ? exit : band)) return 1
		return null
	}

	async function requestChange(target: number, releaseVelocity = 0, tapImpulse = 0, feedbackOnCommit = false) {
		id = null
		guardedPress.value = false
		if (target === endpoint()) {
			slideTo(target, releaseVelocity)
			return
		}
		const next = target === 1 ? on() : off()
		const turn = ++revision
		if (props.beforeChange) {
			let allowed = false
			try {
				const result = props.beforeChange(next, value.value)
				if (typeof result === 'boolean') {
					allowed = result
					if (allowed && !native()) {
						// 同步放行时，滑行动画从手指松开时看到的宽度接手。
						stopPress?.()
						waitingSpring.cancel()
						thumbStretch.value = Math.max(thumbStretch.value, waitingStretch.value)
						waitingStretch.value = 0
					}
				} else {
					pending.value = true
					releaseVelocity = 0
					tapImpulse = 0
					allowed = await result
				}
			} catch { allowed = false }
			if (turn !== revision) return
			pending.value = false
			if (allowed !== true) {
				if (native()) progress.value = endpoint()
				return
			}
		}
		if (props.modelValue === undefined) {
			value.value = next
			if (feedbackOnCommit) tick()
			slideTo(target, releaseVelocity, tapImpulse)
			emitValue(next)
			return
		}
		// 父级可接受、忽略或改写请求。接受时由上面的 watcher 驱动一次动画。
		requested = { value: next, velocity: releaseVelocity, impulse: tapImpulse, feedbackOnCommit }
		emitValue(next)
		await nextTick()
		if (turn === revision) {
			requested = null
			slideTo(endpoint())
		}
	}

	/** 在当前位置开始跟踪，拖动阈值以内保留轻点语义。 */
	function start(key: number, x: number, y: number) {
		if (id != null || props.disabled || props.readonly || busy.value) return
		if (!props.beforeChange) {
			stopMotion()
			takeOverFling()
		}
		measure()
		id = key
		startX = x
		sampleX = x
		pressStarted = Date.now()
		sampleTime = pressStarted
		velocity = 0
		startY = y
		origin = props.beforeChange ? endpoint() : progress.value
		dragProgress = origin
		lastFeedbackEdge = null
		horizontal = false
		if (props.beforeChange) guardedPress.value = true
		else pressThumb(thumbStretch)
	}
	/** 判定横纵方向后按实际行程换算位置。 */
	function move(x: number, y: number) {
		const dx = x - startX
		const dy = y - startY
		const now = Date.now()
		if (x !== sampleX && now > sampleTime) {
			const dt = now - sampleTime
			const speed = (x - sampleX) / dt
			velocity = dt >= 80 || speed * velocity <= 0 ? speed : smoothDragVelocity(velocity, speed, dt)
			sampleX = x
			sampleTime = now
		}
		if (!horizontal) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) <= 5) return
			if (Math.abs(dy) >= Math.abs(dx)) { resetMotion(); return }
			horizontal = true
			dragTravel = Math.max(1, travel())
			edgeZone = edgeAt(origin, null)
		}
		dragProgress = Math.min(1, Math.max(0, origin + dx / dragTravel))
		if (!props.beforeChange) {
			if (dragProgress !== progress.value) {
				if (collision.value != null) {
					const before = progress.value
					takeOverFling()
					origin += progress.value - before
					dragProgress = Math.min(1, Math.max(0, origin + dx / dragTravel))
					pressThumb(thumbStretch)
				}
				progress.value = dragProgress
				const edge = edgeAt(dragProgress, edgeZone)
				if (edge != null && edge !== edgeZone && tick()) lastFeedbackEdge = edge
				edgeZone = edge
				const towardWall = dragProgress === 1 ? velocity : -velocity
				if ((dragProgress === 0 || dragProgress === 1) && towardWall > FLING_SPEED) flingTo(dragProgress, towardWall)
			}
		}
	}
	/** 按松手位置提交一次，取消时吸附回已确认端。 */
	function end(cancel: boolean) {
		stopPress?.()
		const speed = horizontal && Date.now() - sampleTime < 80 ? velocity : 0
		let target = 1 - endpoint()
		if (horizontal) {
			const fling = dragProgress > 0 && dragProgress < 1 && Math.abs(speed) > FLING_SPEED
			target = fling ? Number(speed > 0) : Number(dragProgress >= 0.5)
		}
		if (cancel) slideTo(endpoint())
		else {
			// 90ms 以内的轻点完整呈现拉伸，按住至 180ms 则只收回已有形变。
			const heldMs = Date.now() - pressStarted
			const impulse = horizontal ? 0 : Math.max(0, Math.min(1, (180 - heldMs) / 90))
			requestChange(target, speed, impulse, lastFeedbackEdge !== target)
		}
	}
	function touchStart(e: UniTouchEvent) {
		lastTouch = Date.now()
		const p = e.changedTouches[0]
		if (p) start(p.identifier, p.clientX, p.clientY)
	}
	function touchMove(e: UniTouchEvent) {
		if (id == null) return
		const p = findTouch(e.changedTouches, id)
		if (p) {
			move(p.clientX, p.clientY)
			if (id != null && horizontal) e.preventDefault()
		}
	}
	function touchEnd(e: UniTouchEvent, cancel: boolean) {
		lastTouch = Date.now()
		if (id == null || !touchHasEnded(e, id)) return
		const p = findTouch(e.changedTouches, id)
		if (p && !cancel) move(p.clientX, p.clientY)
		if (id != null) end(cancel)
	}
	// Web 鼠标拖出轨道后继续接收移动和松手。
	function mouseDown(e: MouseEvent) {
		// #ifdef WEB
		if (Date.now() - lastTouch < 700 || e.button !== 0) return
		start(0, e.clientX, e.clientY)
		if (id == null) return
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', mouseCancel)
		// #endif
	}
	// #ifdef WEB
	function mouseMove(e: MouseEvent) { if (id != null) move(e.clientX, e.clientY) }
	function mouseUp(e: MouseEvent) {
		mouseMove(e)
		if (id != null) end(false)
		removeMouse()
	}
	function mouseCancel() {
		if (id != null) end(true)
		removeMouse()
	}
	function removeMouse() {
		window.removeEventListener('mousemove', mouseMove)
		window.removeEventListener('mouseup', mouseUp)
		window.removeEventListener('blur', mouseCancel)
	}
	onBeforeUnmount(removeMouse)
	// #endif
	/** UIKit 已完成手势判定，只传递最终选中的端点。 */
	function nativeSelect(checked: boolean) {
		if (!native() || props.disabled || props.readonly || busy.value || Number(checked) === endpoint()) return
		// UIKit 已切换，确认期间保留系统选择；业务拒绝时再同步回已提交的值。
		progress.value = Number(checked)
		requestChange(Number(checked))
	}
	return { progress, thumbStretch: visibleStretch, collision, nativeSelect, busy, touchStart, touchMove, touchEnd, mouseDown }
}
