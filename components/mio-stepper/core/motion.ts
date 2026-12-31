import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { createSliderMotion, createSliderPlayback } from '@/utils/mio/slider-motion'
import { MIO_FADE_ENTER_MS, MIO_FADE_LEAVE_MS } from '@/utils/mio/tokens'
import type { StepperProps } from '../types'

const SQUEEZE = 6

/** 分隔线和图标共享位移，触区始终固定。收展只作用于加号左侧的内容。 */
export function useStepperMotion(props: StepperProps, active: Ref<number>, collapsed: Ref<boolean>, covered: Readonly<Ref<boolean>>) {
	const offset = ref(0)
	const reveal = ref(collapsed.value ? 0 : 1)
	// 分隔线挤压与零值收展属于不同外观，同一实例只需一个播放器。
	const playback = createSliderPlayback()
	const spring = createSliderMotion({ stiffness: 1100, damping: 36, compressionRatio: 0, maxCompressionRatio: 0 }, playback)
	let speed = 0

	/** 把中线放在行程中心，换向时继承上一帧的速度。 */
	function squeeze(direction: number) {
		const target = -direction * SQUEEZE
		spring.run({
			from: offset.value + SQUEEZE, distance: target - offset.value, velocity: speed,
			travel: 2 * SQUEEZE, thumbLength: 0
		}, frame => {
			offset.value = frame.position - SQUEEZE
			speed = frame.velocity
		})
	}

	/** 从当前进度折返，收起结束后释放左侧布局空间。 */
	function toggle(hide: boolean) {
		if (covered.value) return settle()
		const start = reveal.value
		const end = hide ? 0 : 1
		const duration = Math.abs(end - start) * (hide ? MIO_FADE_LEAVE_MS : MIO_FADE_ENTER_MS)
		playback.play(elapsed => {
			if (elapsed >= duration) {
				reveal.value = end
				return true
			}
			reveal.value = end + (start - end) * (1 - elapsed / duration) ** 3
			return false
		})
	}

	/** 离页或切换布局时直接显示对应的静止状态。 */
	function settle() {
		playback.cancel()
		speed = 0
		offset.value = 0
		reveal.value = collapsed.value ? 0 : 1
	}

	watch(active, direction => { if (!covered.value && props.variant === 'split') squeeze(direction) })
	watch(collapsed, toggle)
	watch([() => props.variant, () => props.size, () => props.variant === 'pill' && props.shape, () => props.disabled, () => props.readonly], settle)
	onBeforeUnmount(settle)
	return { offset, reveal, settle }
}
