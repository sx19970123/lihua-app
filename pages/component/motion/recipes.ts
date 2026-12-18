import { appendTransition } from '@/components/mio-motion-transition/presets'
import { iconTrajectory, restingPose, type IconPose } from '@/shared/mio/icon-motion/trajectory'
import { particlePaths } from '@/shared/mio/icon-motion/particles'
import type { Keyframe, Motion, PlaybackOptions } from '@/shared/mio/motion/index'
import type { MotionSample } from './scenes'

type Sample<T> = Extract<MotionSample, { id: T }>

/** 与显隐组件共用轨迹，保留调试页的变速和播放控制。 */
export function transition(api: Motion, node: UniElement, sample: Sample<'transition'>,
	speed: number, options: PlaybackOptions, fresh: boolean) {
	const line = api.timeline(options)
	appendTransition(line, node, sample.preset, sample.show, fresh, 0, speed)
	return line.play()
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

/** 整段文字只占一个目标。光条的底色不动，移动的是它的透明度遮罩。 */
export function sweep(api: Motion, label: UniElement, bar: UniElement | null,
	palette: { base: string, glint: string, primary: string, primaryText: string }, surface?: UniElement) {
	const { base, glint } = palette
	const travel = { position: -.25, width: .5 }
	const end = { position: 1.25 }
	const text = api.gradient(label, { ...travel, clip: 'text', surface, colors: [base, glint, base] }, end)
	if (!text.active) return text.reason ?? '文字图层不可用'
	if (!bar) return [text]
	const fill = api.gradient(bar, { colors: [palette.primaryText, palette.primary, palette.primaryText] })
	const mask = api.mask(bar, { ...travel, colors: ['#0000', '#000f', '#0000'] }, end)
	if (fill.active && mask.active) return [text, mask]
	api.dispose()
	return fill.reason ?? mask.reason ?? '遮罩图层不可用'
}
