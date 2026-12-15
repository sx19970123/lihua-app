import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { readElementRect, validBox } from '@/utils/mio/components/measure'
import { DRAG_SLOP, findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { haptic } from '@/utils/mio/haptic'
import type { IconMotion } from '@/shared/mio/icon-motion/types'
import type { RateEmit, RateProps } from '../types'
import { rateParticles, rateScale } from './scale'

const WAVE_MS = 70
const FOLD_MS = 44

type Gesture = {
	id: number | null
	x: number
	y: number
	lastX: number
	lastTime: number
	initial: number
	left: number
	width: number
	dragging: boolean
}

/** 半星和整星共用图标的按压与滑过动效。 */
function iconIndex(value: number) {
	return Math.ceil(value) - 1
}

/** 点选与拖动共用固定刻度，按下时命中的半格决定短按分值。 */
export function useRateInteraction(props: RateProps, emit: RateEmit) {
	const scale = computed(() => rateScale(props))
	const rail = ref<UniElement | null>(null)
	const locked = computed(() => !!props.disabled || !!props.readonly)
	const local = ref(props.modelValue ?? 0)
	const confirmed = computed(() => scale.value.read(props.modelValue ?? local.value))
	const preview = ref<number | null>(null)
	const score = computed(() => preview.value ?? confirmed.value)
	// 接力只限制已点亮的范围，分值、配色和事件仍使用本次确认的分数。
	const illuminated = ref<number | null>(null)
	const displayScore = computed(() => Math.min(score.value, illuminated.value ?? score.value))
	const motions = ref<(IconMotion | null)[]>([])
	let current: Gesture | null = null
	let lastTouch = -Infinity
	let sequence = 0

	/** 只替换有新动作的格子，相同动作也能连续触发。 */
	function animate(index: number, motion: IconMotion) {
		if (!props.animated) return
		motions.value[index] = { ...motion, id: ++sequence }
	}

	/** 按动作序号过滤旧帧，最后一颗解除上限，保留半星的实际填充比例。 */
	function launch(index: number, id: number) {
		const motion = motions.value[index]
		if (motion?.id !== id || illuminated.value == null) return
		illuminated.value = motion.kind === 'pop' ? null : Math.max(illuminated.value, index + 1)
	}

	/** 仅对新点亮的区间做接力，降分按相反的方向收回。 */
	function tapMotion(before: number, next: number) {
		motions.value = []
		const end = iconIndex(next)
		if (next > before) {
			const first = Math.floor(displayScore.value)
			illuminated.value = props.animated && first < end ? first + 1 : null
			for (let i = first; i < end; i++) animate(i, { kind: 'cross', delay: (i - first) * WAVE_MS })
			const particles = props.burst ? rateParticles(next / scale.value.count, props.burstThreshold) : 0
			animate(end, { kind: 'pop', delay: (end - first) * WAVE_MS, particles })
		} else {
			illuminated.value = null
			const start = iconIndex(before)
			for (let i = start; i > end; i--) animate(i, { kind: 'fold', delay: (start - i) * FOLD_MS })
			if (end >= 0) animate(end, { kind: next === before ? 'release' : 'settle' })
		}
	}

	/** 一次预览只在退出时传一次空值。 */
	function closePreview() {
		if (preview.value == null) return
		preview.value = null
		emit('preview', null)
	}

	/** 松手、取消和卸载都解除窗口监听，后到的量测自动失效。 */
	function detach() {
		// #ifdef WEB
		if (current && current.id == null) {
			window.removeEventListener('mousemove', mouseMove)
			window.removeEventListener('mouseup', mouseUp)
			window.removeEventListener('blur', reset)
		}
		// #endif
		current = null
	}

	/** 中断当前交互并恢复最后一次确认的分值。 */
	function reset() {
		detach()
		illuminated.value = null
		motions.value = []
		closePreview()
	}

	/** 滑回原值不清空，横滑结束也不再播放点选动画。 */
	function finish(g: Gesture) {
		detach()
		const before = confirmed.value
		const clear = props.clearable && g.initial === before
		const next = preview.value ?? (clear ? 0 : g.initial)
		if (!g.dragging) tapMotion(before, next)
		if (before !== next) {
			local.value = next
			emit('update:modelValue', next)
			emit('change', next)
			if (!g.dragging && props.haptic) haptic('light')
		}
		closePreview()
	}

	/** 触区可直接判定点击。量测尚未返回时用起始刻度中心和位移估计滑动位置。 */
	async function start(id: number | null, x: number, y: number, initial: number) {
		const { count, step, width } = scale.value
		const g: Gesture = {
			id, x, y, lastX: x, lastTime: Date.now(), initial, dragging: false,
			left: x - (initial - step / 2) * width / count, width
		}
		current = g
		const index = iconIndex(initial)
		const lit = illuminated.value
		// 按住时让接力继续。待起跳格仍靠原动作通知上色，已亮格和接力外的格可立即压下。
		if (lit == null) motions.value = []
		if (lit == null || index < lit || !motions.value[index]) animate(index, { kind: 'press' })
		if (!props.swipeable) return
		const box = await readElementRect(rail.value)
		if (current !== g || !validBox(box)) return
		g.left = box.left
		g.width = box.width
		// 量测可能晚于首次横移，按当前指尖位置纠正半星，静止校准不重播动效或触感。
		if (g.dragging) slide(g, g.lastX)
	}

	/** 进入每一格只施加一次速度，折返时按新方向重新触发。 */
	function slide(g: Gesture, x: number) {
		const ratio = (x - g.left) / g.width
		if (!Number.isFinite(ratio)) return
		const now = Date.now()
		const delta = x - g.lastX
		const speed = Math.min(1.6, Math.abs(delta) / Math.max(5, now - g.lastTime))
		g.lastX = x
		g.lastTime = now
		const next = scale.value.at(ratio)
		if (preview.value === next) return
		const from = iconIndex(preview.value ?? g.initial)
		const to = iconIndex(next)
		const step = from <= to ? 1 : -1
		const velocity = Math.sign(delta) * 0.5 * (0.45 + speed * 0.54)
		if (delta !== 0 && (from !== to || preview.value == null)) {
			const first = preview.value == null ? from : from + step
			for (let i = first; i !== to + step; i += step) animate(i, { kind: 'glide', velocity })
		}
		preview.value = next
		emit('preview', next)
		if (delta !== 0 && props.haptic) haptic('light')
	}

	/** 方向只判断一次。纵向让给页面，横向接管后保持到松手。 */
	function move(g: Gesture, x: number, y: number) {
		if (!Number.isFinite(x) || !Number.isFinite(y)) return
		if (!g.dragging) {
			const dx = Math.abs(x - g.x), dy = Math.abs(y - g.y)
			if (Math.max(dx, dy) <= DRAG_SLOP) return
			if (!props.swipeable || dy >= dx) {
				reset()
				return
			}
			g.dragging = true
			motions.value = []
			illuminated.value = null
		}
		slide(g, x)
	}

	/** 仅首指命中的刻度启动评分，保留负数触点编号。 */
	function touchStart(event: UniTouchEvent, value: number) {
		lastTouch = Date.now()
		if (locked.value || event.touches.length > 1) return
		const point = event.changedTouches[0] ?? event.touches[0]
		if (!point) return
		if (current) reset()
		start(point.identifier, point.clientX, point.clientY, value)
	}

	/** 只拦截已被评分控件接管的移动。 */
	function touchMove(event: UniTouchEvent) {
		const g = current
		if (!g || g.id == null) return
		const point = findTouch(event.changedTouches, g.id) ?? findTouch(event.touches, g.id)
		if (!point) return
		move(g, point.clientX, point.clientY)
		if (g.dragging) event.preventDefault()
	}

	/** 末帧坐标参与选择，其他手指的结束不影响当前预览。 */
	function touchEnd(event: UniTouchEvent, cancelled: boolean) {
		lastTouch = Date.now()
		const g = current
		if (!g || g.id == null || !touchHasEnded(event, g.id)) return
		if (cancelled) { reset(); return }
		const point = findTouch(event.changedTouches, g.id)
		if (point) move(g, point.clientX, point.clientY)
		if (current === g) finish(g)
	}

	/** 鼠标拖出评分区域后仍在窗口跟踪，跳过触摸生成的兼容事件。 */
	function mouseDown(event: MouseEvent, value: number) {
		// #ifdef WEB
		if (locked.value || current || event.button !== 0 || Date.now() - lastTouch < 700) return
		start(null, event.clientX, event.clientY, value)
		window.addEventListener('mousemove', mouseMove)
		window.addEventListener('mouseup', mouseUp)
		window.addEventListener('blur', reset)
		// #endif
	}
	// #ifdef WEB
	/** 鼠标和触摸共用方向与刻度计算。 */
	function mouseMove(event: MouseEvent) {
		if (current) move(current, event.clientX, event.clientY)
	}
	/** 主键松开时仅提交仍然有效的评分。 */
	function mouseUp(event: MouseEvent) {
		const g = current
		if (!g || event.button !== 0) return
		move(g, event.clientX, event.clientY)
		if (current === g) finish(g)
	}
	// #endif

	watch(() => props.modelValue, value => {
		if (value == null) return
		if (current || value !== local.value) reset()
		local.value = value
	})
	watch([scale, locked, () => props.swipeable, () => props.animated, () => props.burst, () => props.icon], reset)
	onBeforeUnmount(reset)
	return { rail, locked, scale, score, displayScore, motions, launch, touchStart, touchMove, touchEnd, mouseDown, reset }
}
