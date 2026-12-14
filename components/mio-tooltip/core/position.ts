import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import type { Ref } from 'vue'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import type { ElementBox } from '@/utils/mio/components/measure'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import { placeTooltip, TOOLTIP_ARROW_HEIGHT } from './layout'
import type { TooltipLayout } from './layout'
import type { TooltipProps } from '../types'

/** 将页面已经让出的导航栏和底栏从安全边距中扣除。 */
function availableArea(page: UniPage | null): ElementBox {
	const win = uni.getWindowInfo()
	const safe = win.safeAreaInsets
	const left = (safe?.left ?? 0) + MIO_GAP_SM
	let height = win.windowHeight
	let top = 0
	let bottom = safe?.bottom ?? 0
	// #ifdef APP
	const origin = page?.pageBody?.top ?? win.windowTop ?? 0
	top = Math.max(0, (safe?.top ?? 0) - origin)
	bottom = Math.max(0, (page?.safeAreaInsets?.bottom ?? bottom) - Math.max(0, win.screenHeight - origin - win.windowHeight))
	// #endif
	// #ifdef WEB
	// Web 的 windowHeight 已扣除上下栏，锚点坐标却以浏览器视口为原点。
	height += (win.windowTop ?? 0) + (win.windowBottom ?? 0)
	top = Math.max(win.windowTop ?? 0, safe?.top ?? 0)
	bottom = Math.max(win.windowBottom ?? 0, bottom)
	// #endif
	return { left, top: top + MIO_GAP_SM,
		width: win.windowWidth - left - (safe?.right ?? 0) - MIO_GAP_SM,
		height: height - top - bottom - 2 * MIO_GAP_SM }
}

/** 箭头是一个绕边缘中心旋转的正方形，朝内的一半由气泡覆盖。 */
export function arrowStyle(plan: TooltipLayout | null, backgroundColor: string) {
	if (plan == null || plan.arrowCenter == null) return null
	const { placement, body, arrowCenter } = plan
	const side = TOOLTIP_ARROW_HEIGHT * Math.SQRT2
	const x = placement === 'left' ? body.width : placement === 'right' ? 0 : arrowCenter
	const y = placement === 'top' ? body.height : placement === 'bottom' ? 0 : arrowCenter
	return { width: side + 'px', height: side + 'px', left: x - side / 2 + 'px', top: y - side / 2 + 'px', backgroundColor }
}

/** 将锚点量测与内容量测分开，拖动中仅根据容器已有的位移更新边缘避让。 */
export function useTooltipPosition(
	props: TooltipProps, open: Ref<boolean>, arrow: Ref<boolean>, getPage: () => UniPage | null, dismiss: () => void
) {
	const anchor = ref<UniElement | null>(null)
	const frame = ref<UniElement | null>(null)
	const area = shallowRef<ElementBox | null>(null)
	const origin = shallowRef<ElementBox | null>(null)
	const size = shallowRef<{ width: number, height: number } | null>(null)
	const plan = shallowRef<TooltipLayout | null>(null)
	const intersects = ref(true)
	const limit = computed(() => {
		const width = props.maxWidth ?? 240
		return Math.min(Number.isFinite(width) && width > 0 ? width : 240, area.value?.width ?? Infinity)
	})
	const dx = computed(() => Number.isFinite(props.movement?.x) ? props.movement!.x : 0)
	const dy = computed(() => Number.isFinite(props.movement?.y) ? props.movement!.y : 0)
	const target = computed(() => {
		const box = origin.value
		return box == null ? null : { ...box, left: box.left + dx.value, top: box.top + dy.value }
	})
	// 原位气泡已经由外层带着走。视口坐标变化时，只在局部偏移改变后更新定位样式。
	const transform = computed(() => {
		const body = plan.value?.body
		const base = props.position === 'fixed' ? null : target.value
		const x = body ? body.left - (base?.left ?? 0) : 0
		const y = body ? body.top - (base?.top ?? 0) : 0
		return 'translate(' + x + 'px, ' + y + 'px)'
	})
	const position = computed(() => ({ maxWidth: limit.value + 'px', transform: transform.value }))

	/** 拖动中保留仍可用的方向，普通滚动回到有空间的位置时恢复首选方向。 */
	watch([() => props.placement, area, target, size, arrow, () => props.offset, intersects], ([side], [previous]) => {
		if (!open.value) return
		const box = target.value
		const last = props.movement != null && side === previous ? plan.value?.placement : undefined
		plan.value = !intersects.value || !box || !size.value || !area.value ? null :
			placeTooltip(area.value, box, size.value, side ?? 'top', props.offset ?? MIO_GAP_SM, arrow.value, last)
	})

	let generation = 0
	let queued = false
	let reading = false
	let needAnchor = false
	let needSize = false
	let retries = 0
	let retry: ReturnType<typeof setTimeout> | null = null

	/** 合并同一轮的多次更新，任何时刻只保留一组量测。 */
	function queue(readAnchor: boolean, readSize: boolean) {
		if (!open.value) return
		needAnchor ||= readAnchor
		needSize ||= readSize
		if (queued || reading) return
		queued = true
		const turn = generation
		nextTick(() => { if (turn === generation) measure(turn) })
	}

	/** 无布局时短暂重试，过期的异步读数不能覆盖新一轮打开的位置。 */
	async function measure(turn: number) {
		queued = false
		if (!open.value) return
		reading = true
		const readAnchor = needAnchor
		const readSize = needSize
		needAnchor = needSize = false
		const x = dx.value
		const y = dy.value
		const [a, f] = await Promise.all([
			readAnchor ? readElementRect(anchor.value) : null,
			readSize ? readElementRect(frame.value) : null
		])
		if (turn !== generation) return
		reading = false
		if (!open.value) return
		const missingAnchor = readAnchor && !validBox(a)
		const missingSize = readSize && !validBox(f)
		if (validBox(a)) {
			const base = origin.value
			if (!base || base.left !== a.left - x || base.top !== a.top - y || base.width !== a.width || base.height !== a.height) {
				origin.value = { left: a.left - x, top: a.top - y, width: a.width, height: a.height }
			}
		}
		if (readSize && validBox(f) && (size.value?.width !== f.width || size.value.height !== f.height)) {
			size.value = { width: f.width, height: f.height }
		}
		if (missingAnchor || missingSize) {
			if (retries++ < 5 && retry == null) {
				retry = setTimeout(() => {
					retry = null
					queue(missingAnchor, missingSize)
				}, 32)
			} else if (retries > 5) {
				if (missingAnchor) origin.value = null
				if (missingSize) size.value = null
			}
		} else retries = 0
		if (needAnchor || needSize) queue(false, false)
	}

	/** 更新窗口和外部布局，重新计算可用宽度后再读取换行结果。 */
	function refresh() {
		if (!open.value) return
		area.value = availableArea(getPage())
		queue(true, true)
	}

	/** 动态文案只影响气泡尺寸。 */
	function resize() { queue(false, true) }

	/** 受控提示可能仍需显示，继续按最新锚点定位。 */
	function scroll() {
		if (!open.value) return
		const fixed = props.position === 'fixed'
		if (props.closeOnScroll ?? fixed) dismiss()
		// #ifndef WEB
		// 原位气泡由布局带动，沿用定时边界检查，避免每帧跨端量测。
		if (!fixed) return
		// #endif
		queue(true, false)
	}

	/** 终止旧请求，退场动画仍可沿用最后一次位置。 */
	function cancel() {
		generation++
		queued = reading = needSize = needAnchor = false
		retries = 0
		if (retry != null) clearTimeout(retry)
		retry = null
	}

	watch(open, (active, _, cleanup) => {
		if (!active) return
		origin.value = size.value = plan.value = null
		intersects.value = true
		refresh()
		// #ifdef WEB
		/** 捕获滚动容器内部的滚动，浏览器不会将它冒泡到页面。 */
		const onScroll = (event: Event) => {
			if (event.target instanceof Element && anchor.value instanceof Element && !event.target.contains(anchor.value)) return
			scroll()
		}
		window.addEventListener('scroll', onScroll, true)
		cleanup(() => {
			window.removeEventListener('scroll', onScroll, true)
			cancel()
		})
		// #endif
		// #ifndef WEB
		// 同层滚动由布局直接带动。定时核对视口边界与显隐，连续拖动期间跳过。
		let lastX = dx.value
		let lastY = dy.value
		const timer = setInterval(() => {
			if (lastX === dx.value && lastY === dy.value) queue(true, false)
			lastX = dx.value
			lastY = dy.value
		}, 120)
		cleanup(() => {
			clearInterval(timer)
			cancel()
		})
		// #endif
	}, { immediate: true, flush: 'sync' })
	let stopFrame: (() => void) | null = null
	watch([anchor, frame, open], ([a, f, active], _, cleanup) => {
		if (!active || !a || !f) return
		const stopAnchor = observeElementSize(a, refresh)
		stopFrame = observeElementSize(f, resize)
		cleanup(() => {
			stopAnchor?.()
			stopFrame?.()
			stopFrame = null
		})
		// #ifdef WEB
		if (typeof IntersectionObserver !== 'undefined' && a instanceof Element) {
			const observer = new IntersectionObserver(entries => {
				if (entries.length && anchor.value === a && open.value) intersects.value = entries[entries.length - 1].isIntersecting
			})
			observer.observe(a)
			cleanup(() => observer.disconnect())
		}
		// #endif
		refresh()
	}, { flush: 'post' })
	// 移动中的数值频繁变化。首测完成后由尺寸观察器通知宽高变化，避免每个数字都跨端量测。
	watch(() => props.content, () => {
		if (props.movement == null || stopFrame == null || size.value == null) resize()
	}, { flush: 'post' })
	watch([() => props.anchorBlock, () => props.maxWidth], refresh, { flush: 'post' })
	return { anchor, frame, plan, position, refresh, resize, scroll }
}
