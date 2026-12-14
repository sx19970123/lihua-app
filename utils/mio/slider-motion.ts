import { planMagneticImpact, type MagneticMaterial } from './magnetic-impact'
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

/** 单位质量的阻尼弹簧解析解。offset 相对目标，初始速度直接承接手势。 */
function sampleSpringFrom(offset: number, speed: number, stiffness: number, damping: number) {
	const decay = damping / 2
	const discriminant = stiffness - decay * decay
	const w = Math.sqrt(Math.abs(discriminant))
	const b = speed + decay * offset
	return (seconds: number) => {
		let cosine: number, sineOverW: number
		if (w < 0.00001) {
			cosine = Math.exp(-decay * seconds)
			sineOverW = seconds * cosine
		} else if (discriminant > 0) {
			const envelope = Math.exp(-decay * seconds)
			cosine = envelope * Math.cos(w * seconds)
			sineOverW = envelope * Math.sin(w * seconds) / w
		} else {
			const slow = Math.exp((-decay + w) * seconds)
			const fast = Math.exp((-decay - w) * seconds)
			cosine = (slow + fast) / 2
			sineOverW = (slow - fast) / (2 * w)
		}
		return { offset: offset * cosine + b * sineOverW,
			velocity: speed * cosine - (decay * speed + stiffness * offset) * sineOverW }
	}
}

// 临界阻尼经过十个时间常数后，最大残余形变低于上限的 0.13%。
const EDGE_RELEASE_MS = 300

/** 端点形变按视觉位移（px）和向外速度（px/s）释放。返回按已过时间（ms）取样的函数。 */
export function createEdgeRelease(offset: number, velocity: number, limit: number): (elapsedMs: number) => number {
	if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(offset)) return () => 0
	const initial = Math.min(limit, Math.max(0, offset))
	const from = initial / limit
	const decay = 10 / (EDGE_RELEASE_MS / 1000)
	// 以形变上限为单位。向内限制速度，令弹簧始终在原点同侧。
	// 向外分量 v·t·exp(-decay·t) 的峰值为 v/(e·decay)，最多使用剩余空间。
	const speed = Number.isFinite(velocity) ? velocity / limit : 0
	const bounded = Math.max(-decay * from, Math.min(speed, Math.E * decay * (1 - from)))
	const sample = sampleSpringFrom(from, bounded, decay * decay, 2 * decay)
	return elapsedMs => {
		if (!Number.isFinite(elapsedMs) || elapsedMs >= EDGE_RELEASE_MS) return 0
		if (elapsedMs <= 0) return initial
		return limit * Math.min(1, Math.max(0, sample(elapsedMs / 1000).offset))
	}
}

export function createSliderMotion(material: SliderMaterial) {
	const playback = createSliderPlayback()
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

/** 用于吸附到轨道两端的滑块。每一帧和返回的行程计划使用同一公式。 */
export function createMagneticSliderMotion(material: MagneticMaterial) {
	const playback = createSliderPlayback()
	function run(input: { from: number, edge: -1 | 1, speed: number, travel: number, thumbLength: number },
		update: (frame: SliderFrame) => void, done?: () => void) {
		const edge = input.edge
		const target = edge > 0 ? input.travel : 0
		const distance = Math.abs(target - input.from)
		const plan = planMagneticImpact(distance, input.speed, input.thumbLength, input.travel, material)
		playback.play(elapsed => {
			const { remaining, compression, rebound, velocity } = plan.sample(elapsed)
			const position = target - edge * (remaining + rebound)
			update({ position, raw: position + edge * compression, velocity: edge * velocity,
				compression, rebound, edge: remaining > 0 ? 0 : edge })
			return elapsed >= plan.durationMs
		}, done)
		return plan
	}
	return { run, cancel: playback.cancel }
}
