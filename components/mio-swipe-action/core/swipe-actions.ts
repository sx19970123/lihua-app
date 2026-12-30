import { nextTick, watch } from 'vue'
import { confirmationWidth, SIDE_L } from './swipe-side'
import type { SwipeContext } from '../swipe-context'

type SwipeLayout = SwipeContext['layout']['value']

/** 绑定布局、阶段和页面状态，避免过期回调更新已经替换的行。 */
export function createSwipeActions(ctx: SwipeContext) {
	let revision = 0
	let disconnect: (() => void) | null = null
	const { gear, motion, surface, props } = ctx

	/** 静止行更新宽度不触碰动画。只有操作区或确认文案可能放不下时才收紧布局。 */
	function resize(width?: number) {
		if (ctx.disposed || width == null || !Number.isFinite(width) || width <= 0 || ctx.removing.value) return
		ctx.width.value = width
	}

	/** 替换旧观察或微信的一次性查询，拖动不量测。 */
	function observeWidth() {
		disconnect?.()
		// #ifdef MP-WEIXIN
		if (ctx.hidden.value) {
			disconnect = null
			return
		}
		// #endif
		disconnect = surface.observeWidth(resize)
	}

	/** 模板提交后按稳定标识绑定操作节点。 */
	function mount() {
		surface.bind(ctx.buttons.value)
		ctx.boundButtons = ctx.buttons.value
		observeWidth()
	}

	/** 量测只调整当前侧的位置，不重建节点、不打断加载或重排自动收起时间。 */
	function reflow(layout: SwipeLayout, previous: SwipeLayout) {
		if (!ctx.actionsReady) return
		if (ctx.gesture.dragging) {
			const side = ctx.visibleSide.value
			const amount = Math.abs(ctx.currentX)
			if (layout.sides[side].total === previous.sides[side].total && amount <= layout.width) return
			ctx.armed.value = null
			motion.draw(Math.sign(ctx.currentX) * Math.min(amount, layout.width))
			return
		}
		const side = ctx.target
		if (side == null) return
		const item = ctx.confirmation.value
		const oldTotal = previous.sides[side].total
		const from = item ? confirmationWidth(item, oldTotal, previous.width) : oldTotal
		const to = item ? ctx.confirmWidth.value : layout.sides[side].total
		if (from === to) return
		motion.stop()
		motion.draw(side === SIDE_L ? to : -to, item ? 1 : 0)
	}

	/** 操作变化后保留普通展开方向，废弃进行中的手势、二次确认与加载目标。 */
	watch(ctx.layout, (layout, previous) => {
		if (ctx.removing.value) return
		if (layout.buttons === previous.buttons) return reflow(layout, previous)
		const turn = ++revision
		const reset = ctx.dragTouchId != null || ctx.confirmation.value != null || ctx.submitted.value != null
		ctx.boundButtons = null
		ctx.tapBlocked = true
		if (reset) gear.reset()
		else gear.interrupt()
		nextTick(() => {
			if (ctx.disposed || turn !== revision || ctx.removing.value) return
			surface.bind(layout.buttons)
			ctx.boundButtons = layout.buttons
			if (ctx.target == null || !gear.openAt(ctx.target, true)) gear.reset()
		})
	})

	watch(ctx.disabled, disabled => {
		if (!disabled || ctx.removing.value) return
		if (gear.isLocked()) gear.reset()
		else gear.closeSelf()
	}, { flush: 'sync' })

	watch(() => props.loading, loading => {
		if (ctx.removing.value) return
		ctx.cancelPress()
		if (loading) {
			gear.cancelAutoClose()
			ctx.gesture.onTouchCancel()
		} else if (ctx.submitted.value) gear.closeAfterSubmit()
		else if (ctx.confirmation.value || ctx.disabled.value) gear.closeSelf()
	})

	watch(ctx.essential, essential => {
		if (essential && !ctx.removing.value) motion.settle()
	})
	watch(ctx.hidden, hidden => {
		if (!hidden) return
		gear.reset()
		gear.removed()
	}, { flush: 'sync' })

	/** 卸载后不再持有同页互斥，未结束的 remove 也必须完成。 */
	function dispose() {
		ctx.disposed = true
		ctx.boundButtons = null
		disconnect?.()
		gear.reset(false)
		gear.removed()
	}

	return { mount, observeWidth, dispose }
}
