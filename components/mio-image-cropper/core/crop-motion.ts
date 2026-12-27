import { computed, shallowRef } from 'vue'
import type { Ref } from 'vue'
import { playMotion, transitionStrategies, type MotionPreset } from '@/components/mio-motion-transition/presets'
import { continuousMotion } from '@/shared/mio/motion/scene/continuity'
import type { TrackLayers } from '@/shared/mio/motion/scene/linked-tracks'
import type { Motion, MotionFrameRate } from '@/shared/mio/motion/index'
import { cropFrame, cropPose, still, type CropPose } from './crop-pose'
import type { CropEdit } from './geometry'

export const BACKDROP_FADE_MS = 150

type Frame = ReturnType<typeof cropFrame>
type Sequence = {
	anchor: CropEdit | null
	pose: CropPose
	goal: number
	to: CropEdit
	preset: Exclude<MotionPreset, 'reset'>
	tracks: ReturnType<typeof continuousMotion<CropPose>>
}

type PreviewNodes = () => { selection: UniElement, rotation: UniElement } | null
type Preferences = {
	instant: Readonly<Ref<boolean>>
	frameRate: Readonly<Ref<MotionFrameRate | undefined>>
}

/** 同一选区只需变换两层。窗口或裁剪边界发生变化时，整组交还布局与预览共用的脚本帧。 */
function previewLayers(anchor: CropEdit, initial: CropPose, nodes: PreviewNodes, preferences?: Preferences): TrackLayers<CropPose> {
	const direction = anchor.flipped ? -1 : 1
	const fixed = ['x', 'y', 'width', 'height', 'clipWidth', 'clipHeight', 'opacity'] as const
	return {
		get frameRate() { return preferences?.frameRate.value },
		accept(target) {
			return initial.opacity === 1 && initial.angle === anchor.turns * 90 && initial.mirror === direction &&
				initial.scale === anchor.scale && fixed.every(key => Math.abs(initial[key] - target[key]) < 1e-6)
		},
		bind(pose) {
			const pair = nodes()
			if (!pair) return null
			const factor = pose.scale.div(anchor.scale)
			return [
				{ target: pair.selection, bindings: {
					x: pose.selectionX.sub(initial.selectionX), y: pose.selectionY.sub(initial.selectionY),
					scaleX: factor.mul(pose.mirror).mul(direction), scaleY: factor
				} },
				{ target: pair.rotation, bindings: { rotate: pose.angle.sub(initial.angle).mul(direction) } }
			]
		}
	}
}

/** 裁剪动作立即提交目标构图，预览独立接续最近显示的画面。 */
export function createCropMotion(edit: Ref<CropEdit | null>, fx: Motion, nodes?: PreviewNodes, preferences?: Preferences) {
	const frame = shallowRef<Frame | null>(null)
	let sequence: Sequence | null = null
	let stopReset: (() => void) | null = null
	let pending: { timer: ReturnType<typeof setTimeout>; move?: () => void } | null = null
	const instant = computed(() => preferences?.instant.value === true)

	const current = computed(() => frame.value?.to === edit.value ? frame.value : null)
	const preview = computed(() => current.value?.image ?? (edit.value && still(edit.value)))
	const selectionMotion = computed(() => current.value?.selection ?? null)

	/** 停止预览动画并显示当前已提交的状态。 */
	function finish() {
		if (pending != null) clearTimeout(pending.timer)
		pending = null
		sequence?.tracks.stop()
		sequence = null
		stopReset?.()
		stopReset = null
		frame.value = null
	}

	/** 切换到减动时兑现尚未执行的松手归中，其余动作已有目标构图。 */
	function settle() {
		const move = pending?.move
		finish()
		move?.()
	}

	/** 由最近的预览帧向新目标续播。 */
	function play(active: Sequence, captured?: number) {
		if (active !== sequence) return
		pending = null
		if (active.to !== edit.value) return finish()
		const { duration, ease, parameters } = transitionStrategies[active.preset]
		const target = cropPose({ ...still(active.to), angle: active.goal }, active.anchor)
		active.tracks.to(target, { duration, ease, parameters }, {
			angle: transitionStrategies.rotate, mirror: transitionStrategies.mirror
		}, finish, captured)
		// 保留原锚点的模板样式，原生端在其上合成变换。只更新本轮对应的已提交编辑。
		if (active.tracks.native && frame.value) frame.value = { ...frame.value, to: active.to }
	}

	/** 在画面最淡时一次性换成初始构图。淡出期间保留半途打断的选区。 */
	function reset(from: Frame, to: CropEdit) {
		finish()
		frame.value = { ...from, to }
		stopReset = playMotion(fx, 'reset', progress => {
			if (edit.value !== to || progress >= 1) return finish()
			const fading = progress < .5
			const image = fading ? from.image : still(to)
			const opacity = .12 + (image.opacity - .12) * Math.pow(Math.cos(progress * Math.PI), 2)
			frame.value = { to, image: { ...image, opacity }, selection: fading ? from.selection : null }
		})
	}

	/** 先提交编辑操作，再按偏好决定是否补间预览。 */
	function run(preset: MotionPreset, action: () => void) {
		if (instant.value) {
			settle()
			return action()
		}
		const before = edit.value
		let prior = current.value
		const captured = sequence?.tracks.native ? sequence.tracks.read() : null
		if (prior && sequence && captured) {
			sequence.pose = captured.frame
			prior = cropFrame(sequence.to, sequence.anchor, sequence.pose)
		}
		const visible = prior?.image ?? preview.value
		// 松手后立刻点工具时，从现有画面一起过渡到归中后的编辑结果。
		if (pending?.move) settle()
		action()
		const to = edit.value
		if (before === to) return
		if (!before || !visible || !to) return finish()
		if (preset === 'reset') return reset(prior ?? { image: visible, selection: null, to: before }, to)

		const capture = preset === 'rotate' || preset === 'mirror'
		const fresh = capture && !prior?.selection
		if (!sequence || !prior || fresh) {
			finish()
			const anchor = prior?.selection?.from ?? (capture ? visible : null)
			const pose = cropPose(visible, anchor, prior?.selection)
			const tracks = continuousMotion(fx, pose, next => {
				if (!sequence || sequence.tracks !== tracks) return
				if (edit.value !== sequence.to) return finish()
				sequence.pose = next
				frame.value = cropFrame(sequence.to, anchor, next)
			}, anchor && nodes ? previewLayers(anchor, pose, nodes, preferences) : undefined)
			const angle = before.turns * 90
			const goal = angle + Math.round((pose.angle - angle) / 360) * 360
			sequence = { anchor, pose, goal, to, preset, tracks }
		}
		const active = sequence
		active.to = to
		active.preset = preset
		// 已镜像时反向累加内部角度，屏幕上仍顺时针。极密集输入只合并积压的完整圈。
		if (preset === 'rotate') {
			active.goal += before.flipped ? -90 : 90
			const delta = active.goal - active.pose.angle
			if (Math.abs(delta) > 540) active.goal -= Math.sign(delta) * 360
		}
		if (fresh) pending = { timer: setTimeout(() => play(active), BACKDROP_FADE_MS) }
		else if (pending == null) play(active, captured?.time)
		if (pending != null) frame.value = cropFrame(to, active.anchor, active.pose)
	}

	/** 让松手后的画面停留片刻，编辑状态变化时跳过旧动画。 */
	function scheduleMove(action: () => void) {
		if (pending != null || frame.value != null) return
		if (instant.value) return action()
		const from = edit.value
		const timer = setTimeout(() => {
			if (pending?.timer !== timer) return
			pending = null
			if (edit.value === from) run('move', action)
		}, 200)
		pending = { timer, move: () => { if (edit.value === from) action() } }
	}

	return { preview, selectionMotion, instant, run, finish, settle, scheduleMove }
}
