import { nextTick, shallowRef, type Ref } from 'vue'
import type { Motion, MotionFrameRate, Playback, PlaybackOptions } from '@/shared/mio/motion/index'
import type { numberStyle } from '@/shared/mio/number-style'
import type { MioCountToProps } from '../types'
import { ROLL_END, type Path } from './trajectory'
import type { Column, RollPlan } from './roll'
// #ifdef APP
import { project, type Plane } from './layout'
// #endif
// #ifdef APP-ANDROID
import { followDigits } from './platform/android'
// #endif

/** 数字动效和调试页对照使用相同的内置时长（毫秒）。 */
export function countToDuration(mode: MioCountToProps['mode']) {
	return mode === 'roll' ? 200 : 1000
}

type Typography = ReturnType<typeof numberStyle>

/** 小幅整数变化只需在四舍五入的边界换字。反解 outCubic，保留整段的完成时间。 */
function integerSteps(motion: Motion, options: PlaybackOptions, from: number, to: number, sample: (value: number) => void) {
	const cursor = motion.effect(from, value => { if (value !== from) sample(value) })
	const line = motion.timeline(options)
	const duration = countToDuration('count')
	const steps = Math.abs(to - from), direction = Math.sign(to - from)
	for (let i = 1; i <= steps; i++) {
		const value = from + i * direction
		const at = duration * (1 - Math.cbrt(1 - (i - .5) / steps))
		// 绝对值减小时，恰好半格仍显示原数字，越过边界后才换字。
		line.set(cursor, { value }, value * direction <= 0 ? at * (1 + Number.EPSILON) : at)
	}
	return line.set(cursor, { value: to }, duration).play()
}

// #ifdef APP
// 按实际节点数限制一次原生提交。单次滚动才需要准备三种清晰度。
const MAX_NODES = 32
const planes: Plane[] = ['main', 'soft', 'deep']

/** 跳过不可见的层，透明区间只保留边界。 */
function nodeFrames(path: Path, style: Typography, plane: Plane) {
	const frames = path.frames.map(p => ({ offset: p.offset, ...project(p, style, plane) }))
	if (!frames.some(f => f.opacity > 0)) return
	return frames.filter((f, i) => i === 0 || i === frames.length - 1 ||
		f.opacity > 0 || frames[i - 1].opacity > 0 || frames[i + 1].opacity > 0)
}

/** 模板 ref 的顺序不保证与字位一致。只给参与滚动的数位提交变换和透明度。 */
function playNodes(fx: Motion, nodes: UniElement[], prefix: string, style: Typography, plan: RollPlan, options: PlaybackOptions) {
	const elements = new Map(nodes.map(node => [node.getAttribute?.('id'), node]))
	const line = fx.timeline(options)
	for (const { key, path } of plan.tracks) {
		const id = prefix + key + '-' + path.char
		for (const plane of planes) {
			const frames = nodeFrames(path, style, plane)
			if (!frames) continue
			const node = elements.get(plane === 'main' ? id : id + '-' + plane)
			if (!node?.style?.setProperty || node.isConnected === false) return
			line.keyframes(node, frames, { duration: countToDuration('roll'), ease: 'linear' }, 0)
		}
	}
	return line.play()
}
// #endif

/** 每个实例只持有当前的一段播放。首次改值才创建 Motion，静态展示不订阅时钟。 */
export function createNumberPlayer(create: () => Motion, rate: () => MotionFrameRate | undefined,
	style: Readonly<Ref<Typography>>, columns: Ref<Column[]>, prefix: string) {
	const nodes = shallowRef<UniElement[]>([])
	let fx: Motion | undefined
	let job: Playback | undefined
	let restore: ((progress: number) => void) | undefined
	let sampled = false
	let revision = 0
	// #ifdef APP-ANDROID
	let following: ReturnType<typeof followDigits>
	// #endif

	/** 已经写进节点的位移要在中断或落位时收回，避免静止模板跳过同值更新。 */
	function release() {
		// #ifdef APP-ANDROID
		following?.reset()
		following = undefined
		// #endif
		restore = undefined
		job = undefined
	}

	/** 节点动画和间歇计数在交接时按时间还原出发姿态。 */
	function cancel(capture = false) {
		revision++
		if (capture && job) {
			if (restore) restore(job.time / job.duration)
			// 两次输入可能短于一帧。此时先补采旧轨道，否则连续取消首帧会让画面停在起点。
			else if (!sampled) job.pause()
		}
		const previous = job
		release()
		previous?.cancel()
	}

	/** 成功、失败或回退都只允许当前任务完成一次。 */
	function play(start: (fx: Motion, options: PlaybackOptions) => Playback, done: () => void) {
		const token = ++revision
		sampled = false
		function complete() {
			if (token !== revision) return
			revision++
			release()
			done()
		}
		try {
			const handle = start(fx ??= create(), {
				frameRate: rate(), onComplete: complete, onCancel: complete, onError: complete
			})
			if (token !== revision) return
			if (handle.state === 'running') job = handle
			else complete()
		} catch {
			complete()
		}
	}

	/** 起点已在画面中，终点由完成回调按原值渲染。 */
	function progress(motion: Motion, sample: (progress: number) => void) {
		return motion.effect(0, p => {
			if (p <= 0 || p >= 1) return
			sampled = true
			sample(p)
		})
	}

	/** 十步以内的整数最早换字也在 16ms 之后。更密的变化和小数沿用逐帧插值。 */
	function count(from: number, to: number, whole: boolean, sample: (value: number) => void, done: () => void) {
		const interpolate = (p: number) => sample(from * (1 - p) + to * p)
		play((motion, options) => {
			if (whole && Number.isSafeInteger(from) && Number.isSafeInteger(to) && Math.abs(to - from) <= 10) {
				restore = t => interpolate(1 - (1 - t) ** 3)
				return integerSteps(motion, options, from, to, sample)
			}
			return motion.to(progress(motion, interpolate), {
				...options, value: 1, duration: countToDuration('count'), ease: 'outCubic'
			})
		}, done)
	}

	/** 等宽换字优先整组交给 App。需要同步布局或不支持节点动画时只开一条进度轨道。 */
	async function roll(plan: RollPlan, done: () => void) {
		// #ifdef APP
		const prepared = !plan.resize && plan.tracks.length > 0 && nodes.value?.length > 0 &&
			plan.tracks.length * planes.length <= MAX_NODES
		if (prepared) {
			const token = revision
			columns.value = plan.sample(0, true)
			await nextTick()
			if (token !== revision) return
		}
		// #endif
		play((motion, options) => {
			// #ifdef APP
			if (prepared) {
				const native = playNodes(motion, nodes.value ?? [], prefix, style.value, plan, options)
				if (native) {
					if (native.state === 'running') restore = p => { columns.value = plan.sample(p) }
					return native
				}
			}
			// #endif
			// #ifdef APP-ANDROID
			if (plan.rapid && !plan.atRest) following = followDigits(nodes.value, prefix)
			// #endif
			const cursor = progress(motion, p => {
				const frame = plan.sample(p)
				columns.value = frame
				// #ifdef APP-ANDROID
				following?.write(frame, style.value.height)
				// #endif
			})
			const duration = countToDuration('roll')
			if (plan.atRest) return motion.timeline(options).set(cursor, { value: 1 }, duration).play()
			if (!plan.rapid) return motion.to(cursor, { ...options, value: 1, duration, ease: 'linear' })
			// 单节点换字时只在移动期间取样。剩余时间释放帧订阅，仍按原时长合并完成事件。
			return motion.timeline(options)
				.to(cursor, { value: ROLL_END, duration: duration * ROLL_END, ease: 'linear' })
				.set(cursor, { value: 1 }, duration)
				.play()
		}, done)
	}

	/** 释放当前任务以及实例持有的 Motion 资源。 */
	function dispose() {
		cancel()
		fx?.dispose()
	}

	return { nodes, count, roll, cancel, dispose }
}
