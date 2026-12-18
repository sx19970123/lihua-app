import { createMotionEngine } from './engine'
import type { Ease, Playback } from '../types'

// 数值效果需要把每个采样交给调用方，所有轨道共用 Motion 的帧时钟与中断机制。
const fx = createMotionEngine()

/** 一条可被新动作接管的数值轨道。按时间采样的物理模型也由同一条时间线播放。 */
export function createNumberTrack() {
	let job: Playback | null = null
	let revision = 0

	function cancel() {
		revision++
		job?.cancel()
		job = null
	}

	function tween(from: number, to: number, duration: number, write: (value: number) => void,
		ease: Ease = 'linear', done?: () => void) {
		cancel()
		const turn = revision
		if (duration <= 0 || from === to) {
			write(to)
			if (turn === revision) done?.()
			return
		}
		// 首帧同步交接。写入和完成通知都可能在返回句柄前启动下一段。
		write(from)
		if (turn !== revision) return
		const target = fx.effect(from, write)
		const next = fx.to(target, { value: to, duration, ease, onComplete() {
			if (turn !== revision) return
			job = null
			done?.()
		} })
		if (turn === revision && next.state === 'running') job = next
		else next.cancel()
	}

	function play(duration: number, sample: (elapsed: number) => void, done?: () => void) {
		tween(0, duration, duration, sample, 'linear', done)
	}

	/** 短按可能落在两帧之间，按当前时间补采后再把位置交给松手动画。 */
	function capture() {
		const current = job
		if (!current) return
		current.pause()
		if (current === job) cancel()
	}

	return { tween, play, capture, cancel }
}
