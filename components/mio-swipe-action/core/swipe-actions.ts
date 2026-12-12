import { nextTick, watch } from 'vue'
import { SIDE_L } from './swipe-platform'
import type { SwipeContext } from '../swipe-context'
import type { SwipeAction } from '../types'

// 动作变化时作废旧状态，等模板更新后按新按钮宽度恢复档位。
export function createSwipeActions(ctx: SwipeContext, cancelPress: () => void, onMeasured: () => void) {
	const { leftList, rightList, props } = ctx
	let revision = 0
	let needsReset = false

	// 按渲染后的元素列表建立量测与写入索引。
	function measure() {
		ctx.platform.bindElements?.()
		for (let side = 0; side < 2; side++) {
			const labels = (side === SIDE_L ? leftList.value : rightList.value).map(action => action.text)
			ctx.sides[side].clearSpringDirty()
			ctx.sides[side].measure(labels)
			ctx.sides[side].driveAt(0)
		}
		onMeasured()
		ctx.actionsReady = true
	}

	// 单独改色由响应式色板负责，不重启交互。
	watch(() => props.actions.map((action: SwipeAction) => ({
		action, event: action.event, text: action.text, side: action.side,
		confirm: action.confirm, confirmText: action.confirmText, data: action.data
	})), () => {
		if (ctx.removing.value) return
		cancelPress()
		const request = ++revision
		needsReset = needsReset || ctx.confirming.value || ctx.directBusy.value || ctx.dragTouchId != null
		ctx.actionsReady = false
		ctx.dragTouchId = null
		ctx.crossDamp = -1
		ctx.motion.cancelSpringTween()
		ctx.gear.cancelInertia()
		ctx.confirm.resetActionState()
		ctx.carrier.syncCarriers()
		nextTick(() => {
			if (request !== revision || ctx.removing.value) return
			measure()
			const reset = needsReset
			needsReset = false
			ctx.gear.restorePosition(reset)
		})
	})

	// 阻止排队的量测访问已卸载的元素。
	function dispose() {
		revision++
		ctx.actionsReady = false
	}
	return { measure, dispose }
}
