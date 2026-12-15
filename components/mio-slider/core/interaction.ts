import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { DRAG_SLOP, findTouch, smoothDragVelocity, touchHasEnded } from '@/utils/mio/components/touch'
import { createTapMotion, useSliderMotion } from './motion'
import { haptic } from '@/utils/mio/haptic'
import { createScale, sameValue, sliderValue } from './scale'
import type { SliderEmit, SliderProps } from '../types'

export const HIT_SIZE = 44

type Gesture = {
	id: number
	x: number
	y: number
	initial: number[]
	length: number
	index: number
	offset: number
	origin: number
	delta: number
	alongAxis: boolean
	sample: number
	time: number
	speed: number
	released: boolean
}

/** 一个手势只选择一次把手，按下时重新量取滚动后的轨道位置。 */
export function useSliderInteraction(props: SliderProps, emit: SliderEmit) {
	const rail = ref<UniElement | null>(null)
	const length = ref(0)
	const scale = computed(() => createScale(props))
	const values = ref<number[]>(scale.value.read(props.modelValue))
	const active = ref<number | null>(null)
	const dragging = ref(false)
	const motion = useSliderMotion(props, length, scale)
	const { press, stretch, focus, position, limit } = motion
	const taps = [createTapMotion(), createTapMotion()]
	const moving = computed(() => focus.value != null || taps.some(tap => tap.position.value != null))
	// 触点优先接管当前可见位置。点选的中间帧只驱动把手和进度，不回写模型。
	const ratios = computed(() => values.value.map((value, index) =>
		index === focus.value && position.value != null ? position.value : taps[index].position.value ?? scale.value.ratio(value)))
	const locked = computed(() => !!props.disabled || !!props.readonly || scale.value.max === scale.value.min)
	let current: Gesture | null = null
	let pending: Gesture | null = null
	let lastTouch = -Infinity
	let measurement = 0
	let version = 0

	/** 仅缓存有效的行程长度，触下量测另外返回本次的视口原点。 */
	async function measure() {
		const turn = ++measurement
		const box = await readElementRect(rail.value)
		if (!validBox(box)) return null
		const size = props.vertical ? box.height : box.width
		const axis = props.vertical ? box.top : box.left
		if (turn === measurement) {
			length.value = size
			// 拖动期间父级可能改变轨道宽度或位置。保留抓住把手时的偏移，下一次移动使用新行程。
			if (current?.length) {
				const offset = (props.vertical ? current.y : current.x) - axis
				current.origin += offset - current.offset
				current.offset = offset
				current.length = size
			}
		}
		return { axis, length: size }
	}
	watch(rail, (element, _, cleanup) => {
		if (!element) return
		const stop = observeElementSize(element, measure)
		if (stop) cleanup(stop)
		measure()
	}, { flush: 'post' })
	// 父级回写 v-model 时可能重新创建相同的内联样式，内容不变就不再请求原生布局。
	const rootStyle = computed<ReturnType<typeof normalizeStyleObject>>(previous => {
		const next = normalizeStyleObject(props.rootStyle)
		if (!previous) return next
		const keys = Object.keys(next)
		return keys.length === Object.keys(previous).length && keys.every(key => next[key] === previous[key])
			? previous : next
	})
	watch([rootStyle, () => props.vertical, () => props.rootClass, () => props.trackSize, () => props.size],
		measure, { flush: 'post' })

	/** 回传值若与当前区间相同，保留交叉后的实际顺序。 */
	function syncModel() {
		if (props.modelValue === undefined) return
		const next = scale.value.read(props.modelValue)
		if (sameValue(sliderValue(next), sliderValue(values.value))) return
		values.value = next
		clear()
	}

	/** 每次只更新手指选中的节点。 */
	function update(index: number, value: number) {
		if (values.value[index] === value) return
		values.value[index] = value
		emit('update:modelValue', sliderValue(values.value))
		if (props.haptic && (value === scale.value.min || value === scale.value.max ||
			(dragging.value && motion.stepped.value))) haptic('light')
	}

	/** 松手即结束拖动，惯性阶段不再占用触点。 */
	function detach() {
		current = null
		active.value = null
		// #ifdef WEB
		window.removeEventListener('mousemove', mouseMove)
		window.removeEventListener('mouseup', mouseUp)
		window.removeEventListener('blur', cancel)
		// #endif
		if (dragging.value) {
			dragging.value = false
			emit('drag-end', sliderValue(values.value))
		}
	}

	/** 量测期间冻结点选动画。未被抓住的把手继续前往已选刻度。 */
	function resumeTaps() {
		taps.forEach((tap, index) => {
			if (tap.position.value != null && active.value !== index)
				tap.play(tap.position.value, scale.value.ratio(values.value[index]))
		})
	}

	/** 起拖前让给页面滚动。立即释放触点，只收起按压外观，不补点击或提交。 */
	function yieldToScroll() {
		detach()
		resumeTaps()
		motion.restore()
	}

	/** 外部接管时终止手势和正在滑行的那次提交。 */
	function clear() {
		version++
		pending = null
		taps.forEach(tap => tap.clear())
		motion.reset()
		detach()
	}

	/** 系统取消时将已同步的实时值一同复原。 */
	function cancel() {
		if (!current) {
			clear()
			syncModel()
			return
		}
		const initial = current.initial
		const changed = !sameValue(sliderValue(initial), sliderValue(values.value))
		values.value = initial
		if (changed) emit('update:modelValue', sliderValue(initial))
		clear()
		nextTick(syncModel)
	}

	/** 等受控父级接受最后一次更新后再通知，惯性滑行和拖动只算一次选择。 */
	function commit(g: Gesture) {
		pending = null
		const result = sliderValue(values.value)
		const turn = version
		nextTick(() => {
			if (turn !== version) return
			syncModel()
			if (turn === version && !sameValue(result, sliderValue(g.initial))) emit('change', result)
		})
	}

	/** 松手后停止采样。空轨点击仍然立即选值，按住把手则让末速度决定落点。 */
	function finish(g: Gesture) {
		const held = active.value != null
		const speed = dragging.value ? g.speed * Math.max(0, 1 - (Date.now() - g.time) / 90) ** 2 : 0
		detach()
		if (!held) {
			const target = scale.value.at(g.offset / g.length)
			taps[g.index].play(ratios.value[g.index], scale.value.ratio(target))
			update(g.index, target)
			commit(g)
			return
		}
		// 只碰了一下途中经过的把手，松开后继续原来的点选，不提交中间值。
		if (taps[g.index].position.value != null) {
			resumeTaps()
			motion.restore()
			return
		}
		pending = g
		motion.release(speed, ratio => update(g.index, scale.value.at(ratio)), () => commit(g))
	}

	/** 按起拖位置的增量计算，抓住把手边缘时也不跳到手指中心。 */
	function apply(g: Gesture) {
		if (!g.length) {
			// 快速重抓后已松手，量测若一直不返回，不能让上一轮动画永远停在按压态。
			if (g.released) setTimeout(() => {
				if (current === g && !g.length) clear()
			}, 300)
			return
		}
		if (g.alongAxis) {
			if (active.value == null) { clear(); return }
			if (!dragging.value) {
				taps[g.index].clear()
				dragging.value = true
				emit('drag-start', sliderValue(g.initial))
			}
			const ratio = motion.drag(g.origin + g.delta, g.length)
			update(g.index, scale.value.at(ratio))
		}
		if (g.released) finish(g)
	}

	/** 热区相交时取更近的一颗。完全重合或等距时固定选择上层。 */
	async function start(id: number, x: number, y: number) {
		if (locked.value) return
		motion.pause()
		taps.forEach(tap => tap.pause())
		// 新单指按下说明上一指已经离开，系统可能复用相同编号。漏收松手时
		// 只结算已发生的拖动，沿用当前可见位置，不补点击或惯性。
		if (current) {
			if (dragging.value) pending = current
			detach()
		}
		if (pending) commit(pending)
		const g: Gesture = {
			id, x, y, initial: values.value.slice(), length: 0,
			index: 0, offset: 0, origin: 0, delta: 0, alongAxis: false,
			sample: 0, time: Date.now(), speed: 0, released: false
		}
		current = g
		const box = await measure()
		if (current !== g) return
		if (!box) { clear(); return }
		g.length = box.length
		g.offset = (props.vertical ? y : x) - box.axis
		let closest = Infinity
		for (let i = 0; i < g.initial.length; i++) {
			const extra = focus.value === i ? stretch.value : 0
			const distance = Math.abs(g.offset - (ratios.value[i] * g.length + extra))
			if (distance <= closest) {
				g.index = i
				closest = distance
			}
		}
		if (closest <= HIT_SIZE / 2) {
			active.value = g.index
			g.origin = motion.begin(g.index, ratios.value[g.index])
		} else motion.reset()
		resumeTaps()
		apply(g)
	}

	/** 方向确认前允许页面滚动；量测期间暂存最后一帧和松手信号。 */
	function move(x: number, y: number, released: boolean) {
		const g = current
		if (!g || g.released) return
		const dx = x - g.x, dy = y - g.y
		g.delta = props.vertical ? dy : dx
		// 与微信视图层在同一帧判方向。量测尚未返回时也只判一次，途中转向不交还页面。
		if (!g.alongAxis && Math.max(Math.abs(dx), Math.abs(dy)) > DRAG_SLOP) {
			const cross = Math.abs(props.vertical ? dx : dy)
			if (cross >= Math.abs(g.delta)) {
				yieldToScroll()
				return
			}
			g.alongAxis = true
		}
		// 抬手时不足 1px 的抖动只参与取值，沿用上次速度和采样时间，让惯性正常衰减。
		const now = Date.now()
		const elapsed = now - g.time
		const distance = g.delta - g.sample
		if (elapsed >= 5 && distance !== 0 && (!released || Math.abs(distance) >= 1)) {
			const speed = distance / elapsed
			g.speed = elapsed > 90 || g.speed * speed <= 0 ? speed : smoothDragVelocity(g.speed, speed, elapsed)
			g.sample = g.delta
			g.time = now
		}
		g.released = released
		apply(g)
	}

	/** 只追踪第一根手指。 */
	function touchStart(event: UniTouchEvent) {
		lastTouch = Date.now()
		if (event.touches.length > 1) return
		const p = event.changedTouches[0] ?? event.touches[0]
		if (p) start(p.identifier, p.clientX, p.clientY)
	}
	/** 只拦截已确认归滑块的拖动。 */
	function touchMove(event: UniTouchEvent) {
		if (!current) return
		const p = findTouch(event.changedTouches, current.id) ?? findTouch(event.touches, current.id)
		if (!p) return
		move(p.clientX, p.clientY, false)
		if (dragging.value) event.preventDefault()
	}
	/** 使用结束事件中的最新位置，其他触点结束不影响当前手势。 */
	function touchEnd(event: UniTouchEvent, cancelled: boolean) {
		lastTouch = Date.now()
		const g = current
		if (!g || g.released) return
		// 全部触点都已离开时，即使末帧缺少原编号也要结束，不能借用另一指的坐标。
		if (event.touches.length > 0 && !touchHasEnded(event, g.id)) return
		if (cancelled) {
			// 页面也可能在首个越过阈值的 move 前直接发出 touchcancel。
			if (dragging.value) cancel()
			else yieldToScroll()
			return
		}
		const p = findTouch(event.changedTouches, g.id)
		if (p) move(p.clientX, p.clientY, true)
		else {
			g.released = true
			apply(g)
		}
	}

	/** Web 鼠标拖出组件后仍可继续，忽略触摸生成的兼容事件。 */
	function mouseDown(event: MouseEvent) {
		// #ifdef WEB
		if (locked.value || current || event.button !== 0 || Date.now() - lastTouch < 700) return
		start(0, event.clientX, event.clientY)
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', cancel)
		// #endif
	}
	// #ifdef WEB
	/** 跟踪窗口内的鼠标移动。 */
	function mouseMove(event: MouseEvent) { move(event.clientX, event.clientY, false) }
	/** 窗口内松开主键时提交。 */
	function mouseUp(event: MouseEvent) { if (event.button === 0) move(event.clientX, event.clientY, true) }
	// #endif

	watch(() => props.modelValue, syncModel, { deep: true })
	watch(scale, next => {
		// 反向、旋转及步长变化时继续保留每个把手原来的端点。
		const normalized = next.read(props.modelValue ?? sliderValue(values.value))
		if (values.value[0] > values.value[1]) normalized.reverse()
		values.value = normalized
		clear()
	})
	watch(locked, value => { if (value) cancel() })
	onBeforeUnmount(() => {
		measurement++
		dragging.value = false
		clear()
	})
	return { rail, rootStyle, length, scale, values, ratios, active, dragging, moving, locked, press, stretch, focus, limit,
		touchStart, touchMove, touchEnd, mouseDown, cancel }
}
