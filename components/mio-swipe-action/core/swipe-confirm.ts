import { nextTick } from 'vue'
import { SIDE_L, type SwipeButton } from './swipe-side'
import type { SwipeState } from '../swipe-context'
import type { SwipeMotion } from './swipe-motion'
import type { SwipeGear } from './swipe-gear'

/** 点按和全滑分别决定是否确认，最终走同一个提交入口。 */
export function createSwipeConfirm(state: SwipeState, motion: SwipeMotion, gear: SwipeGear) {
	/** 同步锁住本次提交，等待父级在事件回调里设置 loading。 */
	function submit(item: SwipeButton, source: 'tap' | 'swipe') {
		const submission = { item, source }
		state.submitted.value = submission
		state.emit('action', item.action)
		nextTick(() => {
			if (state.submitted.value === submission) gear.closeAfterSubmit()
		})
	}

	/** 进入确认只改变画面，第二次点按才提交。 */
	function begin(item: SwipeButton) {
		state.confirmation.value = item
		const width = state.confirmWidth.value
		motion.move(item.side === SIDE_L ? width : -width, 1)
	}

	/** 动态换源、禁用、切页和移除均不能沿用旧操作。 */
	function available(item: SwipeButton) {
		return state.actionsReady && !state.disabled.value && !state.hidden.value && !gear.isLocked() &&
			!state.submitted.value && state.target === item.side && state.valid(item)
	}

	/** 确认展开过程中屏蔽连点，确认后仅保留该项的触区。 */
	function canTap(item: SwipeButton) {
		const target = state.confirmation.value
		return available(item) && (target == null || (target === item && !motion.moving))
	}

	/** 横滑后的合成点击不能再次提交或代替确认。 */
	function onActionClick(item: SwipeButton) {
		if (state.tapBlocked || state.dragTouchId != null || !canTap(item)) return
		if (!state.confirmation.value && item.confirm) begin(item)
		else submit(item, 'tap')
	}

	/** 只有本次手势确实拉过阈值，且松手时操作仍有效，才走全滑策略。 */
	function release(item: SwipeButton) {
		if (!available(item)) return
		if (item.fullSwipe === 'confirm') begin(item)
		else if (item.fullSwipe === 'execute') submit(item, 'swipe')
	}

	return { canTap, onActionClick, release }
}

export type SwipeConfirm = ReturnType<typeof createSwipeConfirm>
