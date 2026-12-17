import { transitionEnterMs, transitionLeaveMs } from '@/components/mio-transition/presets'
import { iconTrajectory, restingPose, type IconPose } from '@/shared/mio/icon-motion/trajectory'
import { particlePaths } from '@/shared/mio/icon-motion/particles'
import type { Keyframe, Motion, PlaybackOptions } from '@/shared/mio/motion/index'
import type { MotionSample } from './scenes'

type Sample<T> = Extract<MotionSample, { id: T }>

/** 与 Transition 的两条曲线分别对照。快速折返时使用 Motion 保存的在途值。 */
export function transition(api: Motion, node: UniElement, sample: Sample<'transition'>,
	speed: number, options: PlaybackOptions) {
	const { show, preset } = sample
	const duration = (show ? transitionEnterMs : transitionLeaveMs)[preset] / speed
	if (preset === 'fade') {
		return api.to(node, { opacity: show ? 1 : 0, duration, ease: show ? 'ease-out' : 'ease-in', ...options })
	}
	return api.timeline(options)
		.to(node, { opacity: show ? 1 : 0, duration, ease: show ? [.33, 1, .67, 1] : [.33, .67, .67, 1] }, 0)
		.to(node, { scale: show ? 1 : 1.01, duration: show ? duration : 120 / speed,
			ease: show ? [.33, .9, .6, 1] : 'ease-out' }, 0)
		.play()
}

/** 已知轨迹只在启动前取样，播放时不再由页面计算姿态或控制接力时间。 */
export function sequence(api: Motion, stars: UniElement[], sparks: UniElement[], sample: Sample<'sequence'>,
	speed: number, options: PlaybackOptions, poses: IconPose[]) {
	const line = api.timeline(options)
	const paths = stars.map((node, index) => {
		const last = index === stars.length - 1
		const delay = index * sample.stagger
		const path = iconTrajectory({ kind: last ? 'pop' : 'cross', delay }, poses[index] ?? restingPose, false)
		const count = Math.ceil(path.end * .06)
		const frames = Array.from({ length: count + 1 }, (_, i): Keyframe => {
			const [x, y, rotate, scaleX, scaleY] = path.sample(i * path.end / count)
			return { x, y, rotate, scaleX, scaleY }
		})
		line.keyframes(node, frames, { duration: path.end / speed, ease: 'linear' }, 0)
		return path
	})
	const delay = sample.stagger * (stars.length - 1)
	const rays = particlePaths({ kind: 'pop', particles: sample.particles }, delay, 28)
	sparks.forEach((node, index) => {
		const ray = rays[index]
		line.keyframes(node, [
			{ x: 0, y: 0, scale: .01, rotate: 0, opacity: 0 },
			{ x: ray.x * .55, y: ray.y * .55, scale: ray.zoom * 1.1, rotate: ray.turn * 34, opacity: 1, offset: .23 },
			{ x: ray.x * .92, y: ray.y * .92 + 4, scale: ray.zoom * .7, rotate: ray.turn * 70, opacity: .85, offset: .6 },
			{ x: ray.x, y: ray.y + ray.ratio * 19, scale: .01, rotate: ray.turn * 115, opacity: 0 }
		], { ease: 'linear', duration: ray.duration / speed }, ray.start / speed)
	})
	return { handle: line.play(), posesAt: (ms: number) => paths.map(path => path.sample(ms * speed)) }
}
