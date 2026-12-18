import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { haptic } from '@/utils/mio/haptic'
import { useSwitchGesture } from './switch-gesture'
import { useSwitchMotion } from './switch-motion'
import type { SwitchProps, SwitchValue } from '../types'

/** 管理单指拖动、吸附动画及异步提交，外部改值或锁定可接管在途操作。 */
export function useSwitchInteraction(props: SwitchProps, native: () => boolean, travel: () => number, thumbWidth: () => number,
	measure: () => void, emitValue: (value: SwitchValue) => void) {
	const off = () => props.uncheckedValue ?? false
	const on = () => props.checkedValue ?? true
	const value = ref<SwitchValue>(props.modelValue ?? off())
	const endpoint = () => value.value === on() ? 1 : 0
	const pending = ref(false)
	const busy = computed(() => pending.value || props.loading === true)
	let revision = 0
	let requested: { value: SwitchValue, velocity: number, impulse: number, feedbackOnCommit: boolean } | null = null
	const motion = useSwitchMotion(props, native, travel, thumbWidth, endpoint, busy)
	const { progress, thumbStretch, collision, slideTo } = motion
	const gesture = useSwitchGesture(props, motion, busy, measure, endpoint, tick, requestChange)

	/** 切换渲染方式只清理画面和手势，正在等待的业务确认继续有效。 */
	function resetMotion() {
		gesture.clear()
		motion.reset()
	}

	/** 外部值更新或组件卸载时撤销未完成的业务请求。 */
	function invalidateRequest() {
		revision++
		requested = null
		pending.value = false
	}
	watch(() => [props.modelValue, props.checkedValue, props.uncheckedValue], (next, prev) => {
		const accepted = requested && next[0] === requested.value && next[1] === prev[1] && next[2] === prev[2] ? requested : null
		invalidateRequest()
		const wasChecked = value.value === (prev[1] ?? true)
		value.value = props.modelValue ?? (wasChecked ? on() : off())
		gesture.clear()
		if (accepted?.feedbackOnCommit) tick()
		slideTo(endpoint(), accepted?.velocity ?? 0, accepted?.impulse ?? 0)
	})
	watch(() => !!(props.disabled || props.readonly), locked => {
		if (locked && (gesture.active() || pending.value)) {
			invalidateRequest()
			resetMotion()
		}
	})
	watch(() => props.loading, loading => { if (loading && gesture.active()) resetMotion() })
	// @mio:standard
	watch(native, resetMotion, { flush: 'sync' })
	// @mio:end
	onBeforeUnmount(invalidateRequest)

	/** 自绘开关只在开启触感时振动。 */
	function tick() {
		if (native() || props.haptic === false) return false
		haptic('light')
		return true
	}

	/** 通过同步或异步确认后提交，受控模式等待父组件确认。 */
	async function requestChange(target: number, releaseVelocity = 0, tapImpulse = 0, feedbackOnCommit = false) {
		if (target === endpoint()) {
			slideTo(target, releaseVelocity)
			return
		}
		const next = target === 1 ? on() : off()
		const turn = ++revision
		if (props.beforeChange) {
			let allowed = false
			try {
				const result = props.beforeChange(next, value.value)
				if (typeof result === 'boolean') {
					allowed = result
					if (allowed && !native()) motion.approve()
				} else {
					pending.value = true
					releaseVelocity = 0
					tapImpulse = 0
					allowed = await result
				}
			} catch { allowed = false }
			if (turn !== revision) return
			pending.value = false
			if (allowed !== true) {
				// @mio:standard
				if (native()) progress.value = endpoint()
				// @mio:end
				return
			}
		}
		if (props.modelValue === undefined) {
			value.value = next
			if (feedbackOnCommit) tick()
			slideTo(target, releaseVelocity, tapImpulse)
			emitValue(next)
			return
		}
		// 父级可接受、忽略或改写请求。接受时由上面的 watcher 驱动一次动画。
		requested = { value: next, velocity: releaseVelocity, impulse: tapImpulse, feedbackOnCommit }
		emitValue(next)
		await nextTick()
		if (turn === revision) {
			requested = null
			slideTo(endpoint())
		}
	}

	// @mio:standard
	/** UIKit 已完成手势判定，只传递最终选中的端点。 */
	function nativeSelect(checked: boolean) {
		if (!native() || props.disabled || props.readonly || busy.value || Number(checked) === endpoint()) return
		// UIKit 已切换，确认期间保留系统选择；业务拒绝时再同步回已提交的值。
		progress.value = Number(checked)
		requestChange(Number(checked))
	}
	// @mio:end
	const { touchStart, touchMove, touchEnd, mouseDown } = gesture
	return {
		progress, pull: motion.pull, maxStretch: motion.maxStretch, thumbStretch, collision, busy, touchStart, touchMove, touchEnd, mouseDown,
		viewRevision: gesture.viewRevision, viewDragging: gesture.viewDragging, receiveView: gesture.receiveView,
		gestureActive: gesture.active, resetMotion,
		// @mio:standard
		nativeSelect,
		// @mio:end
	}
}
