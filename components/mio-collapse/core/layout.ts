import { computed, onBeforeUnmount, onMounted, onUpdated, ref, watch,
	type ComponentPublicInstance, type ComputedRef, type Ref } from 'vue'
import type { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import type { Ease } from '@/shared/mio/motion/types'
import type { MioCollapseProps } from '../types'
import type { createCollapseFrames } from './frames'
import { createCollapseMotion } from './motion'
import { afterLayout, observeHeight } from './observe'
import { useCollapseSurface } from './surface'

export const COLLAPSE_PARENT = 'mio-collapse-parent'
export interface CollapseParent {
	hidden: Readonly<Ref<boolean>>
	follow: (child: object, delta: number, remaining?: number) => void
}

interface LayoutOptions {
	host?: ComponentPublicInstance | null
	hidden: Readonly<Ref<boolean>>
	duration: ComputedRef<number>
	ease: () => Ease | undefined
	parent: CollapseParent | null
	track: ReturnType<typeof createNumberTrack>
	start: (open: boolean) => void
	end: (open: boolean) => void
	resize: (height: number, duration: number) => void
	frames: ReturnType<typeof createCollapseFrames>
}

/** 显式零高度有效，撤销或传入无效数值时恢复自动量测。 */
function pixels(value?: number) {
	return value != null && Number.isFinite(value) && value >= 0 ? value : null
}

/** 外层只约束占位，内层始终按自然高度排版。 */
export function useCollapseLayout(props: MioCollapseProps, options: LayoutOptions) {
	const { host, hidden, duration, parent, frames } = options
	const open = computed(() => props.expanded !== false)
	const limit = computed(() => pixels(props.collapsedHeight) ?? 0)
	const specified = computed(() => pixels(props.contentHeight))
	const closed = computed(() => !open.value && limit.value === 0)
	const restingClosed = ref(closed.value)
	const scope: CollapseParent = { hidden: computed(() => hidden.value || restingClosed.value), follow }
	const rendered = ref(!closed.value || !props.destroyOnCollapse)
	const appear = open.value && props.appear === true
	const folded = !open.value || (appear && duration.value > 0)
	const initial = folded ? Math.min(limit.value, specified.value ?? Infinity) : specified.value
	// 已知内容恰好能全部放下时，挂载首帧直接保留其占位，避免外层短暂量到零高度。
	const clipped = folded && (initial === 0 || initial !== specified.value)
	const { box, clip, content, fromZero, boxStyle, clipStyle, contentStyle, paint } = useCollapseSurface(clipped)
	const motion = createCollapseMotion(options.track, draw, finish)
	motion.reset(initial ?? 0, !folded || limit.value > 0)

	let alive = false
	let natural: number | null = null
	let displayed = initial
	let reported: number | null = null
	let goal = initial ?? 0
	let replacing = false
	let direction: boolean | null = null
	let revision = 0
	let direct = !appear
	let sensor: ReturnType<typeof observeHeight> | undefined
	let scheduled = false
	let layoutId = 0
	let layoutFrame: number | undefined
	const children = new Map<object, number>()
	let remaining = 0
	const identity = {}
	let notifying = false

	/** 逐帧的高度差直接交给外层，同一段变化只执行一次补间。 */
	function draw(height: number, opacity: number, offset: number, revealed?: number, update = false) {
		const previous = displayed
		displayed = height
		paint(height, opacity, offset, revealed)
		if (update || (children.size && !motion.running && previous !== height)) frames.update(height, goal)
		if (parent && previous != null && (previous !== height || ((motion.running || children.size) && !notifying))) {
			notifying = true
			parent.follow(identity, height - previous, goal - height)
		}
	}

	/** 自身和所有子层都落位后，结束通知并允许父层校对自然高度。 */
	function finishFrames() {
		frames.finish(displayed ?? 0, 'end')
		if (!notifying || !parent) return
		notifying = false
		parent.follow(identity, 0)
	}

	/** 结束上一轮通知，但保留可见高度和上层的联动，供下一轮接手。 */
	function interrupt() {
		motion.stop()
		frames.finish(displayed ?? 0, 'cancel')
		replacing = false
	}

	/** 销毁发生在完全收起之后。折返或卸载会作废尚未送达的完成事件。 */
	function finish() {
		replacing = false
		restingClosed.value = closed.value
		if (closed.value && props.destroyOnCollapse) rendered.value = false
		// 自身的轨道可能先结束，此时占位仍在跟随子层，完成事件与末帧一起交付。
		if (children.size) return
		finishFrames()
		const completed = direction
		if (completed == null) return
		direction = null
		const id = revision
		afterLayout(host).then(() => {
			if (alive && revision === id) options.end(completed)
		})
	}

	/** 展开、部分折叠和内容更新都从同一个目标高度入口落位。 */
	function position(follow = false) {
		const size = closed.value ? 0 : natural
		if (size == null) return
		const target = open.value ? size : Math.min(limit.value, size)
		// 嵌套逐帧累加会带来浮点误差，末帧直接校准，避免空转的轨道拖慢下一次折返。
		const settled = !replacing && !motion.running && displayed != null && Math.abs(displayed - target) < 1e-7
		const maxReveal = replacing ? pixels(props.maxRevealHeight) : null
		const revealTo = Math.min(target, maxReveal ?? target)
		const ms = direct || settled || maxReveal === 0 ? 0 : duration.value
		const previousGoal = goal
		const destination = Math.max(0, size + remaining)
		goal = open.value ? destination : Math.min(limit.value, destination)
		const redirected = Math.abs(goal - previousGoal) > 1e-7
		if (!direct && !hidden.value && (direction != null || !settled || (follow && redirected))) {
			frames.start(displayed ?? 0, goal)
		}
		// 折返或改目标时即使位置没动，也要让每一层先拿到新落点。
		if (redirected && notifying && parent && displayed != null) parent.follow(identity, 0, goal - displayed)
		direct = false
		if (!follow && reported !== target) {
			reported = target
			options.resize(target, ms)
		}
		if (ms > 0 && motion.retarget(target, revealTo, !closed.value)) return
		const durationMs = follow ? 0 : ms
		motion.move(target, revealTo, !closed.value, durationMs, durationMs > 0 ? options.ease() : undefined)
	}

	/** iOS 的尺寸通知可能晚于子层末帧，等下一次布局再接收读数。 */
	function refreshAfterChildren() {
		// #ifdef APP-IOS
		if (sensor?.observing) {
			layoutFrame ??= requestAnimationFrame(() => {
				layoutFrame = undefined
				refresh()
			})
			return
		}
		// #endif
		refresh()
	}

	/** 子层运行中跟随实际占位，全部停止后再量一次消除累计误差。 */
	function follow(child: object, delta: number, rest?: number) {
		// 子层提供剩余距离，上层可以提前知道所有子层到位后的总高度。
		remaining -= children.get(child) ?? 0
		if (rest == null) {
			if (children.delete(child) && !children.size) {
				remaining = 0
				if (!motion.running) finish()
				refreshAfterChildren()
			}
			return
		}
		if (!alive || !sensor || natural == null) return
		children.set(child, rest)
		remaining += rest
		sensor.invalidate()
		natural = Math.max(0, natural + delta)
		position(true)
	}

	/** 节点换代、隐藏或改为已知尺寸时关闭读数。 */
	function disconnect() {
		layoutId++
		scheduled = false
		// #ifdef APP-IOS
		if (layoutFrame != null) cancelAnimationFrame(layoutFrame)
		layoutFrame = undefined
		// #endif
		sensor?.stop()
		sensor = undefined
		children.clear()
		remaining = 0
	}

	/** 初次量测失败时放开布局，避免卡在隐藏态。已有有效读数时保留原目标。 */
	function unavailable() {
		if (natural != null) return position()
		interrupt()
		motion.reset(0, !closed.value)
		displayed = null
		paint(null, 1, 0, undefined, open.value ? undefined : limit.value)
		direct = true
		finish()
	}

	/** 节点量测与父子联动互斥，已完成的同高更新不重播。 */
	function receive(height: number) {
		if (children.size || layoutFrame != null) return
		if (!replacing && natural === height && direction == null && displayed === reported) return
		natural = height
		position()
	}

	/** 同一轮布局只提交一次读取。新挂载的插槽先提交到视图层再测量。 */
	function refresh() {
		if (!alive || scheduled || hidden.value || closed.value || specified.value != null || children.size) return
		scheduled = true
		const id = layoutId
		afterLayout(host).then(() => {
			if (!alive || id !== layoutId) return
			scheduled = false
			const node = content.value
			if (!node) return unavailable()
			sensor ??= observeHeight(node, receive, unavailable)
			sensor.measure()
		})
	}

	/** 让已知尺寸、完整折叠和自动量测各占用唯一的高度来源。 */
	function sync({ change, resume = false, replace = false }: { change: boolean, resume?: boolean, replace?: boolean }) {
		if (!closed.value) restingClosed.value = false
		if (!closed.value || !props.destroyOnCollapse) rendered.value = true
		if (change || replace || hidden.value) interrupt()
		const automatic = !closed.value && specified.value == null && !hidden.value
		// 换文时旧节点的在途读数失效，自动高度等新插槽提交再量测。
		if (!automatic || replace) disconnect()
		if (change) {
			revision++
			direct = false
			direction = open.value
			options.start(direction)
		}
		if (replace) {
			direct = false
			replacing = true
			if (duration.value > 0 && props.maxRevealHeight !== 0) motion.conceal()
		}
		if (resume || hidden.value) direct = true
		if (!automatic) {
			natural = specified.value
			if (hidden.value && !closed.value && natural == null) return unavailable()
			return position()
		}
		if (!sensor || resume) {
			natural = null
			refresh()
		} else position()
	}

	onMounted(() => {
		alive = true
		sync({ change: appear })
	})
	watch(content, (node, previous) => {
		if (!alive || closed.value || specified.value != null) return
		if (previous) disconnect()
		if (node) refresh()
	}, { flush: 'post' })
	watch([open, hidden, () => props.revealKey, limit, specified, () => props.destroyOnCollapse, () => duration.value === 0],
		([expanded, inactive, key], [previous, wasHidden, oldKey]) => {
			if (!alive) return
			const replace = expanded && !inactive && !wasHidden && key != null && key !== oldKey
			sync({ change: expanded !== previous, resume: wasHidden && !inactive, replace })
		})
	watch(() => props.maxRevealHeight, () => {
		if (replacing && motion.running) position()
	})
	watch(() => props.refreshKey, refresh, { flush: 'post' })
	onUpdated(() => {
		if (sensor && !sensor.observing && !motion.running) refresh()
	})
	onBeforeUnmount(() => {
		alive = false
		revision++
		disconnect()
		interrupt()
		finishFrames()
	})

	return { box, clip, content, rendered, fromZero, boxStyle, clipStyle, contentStyle, scope, refresh }
}
