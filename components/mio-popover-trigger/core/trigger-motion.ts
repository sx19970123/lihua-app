import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'

// 按住 100ms 后浮起，正常帧率下在 700ms 确认之前留出一小段静止时间。
const LIFT_SCALE = 1.07
const LIFT_MS = 520
const RELEASE_MS = 150

/** 外壳始终保持原尺寸。只有正在浮起或回落的卡片需要跟踪动效偏好。 */
export function createTriggerMotion(instant: Readonly<Ref<boolean>>, identity: () => readonly unknown[]) {
	const scale = ref(1)
	const lifting = ref(false)
	let track: ReturnType<typeof createNumberTrack> | undefined
	let unwatch: (() => void) | undefined
	let returning = false

	/** 副本接管、离页或关闭动效时立即释放帧和裁剪。 */
	function reset() {
		track?.cancel()
		unwatch?.()
		unwatch = undefined
		returning = false
		scale.value = 1
		lifting.value = false
	}

	/** 松手和重按都从当前时间补采，预览则读取最后绘制的比例。 */
	function animate(target: 'lift' | 'release') {
		try {
			track ??= createNumberTrack()
			track.capture()
			returning = target === 'release'
			lifting.value = true
			// 松手后手势已结束，回落仍需在复用视图或切换必要动效时立刻停止。
			unwatch ??= watch([instant, identity], reset, { flush: 'sync' })
			track.tween(scale.value, returning ? 1 : LIFT_SCALE, returning ? RELEASE_MS : LIFT_MS,
				value => { scale.value = value }, 'ease-out', returning ? reset : undefined)
		} catch {
			reset()
		}
	}

	return {
		lifting, reset,
		scale: () => scale.value,
		lift() { if (!instant.value) animate('lift') },
		release() { if (lifting.value && !returning) animate('release') }
	}
}
