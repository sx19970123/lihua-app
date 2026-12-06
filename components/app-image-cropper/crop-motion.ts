import { computed, shallowRef } from 'vue'
import type { Ref } from 'vue'
import { playMotion } from '@/components/app-transition/presets'
import type { MotionPreset } from '@/components/app-transition/presets'
import type { CropEdit } from './geometry'

type Motion = { from: CropEdit; to: CropEdit; preset: MotionPreset; progress: number }

/** 将两个布局值按动画进度插值。 */
function interpolate(from: number, to: number, progress: number): number {
	return from + (to - from) * progress
}

/** 裁剪动作立即提交目标状态，预览单独播放到该状态。 */
export function createCropMotion(edit: Ref<CropEdit | null>) {
	const motion = shallowRef<Motion | null>(null)
	let stop: (() => void) | null = null
	let pending: ReturnType<typeof setTimeout> | null = null

	/** 返回预览所用的裁剪框、照片位置与变换。 */
	const preview = computed(() => {
		const target = edit.value
		if (target == null) return null
		const active = motion.value
		const angle = target.turns * 90
		const mirror = target.flipped ? -1 : 1
		if (active == null || active.to !== target) return { ...target, angle, mirror, opacity: 1 }
		const { from, preset, progress } = active
		if (preset === 'reset') {
			const visible = progress < 0.5 ? from : target
			// 在画面最淡时一次性换成初始构图。
			const opacity = 0.12 + 0.88 * Math.pow(Math.cos(progress * Math.PI), 2)
			return { ...visible, angle: visible.turns * 90, mirror: visible.flipped ? -1 : 1, opacity }
		}
		const fromAngle = from.turns * 90
		const fromMirror = from.flipped ? -1 : 1
		return {
			...target,
			frame: {
				x: interpolate(from.frame.x, target.frame.x, progress),
				y: interpolate(from.frame.y, target.frame.y, progress),
				width: interpolate(from.frame.width, target.frame.width, progress),
				height: interpolate(from.frame.height, target.frame.height, progress)
			},
			center: {
				x: interpolate(from.center.x, target.center.x, progress),
				y: interpolate(from.center.y, target.center.y, progress)
			},
			scale: interpolate(from.scale, target.scale, progress),
			// 已镜像的照片需要反向变更内部角度，屏幕上仍为顺时针。
			angle: preset === 'rotate' ? fromAngle + fromMirror * 90 * progress : angle,
			mirror: preset === 'mirror' ? interpolate(fromMirror, mirror, progress) : mirror,
			opacity: 1
		}
	})

	/** 停止预览动画并显示当前已提交的状态。 */
	function finish() {
		if (pending != null) clearTimeout(pending)
		pending = null
		stop?.()
		stop = null
		motion.value = null
	}

	/** 捕获动作前后的状态；相同状态无须播放。 */
	function run(preset: MotionPreset, action: () => void) {
		if (motion.value != null && motion.value.to === edit.value) return
		finish()
		const from = edit.value
		action()
		const to = edit.value
		if (from == null || to == null || from === to) return
		motion.value = { from, to, preset, progress: 0 }
		stop = playMotion(preset, (progress) => {
			if (progress >= 1 || edit.value !== to) finish()
			else motion.value = { from, to, preset, progress }
		})
	}

	/** 让松手后的画面停留片刻，编辑状态变化时跳过旧动画。 */
	function scheduleMove(action: () => void) {
		if (pending != null || motion.value != null) return
		const from = edit.value
		pending = setTimeout(() => {
			pending = null
			if (edit.value === from) run('move', action)
		}, 200)
	}

	return { preview, run, finish, scheduleMove }
}
