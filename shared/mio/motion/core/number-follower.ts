import { clock } from './clock'
import { effect } from './properties'

// 给下一次输入预留一帧，连续移动至少两帧，末段留出 20–64ms 减速。
const FRAME_MS = 16
const MIN_BRAKE_MS = 20
const MAX_BRAKE_MS = 64

interface FollowOptions {
	/** 单次移动走完全程所需的数值跨度。 */
	span: number
	/** 短距离起步时间和最后一次改值后的最长落位时间，单位 ms。 */
	minDuration: number
	maxDuration: number
}

/** 连续改目标的数值轨道。每次改值只更新速度和终点，同一帧内的多个目标共用一次采样。 */
export function createNumberFollower(initial: number, write: (value: number) => void, options: FollowOptions) {
	const { span, minDuration, maxDuration } = options
	if (!(span > 0 && minDuration > 0 && maxDuration >= minDuration) ||
		![span, minDuration, maxDuration].every(Number.isFinite)) throw new RangeError('请提供有效的追随跨度和时长')
	const output = effect(initial, write)
	let unsubscribe: (() => void) | undefined
	let lastFrame = 0
	let lastReport = 0
	let lastDelta = 0
	let velocity = 0
	let start = 0
	let from = initial
	let target = initial
	let entry = 0
	let speed = 0
	let follow = 0
	let brake = 0

	/** 自然落位保留上报间隔，短行程结束后仍可识别同向的连续输入。 */
	function stop() {
		unsubscribe?.()
		unsubscribe = undefined
		velocity = 0
	}

	/** 取消时清除方向，下一次移动从静止起步。 */
	function cancel() {
		stop()
		lastDelta = 0
	}

	/** 同步写入当前值并丢弃在途目标。 */
	function set(value: number) {
		if (!Number.isFinite(value)) throw new RangeError('数值须为有限数')
		cancel()
		if (value !== output.value) output.write(value)
	}

	/** 前段匀变速到接续速度，末段减速至零。按时间积分，帧间隔不会改变路程。 */
	function draw(now: number) {
		const elapsed = now - start
		lastFrame = now
		if (elapsed <= 0) return
		let value = target
		if (elapsed >= follow + brake) {
			stop()
		} else if (elapsed < follow) {
			velocity = entry + (speed - entry) * elapsed / follow
			value = from + (entry + velocity) * elapsed / 2
		} else {
			const remaining = follow + brake - elapsed
			velocity = speed * remaining / brake
			value = target - velocity * remaining / 2
		}
		try { output.write(value) } catch (error) {
			cancel()
			throw error
		}
	}

	/** 从上次实际显示的位置接续。反向清除惯性，同向给下一次输入留一帧余量。 */
	function to(value: number) {
		if (!Number.isFinite(value)) throw new RangeError('数值须为有限数')
		if (value === output.value) return cancel()
		const now = clock.now()
		from = output.value
		target = value
		const distance = target - from
		if (!Number.isFinite(2 * distance)) return set(value)
		const interval = now - lastReport
		const sameDirection = distance * lastDelta > 0
		if (!sameDirection) velocity = 0
		follow = sameDirection && interval >= 0 && interval <= maxDuration
			? Math.max(0, Math.min(maxDuration - MIN_BRAKE_MS, Math.max(2 * FRAME_MS, interval + FRAME_MS))) : 0
		// 限制初速，保证两段速度曲线的面积等于剩余路程且不越过目标。
		entry = follow > 0 && Math.abs(velocity * follow) > Math.abs(distance) ? distance / follow : velocity
		brake = follow ? Math.min(MAX_BRAKE_MS, maxDuration - follow)
			: minDuration + (maxDuration - minDuration) * Math.sqrt(Math.min(1, Math.abs(distance) / span))
		speed = (2 * distance - entry * follow) / (follow + brake)
		lastDelta = distance
		lastReport = now
		start = unsubscribe ? lastFrame : now
		if (!unsubscribe) {
			lastFrame = now
			unsubscribe = clock.subscribe(draw)
		}
	}

	return { to, set, cancel }
}
