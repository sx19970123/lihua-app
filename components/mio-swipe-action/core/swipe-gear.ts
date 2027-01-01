import { clock } from '@/shared/mio/motion/core/clock'
import { clearOpen, markOpen } from './mutex'
import { SIDE_L, SIDE_R, type Side } from './swipe-side'
import type { SwipeState } from '../swipe-context'
import type { SwipeMotion } from './swipe-motion'

const TAP_HOLD_MS = 80

/** 管理本页展开互斥、目标档位和删除完成通知。 */
export function createSwipeGear(state: SwipeState, motion: SwipeMotion) {
	let announced: Side | null = null
	let cancelHold: (() => void) | undefined
	let removal: Promise<void> | undefined
	let resolveRemoval: (() => void) | undefined

	/** 异步处理中保留操作现场和同页互斥。 */
	function isLocked() {
		return state.disposed || state.props.loading === true || state.removing.value
	}

	/** 按目标去重，惯性收起延迟到落位才通知。 */
	function announce(side: Side | null) {
		if (announced === side) return
		announced = side
		if (side == null) state.emit('close')
		else state.emit('open', side === SIDE_L ? 'left' : 'right')
	}

	/** 重新加载或切换操作时，撤销尚未开始的自动收起。 */
	function cancelAutoClose() {
		cancelHold?.()
		cancelHold = undefined
	}

	/** 互斥关闭、禁用和重排都会作废上一轮手势。 */
	function interrupt() {
		cancelAutoClose()
		state.cancelRowPress?.()
		state.cancelPress()
		if (state.dragTouchId != null) {
			state.dragTouchId = null
			state.tapBlocked = true
		}
		state.armed.value = null
		motion.stop()
	}

	/** 失效的操作源和离页直接清场，不等待下一帧。 */
	function reset(notify = true) {
		interrupt()
		state.resetAction()
		state.target = null
		motion.draw(0, 0)
		clearOpen(state.page, closeSelf)
		if (notify) announce(null)
		else announced = null
	}

	/** 关闭中保留确认形态，到达收起位后再释放按钮。 */
	function closeSelf(velocity = 0) {
		if (isLocked()) return
		interrupt()
		state.target = null
		const inertial = velocity !== 0
		if (!inertial) clearOpen(state.page, closeSelf)
		motion.move(0, state.confirmation.value ? 1 : 0, velocity, () => {
			state.resetAction()
			clearOpen(state.page, closeSelf)
			if (inertial) announce(null)
		})
		if (!inertial) announce(null)
	}

	/** 点按后保留实色反馈，异步操作从加载结束时计时。等待期间不订阅动画帧。 */
	function closeAfterSubmit() {
		const submission = state.submitted.value
		if (!submission || state.target == null || !state.actionsReady || isLocked() || cancelHold) return
		if (submission.source === 'swipe' || !clock.wake) return closeSelf()
		cancelHold = clock.wake(TAP_HOLD_MS, () => {
			cancelHold = undefined
			if (state.submitted.value === submission && state.actionsReady) closeSelf()
		})
	}

	/** 横滑接管与程序化展开共用同页登记。 */
	function claim() {
		if (!markOpen(state.page, closeSelf, isLocked)) return false
		state.cancelRowPress?.()
		return true
	}

	/** 打开时不执行任何操作，包括配置了全滑的外侧按钮。 */
	function openAt(side: Side, instant = false) {
		const group = state.layout.value.sides[side]
		if (isLocked() || !state.actionsReady || state.disabled.value || state.hidden.value ||
			!group.total || !claim()) return false
		interrupt()
		state.resetAction()
		state.target = side
		const target = side === SIDE_L ? group.total : -group.total
		if (instant) motion.draw(target, 0)
		else motion.move(target, 0)
		announce(side)
		return state.target === side
	}

	/** 缺省展开右侧。 */
	function openBy(side?: 'left' | 'right') {
		openAt(side === 'left' ? SIDE_L : SIDE_R)
	}

	/** 行收起、离页和卸载共用幂等完成入口。 */
	function removed() {
		if (!resolveRemoval) return
		clearOpen(state.page, closeSelf)
		const resolve = resolveRemoval
		resolveRemoval = undefined
		resolve()
	}

	/** 调用方等待同一次 Collapse 退场，再更新列表数据。 */
	function remove(): Promise<void> {
		if (removal) return removal
		if (state.disposed) return Promise.resolve()
		interrupt()
		removal = new Promise<void>(resolve => { resolveRemoval = resolve })
		state.removing.value = true
		if (state.hidden.value) removed()
		return removal
	}

	return { isLocked, claim, openAt, openBy, closeSelf, closeAfterSubmit, cancelAutoClose, reset, interrupt, remove, removed }
}

export type SwipeGear = ReturnType<typeof createSwipeGear>
