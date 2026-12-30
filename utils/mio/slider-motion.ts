import { sampleSpringFrom } from '@/shared/mio/motion/gesture/elastic'
import { rubber } from './damping'

export type SliderFrame = {
	/** 未裁剪的物理位置和速度，供手势接管或中途改向使用（px、px/s）。 */
	raw: number
	velocity: number
	position: number
	compression: number
	rebound: number
	/** 0 表示自由滑行，-1 / 1 分别是起点和终点。 */
	edge: number
}

type SliderMaterial = {
	stiffness: number
	damping: number
	compressionRatio: number
	maxCompressionRatio: number
}

/** 从 from 沿滑道运行 distance（有符号 px），velocity 是松手速度（px/s）。 */
type SliderRun = { from: number, distance: number, velocity: number, travel: number, thumbLength: number }

// 物理轨迹按实际经过时间取样。App/Web 跟随显示刷新，其余平台沿用定时器。
export function createSliderPlayback() {
	let revision = 0
	let cancelFrame: (() => void) | null = null
	function cancel() {
		revision++
		cancelFrame?.()
		cancelFrame = null
	}
	function play(render: (elapsedMs: number) => boolean, done?: () => void) {
		cancel()
		const turn = revision
		const start = Date.now()
		function tick() {
			if (turn !== revision) return
			cancelFrame = null
			const finished = render(Math.max(0, Date.now() - start))
			if (turn !== revision) return
			if (finished) { done?.(); return }
			// #ifdef APP || WEB
			if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
				const id = requestAnimationFrame(tick)
				cancelFrame = () => cancelAnimationFrame(id)
				return
			}
			// #endif
			const timer = setTimeout(tick, 16)
			cancelFrame = () => clearTimeout(timer)
		}
		tick()
	}
	return { play, cancel }
}

/** 弹簧和边界投影共用同一套参数，调用方可指定逐帧采样的播放器。 */
export function createSliderMotion(material: SliderMaterial, playback = createSliderPlayback()) {
	function project(raw: number, travel: number, thumbLength: number, velocity = 0): SliderFrame {
		const position = Math.max(0, Math.min(travel, raw))
		const over = raw - position
		const amount = Math.abs(over) * material.compressionRatio
		const halfLimit = thumbLength * material.maxCompressionRatio / 2
		// 小形变线性跟手，大形变逐渐变硬；两段在交界处的斜率相同。
		const compression = amount <= halfLimit ? amount : halfLimit + rubber(amount - halfLimit, halfLimit, 1)
		return { raw, velocity, position, edge: Math.sign(over), rebound: 0, compression }
	}
	function run(input: SliderRun, update: (frame: SliderFrame) => void, done?: () => void) {
		const { from, distance, velocity, travel, thumbLength } = input
		const target = distance === travel - from ? travel : Math.max(0, Math.min(travel, from + distance))
		const edge = target <= 0 ? -1 : target >= travel ? 1 : 0
		const sample = sampleSpringFrom(from - target, Math.max(-2000, Math.min(2000, velocity)), material.stiffness, material.damping)
		let contacted = false
		playback.play(ms => {
			const state = sample(ms / 1000)
			// 由剩余弹性势能和动能算出以后还能走多远，避免经过目标时提前截停。
			const settled = state.offset ** 2 + state.velocity ** 2 / material.stiffness <= 0.5 ** 2
			const frame = project(settled ? target : target + state.offset, travel, thumbLength, settled ? 0 : state.velocity)
			if (edge !== 0 && frame.edge === edge) {
				contacted = true
			} else if (contacted && frame.edge === 0) {
				frame.edge = edge
				frame.rebound = Math.abs(target - frame.position)
			}
			update(frame)
			return settled
		}, done)
	}
	return { project, run, cancel: playback.cancel }
}
