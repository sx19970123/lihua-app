import { computed, nextTick, ref, shallowRef, watch, type Ref } from 'vue'
import { observeElementSize, readElementRect, validBox, type ElementBox } from '@/utils/mio/components/measure'
import { readOverlayArea } from '@/utils/mio/components/overlay-area'
import { placeTooltip, TOOLTIP_ARROW_BOX, TOOLTIP_FLAT_HALF_WIDTH, type TooltipLayout } from './layout'
import type { TooltipPlacement, TooltipProps } from '../types'

type PositionOptions = {
	placement: Readonly<Ref<TooltipPlacement>>
	arrow: Readonly<Ref<boolean>>
	offset: Readonly<Ref<number>>
	maxWidth: Readonly<Ref<number>>
}

/** 每次打开独享一轮量测。排队和读取共用一个忙碌标记。 */
type Tracking = {
	anchor?: boolean
	size?: boolean
	busy?: boolean
	retries: number
	retry?: ReturnType<typeof setTimeout>
}

// 字形按尖端指向排列，气泡在上时使用向下的箭头。
const flatTips = { top: '\ue900', right: '\ue901', bottom: '\ue902', left: '\ue903' }
const curvedTips = { top: '\ue904', right: '\ue905', bottom: '\ue906', left: '\ue907' }

/** 依据箭头落在外壳的直边还是圆弧上选轮廓。大圆角胶囊横竖换向时也需要换形。 */
export function arrowGlyph(plan: TooltipLayout | null, radius: string | number | undefined) {
	if (plan == null || plan.arrowCenter == null) return ''
	const { placement, body, arrowCenter } = plan
	if (radius == null) return flatTips[placement]
	const span = placement === 'left' || placement === 'right' ? body.height : body.width
	const maxRadius = Math.min(body.width, body.height) / 2
	const value = typeof radius === 'number' ? radius : parseFloat(radius)
	const pixels = typeof radius === 'string' && radius.endsWith('%') ? span * value / 100 : value
	// 直边字形的底角伸入圆弧时才换形，刚好相切仍用直边。
	const corner = Math.min(arrowCenter, span - arrowCenter) - TOOLTIP_FLAT_HALF_WIDTH
	return corner < Math.min(pixels, maxRadius) ? curvedTips[placement] : flatTips[placement]
}

/** 箭头字形以行盒中心为原点，定位到外壳边缘，随气泡一起移动。 */
export function arrowStyle(plan: TooltipLayout | null, color: string) {
	if (plan == null || plan.arrowCenter == null) return null
	const { placement, body, arrowCenter } = plan
	const x = placement === 'left' ? body.width : placement === 'right' ? 0 : arrowCenter
	const y = placement === 'top' ? body.height : placement === 'bottom' ? 0 : arrowCenter
	const half = TOOLTIP_ARROW_BOX / 2
	return { left: x - half + 'px', top: y - half + 'px', color }
}

/** 将锚点量测与内容量测分开，拖动中仅根据容器已有的位移更新边缘避让。 */
export function useTooltipPosition(
	props: TooltipProps, open: Ref<boolean>, options: PositionOptions, getPage: () => UniPage | null, dismiss: () => void
) {
	const { placement, arrow, offset, maxWidth } = options
	const anchor = ref<UniElement | null>(null)
	const frame = ref<UniElement | null>(null)
	// 换向时先让气泡按新宽度换行。定位仍沿用上次完整量测的视口和坐标。
	const viewport = shallowRef<ElementBox | null>(null)
	const area = shallowRef<ElementBox | null>(null)
	const origin = shallowRef<ElementBox | null>(null)
	const size = shallowRef<{ width: number, height: number } | null>(null)
	const plan = shallowRef<TooltipLayout | null>(null)
	const intersects = ref(true)
	const limit = computed(() => Math.min(maxWidth.value, viewport.value?.width ?? Infinity))
	const dx = computed(() => Number.isFinite(props.movement?.x) ? props.movement!.x : 0)
	const dy = computed(() => Number.isFinite(props.movement?.y) ? props.movement!.y : 0)
	const target = computed(() => {
		const box = origin.value
		return box == null ? null : { ...box, left: box.left + dx.value, top: box.top + dy.value }
	})
	// 原位气泡已经由外层带着走。视口坐标变化时，只在局部偏移改变后更新定位样式。
	const transform = computed<string>(previous => {
		const body = plan.value?.body
		// 离屏或快速重开等待量测时，避免还未完全透明的气泡跳回原点。
		if (!body) return previous ?? 'translate(0px, 0px)'
		const base = props.position === 'fixed' ? null : target.value
		const x = body.left - (base?.left ?? 0)
		const y = body.top - (base?.top ?? 0)
		return 'translate(' + x + 'px, ' + y + 'px)'
	})
	const position = computed(() => ({ maxWidth: limit.value + 'px', transform: transform.value }))

	const customSurface = computed(() => !!props.rootClass || !!props.rootStyle)
	const moving = computed(() => props.movement != null)
	// 只在方向、间距或箭头开关实际变化后重新选边。等效样式和重复量测要保留回切缓冲。
	watch([placement, offset, arrow, area, target, size, intersects, customSurface, moving],
		([side, gap, tip, bounds, box, dimensions, visible, custom, dragging], [lastSide, lastGap, lastTip]) => {
			if (!open.value) return
			const previous = side === lastSide && gap === lastGap && tip === lastTip ? plan.value?.placement : undefined
			plan.value = !visible || !bounds || !box || !dimensions ? null :
				placeTooltip(bounds, box, dimensions, side, gap, tip, { previous, moving: dragging, customSurface: custom })
		})

	let tracking: Tracking | undefined

	/** 同一轮只读一次。新请求直接带上尚未量到的部分，无需再等重试。 */
	function queue(part: 'anchor' | 'size' | 'both') {
		const run = tracking
		if (!run || !open.value) return
		run.anchor ||= part !== 'size'
		run.size ||= part !== 'anchor'
		if (!run.busy) measure(run)
	}

	async function measure(run: Tracking) {
		run.busy = true
		if (run.retry != null) {
			clearTimeout(run.retry)
			run.retry = undefined
		}
		await nextTick()
		if (tracking !== run || !open.value) {
			run.busy = false
			return
		}
		const bounds = viewport.value
		const newViewport = bounds !== area.value
		const readAnchor = run.anchor || newViewport
		const readSize = run.size || newViewport
		run.anchor = run.size = false
		const x = dx.value
		const y = dy.value
		const [a, f] = await Promise.all([
			readAnchor ? readElementRect(anchor.value) : null,
			readSize ? readElementRect(frame.value) : null
		])
		run.busy = false
		if (tracking !== run || !open.value) return
		// 量测期间再次换向，丢弃前一视口的读数，合并到最新一轮。
		if (bounds !== viewport.value) return queue('both')
		const hasAnchor = validBox(a), hasSize = validBox(f)
		const missingAnchor = readAnchor && !hasAnchor
		const missingSize = readSize && !hasSize
		const ready = !newViewport || (!missingAnchor && !missingSize)
		if (ready && newViewport) {
			// iOS 首屏的导航栏可能在量测期间才计入页面起点。宽度未变时直接复用读数。
			if (!origin.value) viewport.value = readOverlayArea(getPage())
			if (bounds?.width !== viewport.value?.width) return queue('both')
			area.value = viewport.value
		}
		if (ready && hasAnchor) {
			const base = origin.value
			if (!base || base.left !== a.left - x || base.top !== a.top - y || base.width !== a.width || base.height !== a.height) {
				origin.value = { left: a.left - x, top: a.top - y, width: a.width, height: a.height }
			}
		}
		if (ready && hasSize && (size.value?.width !== f.width || size.value.height !== f.height)) {
			size.value = { width: f.width, height: f.height }
		}
		const pending = run.anchor || run.size
		if (!missingAnchor && !missingSize) run.retries = 0
		else if (run.retries++ < 5) {
			run.anchor ||= missingAnchor
			run.size ||= missingSize
			if (!pending) run.retry = setTimeout(() => measure(run), 32)
		} else {
			if (missingAnchor) origin.value = null
			if (missingSize) size.value = null
		}
		if (pending) measure(run)
	}

	/** 更新窗口和外部布局，重新计算可用宽度后再读取换行结果。 */
	function refresh() {
		if (!tracking || !open.value) return
		viewport.value = readOverlayArea(getPage())
		queue('both')
	}

	/** 动态文案只影响气泡尺寸。 */
	function resize() { queue('size') }

	// #ifndef WEB
	// 内部滚动容器不一定通知页面。原位气泡随布局移动，静止后只需低频校正边界。
	const activeInterval = 120
	const idleInterval = 600
	let interval = activeInterval
	let timer: ReturnType<typeof setTimeout> | null = null
	let lastX = 0, lastY = 0

	/** 拖动时复用外部位移，固定定位时保留短间隔，避免滚动后气泡停在原地。 */
	function checkPosition() {
		const moving = lastX !== dx.value || lastY !== dy.value
		lastX = dx.value
		lastY = dy.value
		if (!moving) queue('anchor')
		interval = moving || props.position === 'fixed' ? activeInterval : Math.min(idleInterval, interval * 2)
		timer = setTimeout(checkPosition, interval)
	}

	/** 连续滚动不推迟已安排的校正，锚点重新移动后恢复短间隔。 */
	function wake() {
		if (timer == null || interval === activeInterval) return
		clearTimeout(timer)
		interval = activeInterval
		timer = setTimeout(checkPosition, interval)
	}
	watch([origin, () => props.position], wake)
	// #endif

	/** 受控提示可能仍需显示，继续按最新锚点定位。 */
	function scroll() {
		if (!tracking || !open.value) return
		const fixed = props.position === 'fixed'
		if (props.closeOnScroll ?? fixed) dismiss()
		// #ifndef WEB
		if (!fixed) return wake()
		// #endif
		queue('anchor')
	}

	// 和显隐监听同在渲染前结算，同一轮关闭又打开时保留有效布局。
	watch(open, (visible, _, cleanup) => {
		if (!visible) return
		const run: Tracking = { retries: 0 }
		tracking = run
		cleanup(() => {
			if (run.retry != null) clearTimeout(run.retry)
			tracking = undefined
		})
		origin.value = size.value = plan.value = null
		intersects.value = true
		// #ifdef WEB
		/** 捕获滚动容器内部的滚动，浏览器不会将它冒泡到页面。 */
		const onScroll = (event: Event) => {
			if (event.target instanceof Element && anchor.value instanceof Element && !event.target.contains(anchor.value)) return
			scroll()
		}
		window.addEventListener('scroll', onScroll, true)
		cleanup(() => window.removeEventListener('scroll', onScroll, true))
		// #endif
		// #ifndef WEB
		lastX = dx.value
		lastY = dy.value
		interval = activeInterval
		timer = setTimeout(checkPosition, interval)
		cleanup(() => {
			if (timer != null) clearTimeout(timer)
			timer = null
		})
		// #endif
	}, { immediate: true, flush: 'pre' })
	let stopFrame: (() => void) | null = null
	watch([anchor, frame, open], ([a, f, active], _, cleanup) => {
		const run = tracking
		if (!active || !run || !a || !f) return
		// 原锚点可以跨多次打开复用，断开前排队的通知只属于当时的节点和量测任务。
		const current = () => run === tracking && a === anchor.value && f === frame.value && open.value
		const stopAnchor = observeElementSize(a, () => { if (current()) refresh() })
		stopFrame = observeElementSize(f, () => { if (current()) resize() })
		cleanup(() => {
			stopAnchor?.()
			stopFrame?.()
			stopFrame = null
		})
		// #ifdef WEB
		if (typeof IntersectionObserver !== 'undefined' && a instanceof Element) {
			const observer = new IntersectionObserver(entries => {
				if (entries.length && current()) intersects.value = entries[entries.length - 1].isIntersecting
			})
			observer.observe(a)
			cleanup(() => observer.disconnect())
		}
		// #endif
		// 等锚点和气泡都挂载再启动首测。
		refresh()
	}, { flush: 'post' })
	// 移动中的数值频繁变化。首测完成后由尺寸观察器通知宽高变化，避免每个数字都跨端量测。
	watch(() => props.content, () => {
		if (props.movement == null || stopFrame == null || size.value == null) resize()
	}, { flush: 'post' })
	watch(() => props.anchorBlock, refresh, { flush: 'post' })
	watch(maxWidth, resize, { flush: 'post' })
	return { anchor, frame, plan, position, refresh, resize, scroll }
}
