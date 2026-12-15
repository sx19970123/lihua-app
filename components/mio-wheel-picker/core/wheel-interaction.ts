import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import type { WheelOption } from '../types'
import type { WheelMetrics } from '@/shared/mio/wheel/size'
// #ifdef MP-WEIXIN
import { selectableIndex } from '@/shared/mio/wheel/selection'
// #endif
import { haptic } from '@/utils/mio/haptic'

type WheelInteractionProps = {
	options: WheelOption[]
	index: number
	placement: number
	metrics: WheelMetrics
	haptics: boolean
}

/** 处理普通滚轮的定位、触点和停稳提交。 */
export function useWheelInteraction(props: WheelInteractionProps, select: (index: number) => void) {
	// 滚动中有 change 但缺少 pickend 的平台，松手后按最后一次 change 收尾。
	const SETTLE_MS = 130
	// 回到原行可能没有 change，用来解除点击保护。
	const IDLE_MS = 650
	const commanded = ref([props.index])
	const pickerKey = ref(0)
	const returnClass = ref('')
	// #ifdef MP-WEIXIN
	// 回位时只移动行内容，中央选中条固定。与 parts/builtin-wheel.uvue 的 $wheel-return-duration 同步。
	const RETURN_MS = 200
	let returnTimer: ReturnType<typeof setTimeout> | null = null

	/** 清除回位动效，下一次手势可立即接手。 */
	function clearReturn() {
		if (returnTimer != null) clearTimeout(returnTimer)
		returnTimer = null
		returnClass.value = ''
	}

	// #endif
	let timer: ReturnType<typeof setTimeout> | null = null
	// #ifdef APP-ANDROID || MP-WEIXIN
	let commandRevision = 0
	// #endif
	let current = props.index
	let touchId: number | null = null
	let touchAxis = 0
	let dragPosition = current
	let feedbackIndex = current
	let pendingIndex: number | null = null
	let moving = false
	let picking = false
	let hasInput = false

	/** 取消等待停稳或解除点击保护的任务。 */
	function clearTimer() {
		if (timer != null) clearTimeout(timer)
		timer = null
	}

	/** 提供单次换行的触感。 */
	function feedback(index: number) {
		if (index === feedbackIndex) return
		feedbackIndex = index
		if (props.haptics) haptic('light')
	}

	/** 把定位写入 picker-view，使滚轮回到目标行。 */
	function command(index: number) {
		// #ifdef MP-WEIXIN
		clearReturn()
		// #endif
		clearTimer()
		pendingIndex = null
		moving = false
		picking = false
		hasInput = false
		// #ifdef APP-ANDROID || MP-WEIXIN
		const revision = ++commandRevision
		if (commanded.value[0] === index && current !== index) {
			// 先对齐已经停下的行，下一拍下发目标行，复用当前滚轮。
			commanded.value = [current]
			nextTick(() => {
				if (revision === commandRevision) commanded.value = [index]
			})
		} else commanded.value = [index]
		// #endif
		// #ifndef APP-ANDROID || MP-WEIXIN
		if (commanded.value[0] === index) pickerKey.value++
		else commanded.value = [index]
		// #endif
		current = index
		feedbackIndex = index
	}

	/** 完成一次选择。正常滑动的落点已由官方滚轮应用。 */
	function finish(index: number) {
		clearTimer()
		pendingIndex = null
		moving = false
		picking = false
		current = index
		feedback(index)
		select(index)
	}

	/** 只在松手后应用最后一个待提交的滚动结果。 */
	function finishPending() {
		timer = null
		if (touchId != null) return
		const index = pendingIndex
		if (index != null) finish(index)
		else {
			moving = false
			picking = false
		}
	}

	/** 官方滚动开始；程序定位的回调须先经过新的交互才会提交。 */
	function onPickStart() {
		hasInput = true
		moving = true
		picking = true
		clearTimer()
	}

	/** 支持 pickend 的引擎按其结束事件提交已收到的结果。 */
	function onPickEnd() {
		picking = false
		if (touchId != null) return
		clearTimer()
		finishPending()
	}

	/** 允许桌面浏览器的鼠标拖动和滚轮产生选择。 */
	function onMouseInput() {
		hasInput = true
	}

	/** 接收用户交互后的下标，程序定位产生的回调在入口过滤。 */
	function onChange(event: UniPickerViewChangeEvent, source: number = pickerKey.value) {
		if (source !== pickerKey.value) return
		const index = event.detail.value[0]
		if (!Number.isInteger(index) || index < 0 || index >= props.options.length) return
		// #ifdef MP-WEIXIN
		// 松手时微信已经给出惯性的目标行，禁用落点可立即改道。
		if (props.options[index].disabled) {
			const target = selectableIndex(props.options, index)
			if (target !== index) {
				// 用真正的 wx:key 替换仍在滑行的原生节点，新节点直接从可选行开始。
				clearTimer()
				pendingIndex = null
				moving = false
				picking = false
				hasInput = false
				touchId = null
				commandRevision++
				current = target
				feedbackIndex = target
				commanded.value = [target]
				clearReturn()
				returnClass.value = target < index ? 'mio-wheel-return-from-above' : 'mio-wheel-return-from-below'
				returnTimer = setTimeout(clearReturn, RETURN_MS)
				pickerKey.value++
				select(target)
			}
			return
		}
		// #endif
		if (!hasInput) return
		if (touchId == null && !picking) {
			finish(index)
			return
		}
		pendingIndex = index
		if (touchId == null) {
			clearTimer()
			timer = setTimeout(finishPending, SETTLE_MS)
		}
	}

	/** 支持点击侧边可用项，滚动过程中忽略点击。 */
	function onTap(index: number) {
		const item = props.options[index]
		if (moving || index === current || item == null || item.disabled) return
		feedback(index)
		command(index)
		select(index)
	}

	/** 新触摸立即接手，丢弃上一轮未提交的下标。 */
	function onTouchStart(event: UniTouchEvent) {
		const touch = event.changedTouches[0] ?? event.touches[0]
		if (touchId != null || touch == null) return
		// #ifdef MP-WEIXIN
		clearReturn()
		// #endif
		// #ifdef APP-ANDROID || MP-WEIXIN
		commandRevision++
		// #endif
		touchId = touch.identifier
		touchAxis = touch.clientY
		dragPosition = current
		feedbackIndex = current
		pendingIndex = null
		moving = false
		picking = false
		hasInput = true
		clearTimer()
	}

	/** 拖动时按行高估算过行，最终落点仍取官方事件。 */
	function onTouchMove(event: UniTouchEvent) {
		if (touchId == null) return
		const touch = findTouch(event.changedTouches, touchId) ?? findTouch(event.touches, touchId)
		if (touch == null || props.options.length < 2) return
		const distance = touchAxis - touch.clientY
		touchAxis = touch.clientY
		if (!Number.isFinite(distance) || distance === 0) return
		moving = true
		dragPosition = Math.max(0, Math.min(props.options.length - 1, dragPosition + distance / props.metrics.rowHeight))
		feedback(Math.round(dragPosition))
	}

	/** 仅在本轮跟踪的触点结束时等待惯性停稳。 */
	function releaseTouch(event: UniTouchEvent): boolean {
		if (touchId == null || !touchHasEnded(event, touchId)) return false
		touchId = null
		if (pendingIndex == null && !moving) return true
		clearTimer()
		timer = setTimeout(finishPending, pendingIndex == null ? IDLE_MS : SETTLE_MS)
		return true
	}

	/** 取消手势并回到上一次提交的行。 */
	function onTouchCancel(event: UniTouchEvent) {
		if (touchId == null || !touchHasEnded(event, touchId)) return
		touchId = null
		command(props.index)
	}

	watch(() => props.placement, () => command(props.index))
	onBeforeUnmount(() => {
		// #ifdef MP-WEIXIN
		clearReturn()
		// #endif
		// #ifdef APP-ANDROID || MP-WEIXIN
		commandRevision++
		// #endif
		clearTimer()
	})

	return { commanded, pickerKey, returnClass, onPickStart, onPickEnd, onMouseInput, onChange,
		onTap, onTouchStart, onTouchMove, onTouchCancel, releaseTouch }
}
