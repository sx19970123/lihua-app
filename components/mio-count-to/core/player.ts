import { computed, nextTick, shallowRef, type Ref } from 'vue'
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

/** 从预挂载到结束只保留一段播放。接续和清理都属于这一段。 */
type Run = {
	handle?: Playback
	capture?: (handle: Playback) => void
	reset?: () => void
}

/** 首次改值才创建 Motion，静态展示不订阅时钟。 */
export function createNumberPlayer(create: () => Motion, rate: () => MotionFrameRate | undefined,
	style: Readonly<Ref<Typography>>, columns: Ref<Column[]>, prefix: string, done: () => void) {
	const nodes = shallowRef<UniElement[]>([])
	const active = shallowRef<Run>()
	const playing = computed(() => active.value != null)
	let fx: Motion | undefined

	/** 先让旧回调失效，再按需取回当前姿态，最后清除节点位移。 */
	function release(capture = false) {
		const run = active.value
		if (!run) return
		active.value = undefined
		if (capture && run.handle) run.capture?.(run.handle)
		run.reset?.()
		return run.handle
	}

	/** 只有新值接管才保留中间帧。 */
	function cancel(capture = false) {
		release(capture)?.cancel()
	}

	/** 节点准备和播放回调共用同一身份。同步完成或回退也只结算一次。 */
	function play(start: (motion: Motion, options: PlaybackOptions, run: Run) => Playback, prepare?: Column[]) {
		const run: Run = {}
		active.value = run
		// 仅当前段可以通知组件落位。
		function complete() {
			if (active.value !== run) return
			release()
			done()
		}
		// 节点挂载期间可能已换值、隐藏或卸载。
		function launch() {
			if (active.value !== run) return
			try {
				run.handle = start(fx ??= create(), {
					frameRate: rate(), onComplete: complete, onCancel: complete, onError: complete
				}, run)
				if (run.handle.state !== 'running') complete()
			} catch {
				complete()
			}
		}
		if (!prepare) return launch()
		columns.value = prepare
		nextTick(launch)
	}

	/** 首帧前被接管时用 pause 补采一次，之后从已显示的画面接续。 */
	function progress(motion: Motion, run: Run, sample: (progress: number) => void) {
		run.capture = handle => handle.pause()
		return motion.effect(0, p => {
			if (p <= 0 || p >= 1) return
			run.capture = undefined
			sample(p)
		})
	}

	/** 十步以内的整数最早换字也在 16ms 之后。更密的变化和小数沿用逐帧插值。 */
	function count(from: number, to: number, whole: boolean, sample: (value: number) => void) {
		// 间歇换字被打断时也要沿原曲线插值。
		const interpolate = (p: number) => sample(from * (1 - p) + to * p)
		play((motion, options, run) => {
			if (whole && Number.isSafeInteger(from) && Number.isSafeInteger(to) && Math.abs(to - from) <= 10) {
				run.capture = handle => interpolate(1 - (1 - handle.time / handle.duration) ** 3)
				return integerSteps(motion, options, from, to, sample)
			}
			return motion.to(progress(motion, run, interpolate), {
				...options, value: 1, duration: countToDuration('count'), ease: 'outCubic'
			})
		})
	}

	/** 等宽换字优先整组交给 App。需要同步布局或不支持节点动画时只开一条进度轨道。 */
	function roll(plan: RollPlan) {
		let prepare: Column[] | undefined
		// #ifdef APP
		if (!plan.resize && plan.tracks.length > 0 && nodes.value?.length > 0 &&
			plan.tracks.length * planes.length <= MAX_NODES) {
			prepare = plan.sample(0, true)
		}
		// #endif
		play((motion, options, run) => {
			// #ifdef APP
			if (prepare) {
				const native = playNodes(motion, nodes.value ?? [], prefix, style.value, plan, options)
				if (native) {
					run.capture = handle => { columns.value = plan.sample(handle.time / handle.duration) }
					return native
				}
			}
			// #endif
			// #ifdef APP-ANDROID
			const following = plan.rapid && !plan.atRest ? followDigits(nodes.value, prefix) : undefined
			run.reset = following?.reset
			// #endif
			const cursor = progress(motion, run, p => {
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
		}, prepare)
	}

	/** 释放当前任务以及实例持有的 Motion 资源。 */
	function dispose() {
		cancel()
		fx?.dispose()
	}

	return { nodes, playing, count, roll, cancel, dispose }
}
