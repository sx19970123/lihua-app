import { nextTick } from 'vue'
import type { Ref } from 'vue'
import { observeElementSize, readElementRect, validBox } from '@/utils/mio/components/measure'
import { MIO_GAP_SM } from '@/utils/mio/tokens'
import type { Box } from './popover-layout'
import type { Phase } from '../popover-context'
import { placePopover } from './popover-layout'
import type { MioPopoverAnchor, MioPopoverRequest } from '../types'
import { placePreview } from './preview-layout'
import type { PanelPlan } from './preview-presentation'
import { interpolatePanel, samePlan } from './preview-presentation'
import type { createPopoverMotion } from './popover-motion'
import type { createPopoverScroll } from './popover-scroll'
import { readPopoverArea } from './popover-window'

type Handles = {
	page: UniPage | null
	anchor: Ref<UniElement | null>
	dynamicAnchor: Ref<MioPopoverAnchor | null>
	layer: Ref<UniElement | null>
	frame: Ref<UniElement | null>
	viewport: Ref<UniElement | null>
	body: Ref<UniElement | null>
	preview: Ref<UniElement | null>
	request: Ref<MioPopoverRequest | null>
	widthLimit: Ref<number | null>
	placement: Ref<PanelPlan | null>
	bounds: Ref<{ area: Box, top: number } | null>
	branches: Ref<number>
	phase: Ref<Phase>
	motion: ReturnType<typeof createPopoverMotion>
	scroll: ReturnType<typeof createPopoverScroll>
}

type LayoutInput = { area: Box, target: Box, size: Box }

/** 初次量测和菜单展开的终点沿用同一套安全区、分支预留与预览规则。 */
function place(ctx: Handles, { area, target, size }: LayoutInput): PanelPlan | null {
	const request = ctx.request.value
	const branches = ctx.branches.value > 0
	if (request != null) {
		const plan = placePreview(area, target, size, branches, request.previewScale)
		return plan == null ? null : { ...plan, source: target }
	}
	const plan = placePopover(area, target, size, branches)
	// 超高菜单从底边放大时，过冲最多吃掉顶部的常规边距，保留阴影空间。
	if (plan != null && plan.originY > 0) plan.maxScale = 1 + Math.max(0, plan.top - area.top - MIO_GAP_SM) / plan.originY
	return plan
}

/** 把触发元素换算到固定层局部坐标，表面边框和内边距计入外尺寸。 */
async function measure(ctx: Handles, active: () => boolean): Promise<(LayoutInput & { plan: PanelPlan, layer: Box }) | null> {
	const request = ctx.request.value
	// 长按首帧使用触发器已测好的原尺寸，窗口或内容变化时再更新原卡坐标。
	const source = request == null ? ctx.dynamicAnchor.value?.readRect() ?? readElementRect(ctx.anchor.value)
		: ctx.placement.value == null ? request.rect : request.readRect()
	const [anchor, layer, frame, viewport, body] = await Promise.all([
		source, readElementRect(ctx.layer.value),
		readElementRect(ctx.frame.value), readElementRect(ctx.viewport.value), readElementRect(ctx.body.value)
	])
	if (!active() || !validBox(anchor) || !validBox(layer) || !validBox(frame) || !validBox(viewport) || !validBox(body)) return null
	const area = readPopoverArea(layer, ctx.page)
	const target = { left: anchor.left - layer.left, top: anchor.top - layer.top, width: anchor.width, height: anchor.height }
	// 两种面板都撑满定位框，框与滚动视口的差值就是外壳占用的空间。
	const border = Math.max(0, frame.width - viewport.width)
	const limit = Math.max(1, area.width - border)
	const previous = ctx.widthLimit.value
	let content = body
	if (limit !== previous) {
		ctx.widthLimit.value = limit
		// 只有新宽度可能改变换行时再读一次，确保滚动范围包含最后一行。
		if (body.width > limit || (previous != null && body.width >= previous - 1)) {
			await nextTick()
			if (!active()) return null
			const wrapped = await readElementRect(ctx.body.value)
			if (!validBox(wrapped)) return null
			content = wrapped
		}
	}
	const size = {
		left: 0, top: 0,
		width: content.width + border,
		height: content.height + Math.max(0, frame.height - viewport.height)
	}
	const plan = place(ctx, { area, target, size })
	if (plan == null) return null
	// 菜单接管按可见面板判断，坐标包含原生导航栏和固定层偏移。
	request?.slide?.layout({
		left: layer.left + plan.left, top: layer.top + plan.top, width: plan.width, height: plan.height
	}, plan.originX, plan.scrollable)
	return { plan, layer, area, target, size }
}

/** 预览缩放前可能比窗口大，只要求与固定层有交集。 */
function intersectsLayer(copy: Box, layer: Box) {
	return copy.left < layer.left + layer.width && copy.left + copy.width > layer.left &&
		copy.top < layer.top + layer.height && copy.top + copy.height > layer.top
}

/** 管理挂载、首次量测、可中断的开合和展示期间的尺寸变化。 */
export function createPopoverVisibility(ctx: Handles, deferPreviewRelease: boolean) {
	let generation = 0
	let retry: ReturnType<typeof setTimeout> | null = null
	let deadline: ReturnType<typeof setTimeout> | null = null
	let pending = false
	let measuring = false
	let restored = false
	let input: LayoutInput | null = null
	let resizing: ((height: number | null) => void) | undefined
	const stops: Array<() => void> = []

	/** 取消尚未返回的量测，包括重试和超时关闭。 */
	function cancelMeasure() {
		generation++
		if (retry != null) clearTimeout(retry)
		if (deadline != null) clearTimeout(deadline)
		retry = null
		deadline = null
		measuring = false
		pending = false
	}

	/** 停止监听并作废在途的量测，防止上一次的回调关闭新面板。 */
	function invalidate() {
		cancelMeasure()
		resizing = undefined
		input = null
		if (ctx.phase.value !== 'hidden') ctx.request.value?.slide?.cancelActive()
		ctx.scroll.reset()
		for (const stop of stops) stop()
		stops.length = 0
	}

	/** 页面隐藏、卸载或退出完成时立即释放浮层。 */
	function dismiss() {
		const anchor = ctx.dynamicAnchor.value
		const closing = ctx.phase.value === 'leaving'
		invalidate()
		ctx.motion.cancel()
		// 原卡先接回画面，再卸载副本并释放请求。
		if (!restored) ctx.request.value?.setHidden(false)
		restored = false
		ctx.phase.value = 'hidden'
		ctx.placement.value = null
		ctx.bounds.value = null
		ctx.widthLimit.value = null
		const finished = ctx.request.value
		ctx.request.value = null
		ctx.dynamicAnchor.value = null
		if (!closing) anchor?.onClose?.()
		anchor?.onClosed?.()
		finished?.onPreview?.('release')
	}

	/** 待缩放回到一倍再读矩形，避免把动画中的视觉尺寸当成内容尺寸。 */
	function refresh() {
		if (ctx.phase.value === 'hidden' || ctx.phase.value === 'leaving' || resizing != null) return
		if (ctx.phase.value !== 'open' || measuring) {
			pending = true
			return
		}
		void layout()
	}

	/** 揭示范围和最终定位共用锚点、描边与留白，不额外量测列表。 */
	function menuDestination(from: number, to: number) {
		const current = ctx.placement.value
		if (!input || !current || (ctx.phase.value !== 'open' && ctx.phase.value !== 'entering')) return
		const { area, target, size } = input
		const extra = size.height - from
		const destination = place(ctx, { area, target, size: { ...size, height: extra + to } })
		if (destination) return { current, destination, extra, input }
	}

	/** 预览与菜单整体联动，已按可见面板的起止位置排版。 */
	function visibleMenuHeight(from: number, to: number) {
		if (ctx.request.value != null) return
		const next = menuDestination(from, to)
		if (next?.destination.scrollable) return next.destination.height - next.extra
	}

	/** 展开每帧只更新定位，结束后再校准真实尺寸。 */
	function resizeMenu(from: number, to: number) {
		if (resizing != null || from === to) return
		const next = menuDestination(from, to)
		if (!next) return
		const { current: start, destination, extra, input: measured } = next
		const { size } = measured
		// 分支预留空间与列表更新可能在同一轮触发，旧量测不应覆盖展开动画。
		if (measuring) cancelMeasure()
		const request = ctx.request.value
		request?.slide?.cancelActive()
		const frame = (height: number | null) => {
			if (resizing !== frame) return
			if (height != null) {
				// 中途收到下一批结果时，从当前可见高度继续。
				size.height = extra + height
				ctx.placement.value = height === to ? destination
					: interpolatePanel(start, destination, (height - from) / (to - from), size.height)
				if (request != null) ctx.motion.sync()
			}
			if (height == null || height === to) {
				resizing = undefined
				nextTick(refresh)
			}
		}
		resizing = frame
		return frame
	}

	/** 入场期间的内容更新只做标记，等缩放落定后再量测。 */
	function enter() {
		ctx.phase.value = 'entering'
		for (const node of [ctx.body.value, ctx.layer.value, ctx.anchor.value]) {
			if (node == null) continue
			const stop = observeElementSize(node, refresh)
			if (stop != null) stops.push(stop)
		}
		const request = ctx.request.value
		ctx.motion.play(true, () => {
			ctx.phase.value = 'open'
			if (pending) refresh()
		}, request != null)
		// play 同步写入副本首帧，原卡在同一轮更新中隐藏。
		request?.setHidden(true)
		if (request === ctx.request.value) request?.onPreview?.('open')
	}

	/** 首次挂载和副本挂载共用同一次量测预算。 */
	function retryLayout(run: number, attempt: number) {
		if (attempt >= 3) {
			dismiss()
			return
		}
		retry = setTimeout(() => {
			retry = null
			if (run === generation) void layout(attempt + 1)
		}, 24)
	}

	/** 新节点首轮尚无尺寸时短暂重试，失败后移除透明遮罩。 */
	async function layout(attempt: number = 0) {
		const run = generation
		measuring = true
		if (attempt === 0) {
			pending = false
			// 节点被移除时部分端不会返回量测结果，超时后释放点击拦截。
			deadline = setTimeout(() => {
				if (run === generation) dismiss()
			}, 1200)
		}
		const frame = ctx.frame.value
		const body = ctx.body.value
		const measured = await measure(ctx, () => run === generation).catch(() => null)
		if (run !== generation) return
		if (measured == null) {
			retryLayout(run, attempt)
			return
		}
		const { plan: result, layer, area } = measured
		input = measured
		// 只在安全区或窗口原点变化时更新，避免小程序的 onUpdated 触发循环量测。
		const previous = ctx.bounds.value
		if (previous == null || previous.top !== layer.top || previous.area.top !== area.top ||
			previous.area.left !== area.left || previous.area.width !== area.width || previous.area.height !== area.height) {
			ctx.bounds.value = { area, top: layer.top }
		}
		const changed = !samePlan(ctx.placement.value, result)
		if (changed) ctx.placement.value = result
		if (ctx.phase.value === 'measuring' || ctx.phase.value === 'preparing') {
			await nextTick()
			if (run !== generation) return
			// 副本布局成功后再隐藏原卡，延迟挂载期间保留按压状态。
			const request = ctx.request.value
			if (request != null && 'preview' in result) {
				const preview = ctx.preview.value
				const [copy] = await Promise.all([readElementRect(preview), request.slide?.measure()])
				if (run !== generation) return
				if (preview !== ctx.preview.value || !validBox(copy) || !intersectsLayer(copy, layer)) {
					retryLayout(run, attempt)
					return
				}
			}
			// 节点在量测期间被替换时，旧矩形不能证明新面板已就绪。
			if (frame !== ctx.frame.value || body !== ctx.body.value) {
				retryLayout(run, attempt)
				return
			}
		}
		if (deadline != null) clearTimeout(deadline)
		deadline = null
		measuring = false
		// 先量完时留在透明首帧，先到长按阈值时由本轮量测直接入场。
		if (ctx.phase.value === 'preparing') return
		if (ctx.phase.value === 'measuring') enter()
		else {
			if (changed && ctx.request.value != null) {
				// 窗口或内容重新排版后，旧的选项坐标不能再用于本次松手。
				ctx.request.value.slide?.cancelActive()
				ctx.motion.sync()
			}
			if (pending) refresh()
		}
	}

	/** 预排版与直接打开只启动一次量测。 */
	function start(phase: 'preparing' | 'measuring') {
		invalidate()
		const run = generation
		ctx.motion.reset()
		ctx.phase.value = phase
		nextTick(() => {
			if (run === generation) void layout()
		})
	}

	/** 退出期间重新打开时沿用正在显示的位置和缩放比例。 */
	function open() {
		if (ctx.phase.value === 'preparing') {
			ctx.phase.value = 'measuring'
			if (!measuring && ctx.placement.value != null) enter()
		} else if (ctx.phase.value === 'leaving') {
			invalidate()
			pending = true
			enter()
		} else if (ctx.phase.value === 'hidden') {
			start('measuring')
		}
	}

	/** 列表重排可能只移动原卡，尺寸监听无法感知。退场照常开始，等本轮页面更新后再校正终点。 */
	async function refreshReturn(run: number, request: MioPopoverRequest) {
		await nextTick()
		const plan = ctx.placement.value
		if (run !== generation || plan == null || !('preview' in plan)) return
		const [rect, layer] = await Promise.all([request.readRect(), readElementRect(ctx.layer.value)])
		if (run !== generation || !validBox(rect) || !validBox(layer)) return
		const lift = ctx.motion.lift()
		const x = rect.left - layer.left - plan.source.left
		const y = rect.top - layer.top - plan.source.top
		if (lift > 0 && (x !== 0 || y !== 0)) ctx.placement.value = { ...plan, returnOffset: { x, y, lift } }
	}

	/** 先提交归位帧，再恢复原卡。两者在同一位置重合一帧后才撤掉副本。 */
	function finishReturn() {
		const request = ctx.request.value
		if (!deferPreviewRelease || request == null) {
			dismiss()
			return
		}
		const run = generation
		ctx.motion.nextFrame(() => {
			if (run !== generation) return
			restored = true
			request.setHidden(false)
			if (run !== generation) return
			ctx.motion.nextFrame(() => {
				if (run === generation) dismiss()
			})
		})
	}

	/** 量测中取消无需退场，其余情况让遮罩保持到最后一帧。 */
	function close() {
		if (ctx.phase.value === 'hidden' || ctx.phase.value === 'leaving') return
		if (ctx.phase.value === 'measuring' || ctx.phase.value === 'preparing') {
			dismiss()
			return
		}
		invalidate()
		ctx.phase.value = 'leaving'
		ctx.dynamicAnchor.value?.onClose?.()
		const request = ctx.request.value
		// 原卡已移除或量测不可用时，沿用入场位置，不延长遮罩时间。
		if (request != null) void refreshReturn(generation, request).catch(() => {})
		ctx.motion.play(false, finishReturn, request != null)
	}

	/** 锚点在进入和退出期间都能反向切换。 */
	function toggle() {
		if (ctx.phase.value === 'hidden' || ctx.phase.value === 'leaving') open()
		else close()
	}

	return { prepare: () => start('preparing'), open, close, toggle, refresh, visibleMenuHeight, resizeMenu, dismiss }
}
