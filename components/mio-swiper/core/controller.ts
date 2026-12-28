import { computed, onBeforeUnmount, provide, ref, shallowRef, watch, type Ref } from 'vue'
import { useRenderTick } from '@/utils/mio/components/render-tick'
import type { Motion } from '@/shared/mio/motion/types'
import { createAxisInput, type AxisSample } from '@/shared/mio/motion/gesture/axis-input'
import type { AxisContact } from '@/shared/mio/motion/gesture/axis-follow'
// #ifdef APP
import { listenAxisTouches } from '@/shared/mio/motion/gesture/axis-input'
// #endif
import { DRAG_SLOP } from '@/utils/mio/components/touch'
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

/** 逻辑选中页与当前绘制窗口分别维护。松手先提交意图，只有父级确认的目标才能落稳。 */
export function useSwiper(props: MioSwiperProps, fx: Motion, track: Readonly<Ref<UniElement | null>>, hidden: Readonly<Ref<boolean>>,
	size: Readonly<Ref<PageSize>>, events: Callbacks) {
	const { effect, frameRate, essential, milliseconds, bounce, indicatorDraggable } = useSwiperConfig(props)
	const nextTick = useRenderTick()
	const { listening, progress: emitProgress } = useProgressListener(events.progress)
	const range = computed(() => pageRange(props))
	const selected = ref(bounded(range.value, props.modelValue ?? range.value.min))
	const frame = shallowRef(pageWindow(selected.value, range.value))
	const twoWay = computed(() => range.value.circular && range.value.count === 2)
	const box = computed(() => geometry(size.value, !!props.vertical, effect.value, essential.value,
		props.pageGap, bounce.value && !range.value.circular))
	const pressed = ref(false), busy = ref(false)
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
	let cancelScrub: (() => void) | undefined
	const enabled = computed(() => props.swipeable !== false && range.value.count > 1 && !hidden.value)
	const stage = useStage(fx, { track, enabled, pressed, contact, frame, box, twoWay, frameRate, listening, report,
		pager: computed(() => props.pager), range, preview, hidden })
	provide(SWIPER_STAGE, stage.registry)
	const { ready, value } = stage
	let serial = 0, startOffset = 0
	let dragging: number | null = null
	let requested: number | null = null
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

	/** 旧的动画和等待父页确认的微任务一起失效。stop 会按 Motion 当前呈现位置停下。 */
	function interrupt() {
		serial++
		requested = null
		preview.value = null
		value.stop()
	}

	/** 更新逻辑原点时保留仍然可见的两页及其物理位置。 */
	function center(index: number, offset = 0) {
		frame.value = pageWindow(index, range.value, frame.value)
		stage.shift(frame.value, offset)
	}

	/** 即时定位、受控回位和动画结束走同一次落稳通知。 */
	function finish(id: number) {
		if (id !== serial || disposed) return
		const index = selected.value
		if (index !== frame.value.index || frame.value.redirected) center(index)
		else value.set(0)
		if (range.value.count && listening.value && lastProgress !== index - range.value.min) {
			emitProgress(index - range.value.min)
		}
		if (id !== serial) return
		lastProgress = undefined
		busy.value = false
		stage.pager.settle()
		if (range.value.count) events.settled(index)
	}

	/** 收起或更换数据时只保留合法的目标，不让旧窗口再访问被移除的内容。 */
	function reset(index: number) {
		const notify = busy.value || index !== selected.value
		release(true)
		interrupt()
		selected.value = index
		center(index)
		if (notify) finish(serial)
	}

	/** 外部跳转只替换来向的邻页。连续反向定位可以直接从在途位置返回。 */
	function locate(index: number, animated = true, direction = 0, velocity?: number) {
		if (disposed || !range.value.count) return
		interrupt()
		if (velocity == null) stage.pager.begin(index)
		const id = serial
		busy.value = true
		selected.value = index
		if (!ready.value || hidden.value || !animated || !milliseconds.value) return finish(id)

		const old = frame.value
		let step = 0
		if (index !== old.index) {
			// 程序翻页在首帧前交出当前位置，联动的 Tabs 无需先独立移向目标。
			if (listening.value && lastProgress === undefined) {
				report(value.value)
				if (disposed || serial !== id) return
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
			if (disposed || serial !== id) return
			const delta = step - value.value
			if (!ready.value || Math.abs(delta) < .0001) return finish(id)
			const complete = () => finish(id)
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

	/** 先通知变更，再按最新的受控值执行。外部定位与拒绝都不反向发出变更。 */
	function request(index: number, animated = true, direction = 0, velocity?: number) {
		if (disposed || !range.value.count) return
		if (index === selected.value && requested === null) {
			if (busy.value && value.target === null) locate(index, animated, direction, velocity)
			return
		}
		interrupt()
		const id = serial
		busy.value = true
		requested = index
		// 预览已落到目标页时，等待父级确认期间仍显示这一页，避免读数先倒退再滚回来。
		if (!animated && frame.value.index === index) preview.value = index
		events.request(index)
		if (id !== serial) return
		if (props.modelValue == null) return locate(index, animated, direction, velocity)
		nextTick(() => {
			if (disposed || id !== serial) return
			const accepted = bounded(range.value, props.modelValue ?? index)
			locate(accepted, animated, accepted === index ? direction : 0, velocity)
		})
	}

	/** 方法可接管手势。连续请求按最后一次意图计算目标。 */
	function goTo(index: number, animated = true) {
		const target = bounded(range.value, pageIndex(index, selected.value))
		if (target === (requested ?? selected.value)) return
		release(true)
		request(target, animated)
	}

	/** 保留方向，特别是只有两页时正反方向的目标相同。 */
	function advance(step: number) {
		const from = requested ?? selected.value
		const index = neighbor(range.value, from, step)
		if (from === index) return
		release(true)
		request(index, true, frame.value.index === from ? step : 0)
	}

	/** 在新手势确认方向之前，原吸附继续播放，避免单纯点按或纵向滚动打断翻页。 */
	function grab() {
		interrupt()
		stage.pager.begin()
		busy.value = true
		const current = selected.value
		const p = value.value
		if (effect.value === 'slide' && !frame.value.pivot && current !== frame.value.index && p !== 0 &&
			neighbor(range.value, frame.value.index, Math.sign(p)) === current) {
			center(current, p - Math.sign(p))
		}
		startOffset = value.value
		dragging = current
		events.dragStart(current)
	}

	/** 释放首指后只通知一次，后续迟到的触摸事件由输入层丢弃。 */
	function release(cancelled: boolean, delivered = false) {
		if (cancelScrub) {
			const cancel = cancelScrub
			cancelScrub = undefined
			if (preview.value != null) stage.holdMarks(null)
			preview.value = null
			if (effect.value !== 'slide') stage.pager.sync(frame.value)
			if (!delivered) cancel()
		} else if (!delivered && pressed.value && stage.native.value) {
			const delta = stage.abortAxis()
			if (delta != null && dragging !== null) value.set(offsetAt(delta))
		}
		input.reset()
		pressed.value = false
		if (dragging === null) return
		const index = dragging
		dragging = null
		events.dragEnd({ index, cancelled })
	}

	/** 与原生表达式使用同一套边界，松手与外部接管只需要最后一次的手指坐标。 */
	function offsetAt(delta: number) {
		const raw = startOffset - delta / box.value.stride
		const origin = frame.value.index
		if (neighbor(range.value, origin, Math.sign(raw)) === origin) return box.value.limit ? raw : 0
		return Math.max(-1, Math.min(1, raw))
	}

	/** 两种输入共用同一个速度判断、受控提交及回位入口。 */
	function drop(offset: number, speed: number, age: number, delta: number, cancelled = false) {
		if (dragging === null) return
		const velocity = age > 90 ? 0 : -speed / box.value.stride
		const edge = neighbor(range.value, frame.value.index, Math.sign(offset)) === frame.value.index
		const snap = edge ? 0 : snapStep(offset, -speed, age, delta)
		const side = frame.value.offsets.indexOf(snap)
		const origin = frame.value.index
		const index = snap && !twoWay.value ? frame.value.pages[side] : neighbor(range.value, origin, snap)
		const id = serial
		release(cancelled, true)
		if (id !== serial) return
		if (cancelled) locate(selected.value, true, 0, 0)
		else request(index ?? origin, true, snap, velocity)
	}

	/** 原生移动期间无需回到脚本。只在按下、锁定、让位和结束时交接。 */
	function contact(event: AxisContact) {
		if (disposed) return
		if (cancelScrub) {
			if (event.phase === 'hold') stage.abortAxis()
			return
		}
		if (event.phase === 'unavailable') {
			if (pressed.value) reset(selected.value)
			return
		}
		if (!enabled.value || !ready.value) return
		if (event.phase === 'hold') {
			pressed.value = true
		} else if (pressed.value && event.phase === 'start') {
			if (dragging === null) grab()
		} else if (pressed.value && dragging !== null) {
			const offset = offsetAt(event.delta)
			stage.handoff(event.position, offset)
			drop(offset, event.speed, event.age, event.delta, event.phase !== 'release')
		} else {
			pressed.value = false
		}
	}

	/** 兼容路径在主轴锁定后只更新一个 Motion 值。 */
	function sample({ along, delta, speed, age, released }: AxisSample) {
		if (!along || !enabled.value || !ready.value) {
			if (released) release(true)
			return false
		}
		if (dragging === null) grab()
		if (dragging === null || disposed) return false
		const offset = offsetAt(delta)
		value.set(offset)
		if (released) drop(offset, speed, age, delta)
		return true
	}

	const input = createAxisInput({
		vertical: () => !!props.vertical, slop: DRAG_SLOP, windowMs: 90, filterRelease: true, minInterval: 4,
		start() {
			// 关闭手势时按住仍应暂停轮播，移动样本由 sample 让给父级。
			if (disposed || cancelScrub || !ready.value || hidden.value || (!enabled.value && !props.autoplay)) return false
			pressed.value = true
			return true
		},
		sample,
		cancel() {
			const held = dragging !== null
			release(true)
			if (held) locate(selected.value, true, 0, 0)
		}
	})

	/** 短按只暂停播放，确认沿指示器拖动后才打断翻页。整次预览只提交最后的页号。 */
	provide(SWIPER_SCRUB, {
		fx, range, selected, essential, frameRate, hidden,
		enabled: computed(() => enabled.value && ready.value && indicatorDraggable.value),
		hold(cancel) {
			if (disposed || pressed.value || !enabled.value || !ready.value) return false
			cancelScrub = cancel
			pressed.value = true
			return true
		},
		start() {
			if (disposed || !cancelScrub) return null
			interrupt()
			stage.pager.begin()
			const index = selected.value
			busy.value = true
			dragging = index
			preview.value = index
			if (frame.value.index !== index || value.value !== 0 || frame.value.redirected) center(index)
			stage.holdMarks(frame.value)
			events.dragStart(index)
			return pressed.value ? index - range.value.min : null
		},
		select(ordinal) {
			if (disposed || !cancelScrub || preview.value == null) return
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
		},
		end(cancelled) {
			if (disposed || !cancelScrub) return
			const target = preview.value
			const id = serial
			if (target != null && !cancelled && target !== frame.value.index) {
				frame.value = pageWindow(target, range.value, { ...frame.value, pages: slides.value })
				stage.shift(frame.value, 0)
			}
			release(cancelled, true)
			if (target == null || serial !== id) return
			if (cancelled || target === selected.value) finish(id)
			else request(target, false)
		}
	})

	// #ifdef APP
	// 在原生路径可用时不注册脚本触摸回调，避免空处理器仍逐样本跨桥。
	watch([track, stage.native, ready, enabled, () => props.autoplay, hidden], ([area, native, mounted, canDrag, autoplay, parked], _, cleanup) => {
		if (area && mounted && !native && (canDrag || autoplay) && !parked) cleanup(listenAxisTouches(area, input))
	}, { flush: 'post' })
	// #endif

	watch([range, () => props.modelValue, () => props.resetKey], ([limits, model, key], [previous, , oldKey]) => {
		const index = bounded(limits, model ?? selected.value)
		if (limits !== previous || key !== oldKey) return reset(index)
		if (requested !== null || index === selected.value) return
		release(true)
		locate(index)
	})
	watch([hidden, enabled, () => props.vertical, size, ready, () => box.value.stride], ([parked, canDrag, vertical, viewport, mounted, stride], old) => {
		if ((!canDrag && pressed.value) || ((busy.value || pressed.value) &&
			(parked || !mounted || vertical !== old[2] || viewport !== old[3] || stride !== old[5]))) {
			reset(selected.value)
		}
	})
	onBeforeUnmount(() => {
		disposed = true
		serial++
		input.reset()
	})

	return { frame, slides, displayed, range, selected, pressed, busy, enabled, ready, box, milliseconds,
		input, goTo, prev: () => advance(-1), next: () => advance(1) }
}
