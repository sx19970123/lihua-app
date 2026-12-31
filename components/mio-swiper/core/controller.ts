import { computed, onBeforeUnmount, provide, ref, shallowRef, watch, type Ref } from 'vue'
import { useRenderTick } from '@/utils/mio/components/render-tick'
import type { Motion } from '@/shared/mio/motion/types'
import { createAxisInput, type AxisSample } from '@/shared/mio/motion/gesture/axis-input'
import type { AxisContact } from '@/shared/mio/motion/gesture/axis-follow'
// #ifdef APP
import { listenAxisTouches } from '@/shared/mio/motion/gesture/axis-input'
// #endif
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import { haptic } from '@/utils/mio/haptic'
import { useSwiperConfig, useProgressListener } from './config'
import { geometry, type PageSize } from './effects'
import { SWIPER_SCRUB } from './indicator-input'
import { SWIPER_STAGE, useStage } from './stage'
import { approach, bounded, neighbor, pageIndex, pageProgress, pageRange, pageWindow, snapStep } from './window'
import type { MioSwiperDragEnd, MioSwiperProps } from '../types'

interface Callbacks {
	request(index: number): void
	dragStart(index: number): void
	dragEnd(event: MioSwiperDragEnd): void
	progress(value: number): void
	settled(index: number): void
}

/** 首指按住时暂停播放，锁定方向后才记录起始页。指示器额外提供中断回调。 */
interface Press {
	index?: number
	offset: number
	cancelScrub?: () => void
}

/** 同一次翻页贯穿请求、父级确认和吸附，只有等待确认时才保留目标页。 */
type Turn = { requested?: number }

/** 逻辑选中页与当前绘制窗口分别维护。松手先提交意图，只有父级确认的目标才能落稳。 */
export function useSwiper(props: MioSwiperProps, fx: Motion, track: Readonly<Ref<UniElement | null>>, hidden: Readonly<Ref<boolean>>,
	size: Readonly<Ref<PageSize>>, events: Callbacks) {
	const { effect, frameRate, essential, milliseconds, bounce, indicatorDraggable, haptic: feedback } = useSwiperConfig(props)
	const nextTick = useRenderTick()
	const { listening, progress: emitProgress } = useProgressListener(events.progress)
	const range = computed(() => pageRange(props))
	const selected = ref(bounded(range.value, props.modelValue ?? range.value.min))
	const frame = shallowRef(pageWindow(selected.value, range.value))
	const twoWay = computed(() => range.value.circular && range.value.count === 2)
	const box = computed(() => geometry(size.value, !!props.vertical, effect.value, essential.value,
		props.pageGap, bounce.value && !range.value.circular))
	const press = shallowRef<Press | null>(null)
	const active = shallowRef<Turn | null>(null)
	// 自动播放只关心是否按住或正在翻页，连续改选期间保持暂停。
	const pressed = computed(() => press.value != null)
	const busy = computed(() => active.value != null)
	const preview = ref<number | null>(null)
	const displayed = computed(() => preview.value ?? selected.value)
	// 需要固定前后层级的转场只替换居中内容，已有邻页交换位置避免重复。
	const slides = computed(() => {
		const { pages, current } = frame.value
		const index = preview.value
		if (index == null || pages[current] === index) return pages
		const at = pages.indexOf(index)
		const items = pages.slice()
		if (at >= 0) items[at] = pages[current]
		items[current] = index
		return items
	})
	const enabled = computed(() => props.swipeable !== false && range.value.count > 1 && !hidden.value)
	const stage = useStage(fx, { track, enabled, pressed, contact, frame, box, twoWay, frameRate, listening, report,
		pager: computed(() => props.pager), range, preview, hidden })
	provide(SWIPER_STAGE, stage.registry)
	const { ready, value } = stage
	let lastProgress: number | undefined
	let disposed = false

	/** 只在翻页期间分发连续位置。窗口换位时不向 Tabs 回放原点。 */
	function report(offset: number) {
		if (preview.value != null || !listening.value || !busy.value || disposed) return
		const progress = pageProgress(frame.value, range.value, offset)
		if (progress === lastProgress) return
		lastProgress = progress
		emitProgress(progress)
	}

	/** 先让旧回调失效，再停到 Motion 当前呈现的位置。 */
	function begin() {
		const turn: Turn = {}
		active.value = turn
		preview.value = null
		value.stop()
		return turn
	}

	/** 旧布局、动画和父级确认都不能再提交已被接管的翻页。 */
	function isCurrent(turn: Turn | null) {
		return !disposed && active.value === turn
	}

	/** 更新逻辑原点时保留仍然可见的两页及其物理位置。 */
	function center(index: number, offset = 0) {
		frame.value = pageWindow(index, range.value, frame.value)
		stage.shift(frame.value, offset)
	}

	/** 即时定位、受控回位和动画结束走同一次落稳通知。 */
	function finish(turn = active.value) {
		if (!isCurrent(turn)) return
		const index = selected.value
		if (index !== frame.value.index || frame.value.redirected) center(index)
		else value.set(0)
		if (range.value.count && listening.value && lastProgress !== index - range.value.min) {
			emitProgress(index - range.value.min)
		}
		if (!isCurrent(turn) || selected.value !== index) return
		lastProgress = undefined
		active.value = null
		stage.pager.settle()
		if (range.value.count) events.settled(index)
	}

	/** 收起或更换数据时只保留合法的目标，不让旧窗口再访问被移除的内容。 */
	function reset(index: number) {
		const notify = busy.value || index !== selected.value
		if (!release('takeover')) return
		if (busy.value) begin()
		selected.value = index
		center(index)
		if (notify) finish()
	}

	/** 外部跳转只替换来向的邻页。连续反向定位可以直接从在途位置返回。 */
	function locate(turn: Turn, index: number, animated = true, direction = 0, velocity?: number) {
		if (!isCurrent(turn)) return
		turn.requested = undefined
		preview.value = null
		if (velocity == null) stage.pager.begin(index)
		selected.value = index
		if (!ready.value || hidden.value || !animated || !milliseconds.value) return finish(turn)

		const old = frame.value
		let step = 0
		if (index !== old.index) {
			// 程序翻页在首帧前交出当前位置，联动的 Tabs 无需先独立移向目标。
			if (listening.value && lastProgress === undefined) {
				report(value.value)
				if (!isCurrent(turn)) return
			}
			const known = old.offsets[old.pages.indexOf(index)]
			step = direction || (Math.abs(known) === 1 ? known : Math.sign(index - old.index))
			if (!twoWay.value) {
				frame.value = approach(old, index, step, range.value, value.value)
				if (frame.value !== old) stage.shift(frame.value)
			}
		}
		/** 给新进场页一次提交布局的机会，已预载的邻页立即启动。 */
		function play() {
			if (!isCurrent(turn)) return
			const delta = step - value.value
			if (!ready.value || Math.abs(delta) < .0001) return finish(turn)
			// 正常结束和驱动失效都交回当前翻页。
			const complete = () => finish(turn)
			const speed = (velocity ?? 0) / delta
			if (step === 0 && box.value.limit && neighbor(range.value, old.index, -Math.sign(delta)) === old.index) {
				// 临界阻尼使画面停在边界，避免穿过原点后邻页闪入。
				value.spring(0, { stiffness: 676, damping: 52, velocity: Math.max(-6, Math.min(20, speed * 1000)),
					duration: milliseconds.value, onComplete: complete, onError: complete })
				return
			}
			const duration = milliseconds.value * Math.min(1, Math.sqrt(Math.abs(delta)))
			// 起始斜率匹配松手时的同向速度。停住后松手从静止起步，反向释放先卸力。
			const slope = Math.max(0, Math.min(4, speed * duration))
			value.to(step, { duration, ease: velocity == null ? 'outCubic' : [.24, .24 * slope, .38, 1],
				onComplete: complete, onError: complete })
		}
		if (frame.value !== old) nextTick(play)
		else play()
	}

	/** 手势和方法共用一次提交。受控时等父级确认，拒绝或改选都按新值定位。 */
	function request(turn: Turn, index: number, animated: boolean, direction = 0, velocity?: number) {
		turn.requested = index
		// 预览已落到目标页时，等待父级确认期间仍显示这一页，避免读数先倒退再滚回来。
		if (!animated && frame.value.index === index) preview.value = index
		events.request(index)
		if (props.modelValue == null) return locate(turn, index, animated, direction, velocity)
		nextTick(() => {
			const accepted = bounded(range.value, props.modelValue ?? index)
			locate(turn, accepted, animated, accepted === index ? direction : 0, velocity)
		})
	}

	/** 连续命令从最新意图起算。两页循环时目标相同，仍须保留翻页方向。 */
	function navigate(to: number | 'prev' | 'next', animated = true) {
		if (disposed || !range.value.count) return
		const from = active.value?.requested ?? selected.value
		const step = to === 'prev' ? -1 : to === 'next' ? 1 : 0
		const target = typeof to === 'number' ? bounded(range.value, to) : neighbor(range.value, from, step)
		if (target === from || !release('takeover')) return
		request(begin(), target, animated, frame.value.index === from ? step : 0)
	}

	/** 按住暂停期间关闭播放，仍要接收这根手指的松开或取消。 */
	function needsInput() {
		return ready.value && !hidden.value && (enabled.value || props.autoplay || pressed.value)
	}

	/** 画面与指示器只允许一个触点接管。 */
	function hold(cancelScrub?: () => void) {
		if (disposed || pressed.value || !needsInput()) return false
		press.value = { offset: 0, cancelScrub }
		return true
	}

	/** 主轴锁定后才打断吸附。画面从在途位置接手，指示器从选中页开始预览。 */
	function grab() {
		const held = press.value
		if (!held || held.index != null) return null
		begin()
		stage.pager.begin()
		const current = selected.value
		const p = value.value
		if (held.cancelScrub) {
			preview.value = current
			if (frame.value.index !== current || p !== 0 || frame.value.redirected) center(current)
			stage.holdMarks(frame.value)
		} else if (effect.value === 'slide' && !frame.value.pivot && current !== frame.value.index && p !== 0 &&
			neighbor(range.value, frame.value.index, Math.sign(p)) === current) {
			center(current, p - Math.sign(p))
		}
		held.offset = value.value
		held.index = current
		events.dragStart(current)
		return press.value === held ? current - range.value.min : null
	}

	/** 先交还触点，再发一次结束事件。回调发起新跳转时，旧操作就此结束。 */
	function release(reason: 'end' | 'cancel' | 'takeover') {
		const held = press.value
		if (!held) return true
		const turn = active.value
		if (held.cancelScrub) {
			if (preview.value != null) stage.holdMarks(null)
			preview.value = null
			if (effect.value !== 'slide') stage.pager.sync(frame.value)
			if (reason === 'takeover') held.cancelScrub()
		} else if (reason === 'takeover' && stage.native.value) {
			const delta = stage.abortAxis()
			if (delta != null && held.index != null) value.set(offsetAt(held, delta))
		}
		input.reset()
		press.value = null
		if (held.index != null) events.dragEnd({ index: held.index, cancelled: reason !== 'end' })
		return isCurrent(turn)
	}

	/** 与原生表达式使用同一套边界，松手与外部接管只需要最后一次的手指坐标。 */
	function offsetAt(held: Press, delta: number) {
		const raw = held.offset - delta / box.value.stride
		const origin = frame.value.index
		if (neighbor(range.value, origin, Math.sign(raw)) === origin) return box.value.limit ? raw : 0
		return Math.max(-1, Math.min(1, raw))
	}

	/** 两种输入只在正常松手时使用末次采样，取消一律从静止回位。 */
	function drop(offset = 0, sample?: Pick<AxisSample, 'speed' | 'age' | 'delta'>) {
		const turn = press.value?.index != null ? active.value : null
		if (!release(sample ? 'end' : 'cancel') || !turn) return
		if (!sample) return locate(turn, selected.value, true, 0, 0)
		const { speed, age, delta } = sample
		const velocity = age > 90 ? 0 : -speed / box.value.stride
		const { index: origin, offsets, pages } = frame.value
		const edge = neighbor(range.value, origin, Math.sign(offset)) === origin
		const snap = edge ? 0 : snapStep(offset, -speed, age, delta)
		const index = snap && !twoWay.value ? pages[offsets.indexOf(snap)] ?? origin : neighbor(range.value, origin, snap)
		if (index === selected.value) locate(turn, index, true, snap, velocity)
		else request(turn, index, true, snap, velocity)
	}

	/** 原生移动期间无需回到脚本。只在按下、锁定、让位和结束时交接。 */
	function contact(event: AxisContact) {
		if (disposed) return
		const held = press.value
		if (held?.cancelScrub) {
			if (event.phase === 'hold') stage.abortAxis()
			return
		}
		if (event.phase === 'unavailable') {
			if (held) reset(selected.value)
			return
		}
		if (!enabled.value || !ready.value) return
		if (event.phase === 'hold') hold()
		else if (event.phase === 'start') grab()
		else if (held?.index != null) {
			const offset = offsetAt(held, event.delta)
			stage.handoff(event.position, offset)
			drop(offset, event.phase === 'release' ? event : undefined)
		} else release('cancel')
	}

	/** 兼容路径在主轴锁定后只更新一个 Motion 值。 */
	function sample(point: AxisSample) {
		const held = press.value
		if (!held || held.cancelScrub) return false
		if (!point.along || !enabled.value || !ready.value) {
			if (point.released) release('cancel')
			return false
		}
		if (held.index == null && grab() == null) return false
		const offset = offsetAt(held, point.delta)
		value.set(offset)
		if (point.released) drop(offset, point)
		return true
	}

	const input = createAxisInput({
		vertical: () => !!props.vertical, slop: DRAG_SLOP, windowMs: 90, filterRelease: true, minInterval: 4,
		start: () => hold(), sample, cancel: () => drop()
	})

	/** 短按只暂停播放，确认沿指示器拖动后才打断翻页。整次预览只提交最后的页号。 */
	provide(SWIPER_SCRUB, {
		fx, range, selected, essential, bounce, frameRate, hidden,
		enabled: computed(() => enabled.value && ready.value && indicatorDraggable.value),
		hold, start: grab,
		select(ordinal) {
			if (disposed || !press.value?.cancelScrub || preview.value == null) return
			const index = bounded(range.value, ordinal + range.value.min)
			if (index === preview.value) return
			preview.value = index
			// 平移和视差直接移入已预载的邻页，只换掉屏幕外的一页，避免可见海报重复加载。
			if (effect.value === 'slide') center(index)
			else stage.pager.sync(frame.value)
			if (listening.value) {
				lastProgress = index - range.value.min
				emitProgress(lastProgress)
			}
			if (feedback.value) haptic('light')
		},
		end(cancelled) {
			if (disposed || !press.value?.cancelScrub) return
			const turn = active.value
			const target = press.value.index == null ? null : preview.value
			if (target != null && !cancelled && target !== frame.value.index) {
				frame.value = pageWindow(target, range.value, { ...frame.value, pages: slides.value })
				stage.shift(frame.value, 0)
			}
			if (!release(cancelled ? 'cancel' : 'end') || !turn || target == null) return
			if (cancelled || target === selected.value) finish(turn)
			else request(turn, target, false)
		}
	})

	// #ifdef APP
	// 在原生路径可用时不注册脚本触摸回调，避免空处理器仍逐样本跨桥。
	watch(() => !stage.native.value && needsInput() ? track.value : null, (area, _, cleanup) => {
		if (area) cleanup(listenAxisTouches(area, input))
	}, { flush: 'post' })
	// #endif

	watch([range, () => props.modelValue, () => props.resetKey], ([limits, model, key], [previous, , oldKey]) => {
		const index = bounded(limits, model ?? selected.value)
		if (limits !== previous || key !== oldKey) return reset(index)
		if (active.value?.requested != null || index === selected.value) return
		if (release('takeover')) locate(begin(), index)
	})
	watch([hidden, enabled, () => props.vertical, size, ready, () => box.value.stride], ([parked, canDrag, vertical, viewport, mounted, stride], old) => {
		if (!busy.value && !pressed.value) return
		if (parked || !mounted || (!canDrag && pressed.value) || vertical !== old[2] || viewport !== old[3] || stride !== old[5]) {
			reset(selected.value)
		}
	})
	onBeforeUnmount(() => {
		disposed = true
		input.reset()
	})

	return { frame, slides, displayed, range, selected, pressed, busy, enabled, ready, box, input,
		goTo: (index: number, animated = true) => navigate(pageIndex(index, selected.value), animated),
		prev: () => navigate('prev'), next: () => navigate('next') }
}
