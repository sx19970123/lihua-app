import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import { damp, rubberSlope } from '@/utils/mio/damping'
import { createEdgeRelease, createSliderPlayback } from '@/utils/mio/slider-motion'
import type { valueSpace, ValueSide } from './layout'
import type { createScale } from './scale'
import type { SliderProps } from '../types'

// 位移和速度分别使用 px、px/ms，只有公共弹簧使用 px/s。
const RESISTANCE = 0.4
const DECELERATION = 0.007
const MIN_SPEED = 0.14
const PRESS_MS = 150
const RESTORE_MS = 185
const VALUE_OUT_MS = 60
const VALUE_IN_MS = 100
const VALUE_SNAP_MS = 80

/** 按压和文字渐变都从当前进度继续，半途反向时按剩余距离缩短时长。 */
function animateProgress(player: ReturnType<typeof createSliderPlayback>, progress: Ref<number>,
	target: number, duration: number, done?: () => void) {
	const from = progress.value
	const time = Math.abs(target - from) * duration
	player.play(ms => {
		const t = time > 0 ? Math.min(1, ms / time) : 1
		progress.value = from + (target - from) * t * t * (3 - 2 * t)
		return t === 1
	}, done)
}

/** 数字达到吸附阈值后，最后一小段自行滑完。再次推向另一端或让位给中间时，立即交还控制。 */
export function useValueTransfer(placement: ComputedRef<ReturnType<typeof valueSpace>>) {
	const player = createSliderPlayback()
	const remaining = ref(0)
	watch(() => {
		const space = placement.value
		return space?.progress != null ? 'pushing' : space?.side ?? null
	}, () => {
		const from = placement.value?.remaining ?? 0
		if (from <= 0) {
			player.cancel()
			remaining.value = 0
			return
		}
		player.play(ms => {
			const t = Math.min(1, ms / VALUE_SNAP_MS)
			remaining.value = from * (1 - t) ** 2
			return t === 1
		})
	}, { flush: 'sync' })
	onBeforeUnmount(player.cancel)
	return computed(() => {
		const space = placement.value
		if (!space || !remaining.value) return space?.progress ?? null
		return space.side === 'start' ? remaining.value : 1 - remaining.value
	})
}

/** 两端之间由把手直接推送。只有双把手进出区间中部时才需要淡出换位。 */
export function useValueFade(side: () => ValueSide | null) {
	const player = createSliderPlayback()
	const outgoing = ref<ValueSide | null>(null)
	const opacity = ref(1)
	function enter() {
		outgoing.value = null
		animateProgress(player, opacity, 1, VALUE_IN_MS)
	}
	watch(side, (next, previous) => {
		if (!next || !previous || (next !== 'middle' && previous !== 'middle')) {
			player.cancel()
			outgoing.value = null
			opacity.value = 1
		} else if (outgoing.value === next) {
			enter()
		} else if (!outgoing.value) {
			outgoing.value = previous
			animateProgress(player, opacity, 0, VALUE_OUT_MS, enter)
		}
	})
	onBeforeUnmount(player.cancel)
	return { outgoing, opacity }
}

/** 点选只移动外观。每颗把手保留自己的起点，快速连点可从当前帧改向。 */
export function createTapMotion() {
	const player = createSliderPlayback()
	const position = ref<number | null>(null)
	function clear() {
		player.cancel()
		position.value = null
	}
	function play(from: number, to: number) {
		const distance = Math.abs(to - from)
		if (!distance) { clear(); return }
		// 短距离快速对齐，跨越整条轨道最多 220ms。到点平滑停下，不触发端点拉伸。
		const duration = 100 + 120 * Math.sqrt(distance)
		player.play(ms => {
			const t = Math.min(1, ms / duration)
			position.value = from + (to - from) * (1 - (1 - t) ** 3)
			return t === 1
		}, () => { position.value = null })
	}
	return { position, play, pause: player.cancel, clear }
}

/** 真实行程只决定取值，轨道的额外伸长量只参与绘制。 */
export function useSliderMotion(props: SliderProps, length: Ref<number>, scale: ComputedRef<ReturnType<typeof createScale>>) {
	const press = ref(0)
	const stretch = ref(0)
	const focus = ref<number | null>(null)
	const position = ref<number | null>(null)
	let heldStretch = 0
	const shape = createSliderPlayback()
	const travel = createSliderPlayback()
	const spacing = computed(() => {
		const { min, max, step } = scale.value
		return max > min ? length.value * Math.min(1, step / (max - min)) : 0
	})
	// 常规百分比仍然可以快甩。相邻档位较远时，降低惯性和端点的形变幅度。
	const stepped = computed(() => spacing.value >= 12)
	const limit = computed(() => props.elastic === false ? 0 : Math.min(24, length.value * 0.08) * (stepped.value ? 0.65 : 1))

	/** 松手时保留当前形状，等滑行和边缘卸力完成再收起。 */
	function morph(target: number) {
		animateProgress(shape, press, target, target ? PRESS_MS : RESTORE_MS, () => {
			if (!target) focus.value = null
		})
	}

	// 关闭弹性时清掉手指接管的伸长量。只有松手后的端点卸力需要中断，轨内滑行继续。
	watch(limit, value => {
		if (value > 0) return
		heldStretch = stretch.value = 0
		if (focus.value != null && position.value == null) {
			travel.cancel()
			morph(0)
		}
	})

	/** 在重新量测期间冻结可见帧，避免触点追赶仍在滑动的把手。 */
	function pause() {
		shape.cancel()
		travel.cancel()
	}

	/** 外部接管或取消时，丢弃在途位置和所有形变。 */
	function reset() {
		pause()
		position.value = focus.value = null
		press.value = stretch.value = 0
	}

	/** 重新抓住受力端时，以可见形变接管，避免接近拉伸上限时反解出过大的行程。 */
	function begin(index: number, ratio: number) {
		if (focus.value !== index) stretch.value = 0
		focus.value = index
		position.value = ratio
		morph(1)
		heldStretch = stretch.value
		return ratio * length.value + heldStretch
	}

	/** 拖动时先保留超出部分，保证反向和竖向使用相同的阻力曲线。 */
	function drag(raw: number, size: number) {
		const px = Math.min(size, Math.max(0, raw))
		const over = raw - px
		// 向内拖动直接消掉可见伸长，继续向外拉时仅对新增位移施加阻力。
		if (over * heldStretch <= 0) heldStretch = 0
		else if (Math.abs(over) < Math.abs(heldStretch)) heldStretch = over
		stretch.value = heldStretch + damp(over - heldStretch, RESISTANCE, limit.value - Math.abs(heldStretch))
		position.value = px / size
		return position.value
	}

	/** 松手和让出滚动共用收起动画。若端点仍被拉伸，先在原侧卸力。 */
	function restore(edge = Math.sign(stretch.value), speed = 0) {
		position.value = null
		const offset = Math.abs(stretch.value)
		if (!limit.value || (!offset && !speed)) {
			stretch.value = 0
			morph(0)
			return
		}
		const slope = rubberSlope(offset, limit.value, RESISTANCE)
		const sample = createEdgeRelease(offset, speed * slope * 1000, limit.value)
		travel.play(ms => {
			const amount = sample(ms)
			stretch.value = amount ? edge * amount : 0
			return ms > 0 && amount === 0
		}, () => morph(0))
	}

	/** 先按减速距离预估落点，再将落点吸附到刻度。粗分档最多预看不足半档。 */
	function release(velocity: number, update: (ratio: number) => void, done: () => void) {
		const from = position.value
		const size = length.value
		if (from == null || size <= 0) { reset(); done(); return }
		// 已经拉到轨道外时，从手指留下的形变量平滑释放，不再次撞击。
		if (stretch.value !== 0) {
			restore()
			done()
			return
		}
		// 关闭弹性后，手指在端点之外折返并松开，不能把这一段折返算作向内的甩动。
		if ((from === 0 && velocity > 0) || (from === 1 && velocity < 0)) velocity = 0
		const direction = Math.sign(velocity)
		const speed = props.inertia === false || Math.abs(velocity) < MIN_SPEED ? 0 : Math.min(3.5, Math.abs(velocity))
		const coast = speed * speed / (2 * DECELERATION)
		const lead = stepped.value ? Math.min(coast * 0.3, spacing.value * 0.4) : coast
		const target = scale.value.ratio(scale.value.at(from + direction * lead / size))
		const distance = Math.abs(target - from) * size
		const reachesEdge = direction > 0 ? target === 1 : target === 0
		const impact = reachesEdge && lead > distance ? speed * Math.sqrt(1 - distance / lead) : 0
		const moving = speed > 0 && (target - from) * direction > 0
		// 临近端点快甩时允许一帧内撞到边界；慢速对齐则留出可见的收尾时间。
		const duration = moving ? Math.min(300, Math.max(impact > 0 ? 0 : 60, 2 * distance / (speed + impact))) : 100
		/** 先结束取值再收起轨道，让形变恢复期间的再次按压可以直接接管。 */
		function arrive() {
			restore(direction, stepped.value ? impact * 0.5 : impact)
			done()
		}
		if (distance < 0.5 || (!moving && press.value === 0)) {
			update(target)
			arrive()
			return
		}
		travel.play(ms => {
			const t = Math.min(1, ms / duration)
			// 碰到边界时保留剩余速度。普通对齐刻度则自然减速至零。
			const progress = moving ? t * (2 * speed - (speed - impact) * t) / (speed + impact) : t * (2 - t)
			const ratio = t === 1 ? target : from + (target - from) * progress
			position.value = ratio
			update(ratio)
			return t === 1
		}, arrive)
	}

	return { press, stretch, focus, position, limit, stepped, pause, reset, begin, drag, release, restore }
}
