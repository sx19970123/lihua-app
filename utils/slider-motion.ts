import { createSpringControl } from './spring'
import { planMagneticImpact, type MagneticMaterial } from './magnetic-impact'

export type SliderFrame = {
	/** 未裁剪的物理位置，用于手势接管。其余距离也都以 px 计。 */
	raw: number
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

export function createSliderMotion(material: SliderMaterial) {
	const spring = createSpringControl(material.stiffness, material.damping)
	// 拖动和弹簧使用同一边界：前缘贴壁，越界的位移转为压缩。
	function project(raw: number, travel: number, thumbLength: number): SliderFrame {
		const position = Math.max(0, Math.min(travel, raw))
		const over = raw - position
		const limit = thumbLength * material.maxCompressionRatio
		const amount = Math.abs(over) * material.compressionRatio
		const compression = Math.min(amount, limit)
		return { raw, position, edge: Math.sign(over), rebound: 0, compression }
	}
	function run(input: SliderRun, update: (frame: SliderFrame) => void, done?: () => void) {
		const { from, distance, velocity, travel, thumbLength } = input
		const target = distance === travel - from ? travel : Math.max(0, Math.min(travel, from + distance))
		const edge = target <= 0 ? -1 : target >= travel ? 1 : 0
		let contacted = false
		spring.run(from, target, velocity, raw => {
			const frame = project(raw, travel, thumbLength)
			if (edge !== 0 && frame.edge === edge) {
				contacted = true
			} else if (contacted && frame.edge === 0) {
				// 弹簧先释放完压缩量，之后向轨道内运动的部分才是回弹。
				frame.edge = edge
				frame.rebound = Math.abs(target - raw)
				frame.position = target - edge * frame.rebound
			}
			update(frame)
		}, done)
	}
	return { project, run, cancel: spring.cancel }
}

/** 用于吸附到轨道两端的滑块。返回行程计划，每帧画面按同一计划的实际经过时间取样。 */
export function createMagneticSliderMotion(material: MagneticMaterial) {
	let timer: ReturnType<typeof setTimeout> | null = null
	let revision = 0
	function cancel() {
		revision++
		if (timer != null) clearTimeout(timer)
		timer = null
	}
	function run(input: { from: number, edge: -1 | 1, speed: number, travel: number, thumbLength: number },
		update: (frame: SliderFrame) => void, done?: () => void) {
		cancel()
		const turn = revision
		const edge = input.edge
		const target = edge > 0 ? input.travel : 0
		const distance = Math.abs(target - input.from)
		const plan = planMagneticImpact(distance, input.speed, input.thumbLength, input.travel, material)
		const start = Date.now()
		function tick() {
			if (turn !== revision) return
			const elapsed = Date.now() - start
			const { remaining, compression, rebound } = plan.sample(elapsed)
			const position = target - edge * (remaining + rebound)
			update({ position, raw: position + edge * compression, compression, rebound, edge: remaining > 0 ? 0 : edge })
			if (turn !== revision) return
			if (elapsed < plan.durationMs) {
				timer = setTimeout(tick, Math.min(16, Math.ceil(plan.durationMs - elapsed)))
			} else {
				timer = null
				done?.()
			}
		}
		tick()
		return plan
	}
	return { run, cancel }
}
