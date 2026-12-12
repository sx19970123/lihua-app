import { rubber } from './damping'

// 单位质量的滑块。距离用 px，速度用 px/s；对外的时间均为 ms。
export type MagneticMaterial = {
	stiffness: number
	/** 接触恢复系数 (0, 1]，越小，卸去压缩后剩下的速度越低。 */
	restitution: number
	/** 用指向端点的恒定加速度近似短行程内的磁吸，单位 px/s²。 */
	attraction: number
	compressionRatio: number
	maxCompressionRatio: number
}

/** distance 是距端点的剩余距离，speed 是朝向端点的速度，均为非负值。 */
export function planMagneticImpact(distance: number, speed: number, thumbLength: number, travel: number, material: MagneticMaterial) {
	const { stiffness, restitution, attraction, compressionRatio, maxCompressionRatio } = material
	if (!(stiffness > 0 && attraction > 0 && restitution > 0 && restitution <= 1)) {
		throw new RangeError('磁吸模型需要正的刚度和吸附加速度，恢复系数须在 (0, 1] 内')
	}
	const impactSpeed = Math.sqrt(speed * speed + 2 * attraction * distance)
	const approach = distance > 0 ? 2 * distance / (speed + impactSpeed) : 0

	// 接触期间 x(t) = A exp(-decay*t) sin(w*t)。峰值在导数首次为零时，
	// 恢复原宽时的速度与入射速度之比为 exp(-decay*π/w)。
	const loss = -Math.log(restitution) / Math.PI
	const w = Math.sqrt(stiffness / (1 + loss * loss))
	const decay = w * loss
	const peakTime = Math.atan2(1, loss) / w
	const peakShape = Math.exp(-decay * peakTime) * Math.sin(w * peakTime)
	const unconstrainedPeak = impactSpeed * compressionRatio * peakShape / w
	const halfLimit = thumbLength * maxCompressionRatio / 2
	const maxCompression = unconstrainedPeak <= halfLimit ? unconstrainedPeak
		: halfLimit + rubber(unconstrainedPeak - halfLimit, halfLimit, 1)
	// 整条曲线等比限制幅度，峰值附近仍连续。离壁初速取自这条曲线的末端斜率。
	const amplitude = maxCompression / peakShape
	const contact = maxCompression > 0 ? Math.PI / w : 0
	const outgoing = Math.min(amplitude * w * restitution, Math.sqrt(2 * attraction * travel))
	const outward = outgoing / attraction
	const maxRebound = outgoing * outward / 2
	// 回程用三次曲线模拟吸附缓冲。峰顶的加速度接上磁吸，落位时速度恰好为零。
	const capture = Math.sqrt(3) * outward
	const durationMs = (approach + contact + outward + capture) * 1000

	function sample(elapsedMs: number) {
		if (elapsedMs >= durationMs) return { remaining: 0, compression: 0, rebound: 0, velocity: 0 }
		const t = Math.max(0, elapsedMs) / 1000
		if (t < approach) {
			return { remaining: Math.max(0, distance - t * (speed + attraction * t / 2)), compression: 0,
				rebound: 0, velocity: speed + attraction * t }
		}
		const sinceHit = t - approach
		if (sinceHit < contact) {
			const envelope = amplitude * Math.exp(-decay * sinceHit)
			const compression = envelope * Math.sin(w * sinceHit)
			return { remaining: 0, compression, rebound: 0, velocity: envelope * w * Math.cos(w * sinceHit) - decay * compression }
		}
		const flight = sinceHit - contact
		if (flight < outward) {
			return { remaining: 0, compression: 0, rebound: flight * (outgoing - attraction * flight / 2),
				velocity: attraction * flight - outgoing }
		}
		if (capture > 0) {
			const u = Math.min(1, (flight - outward) / capture)
			return { remaining: 0, compression: 0, rebound: maxRebound * (1 - u) ** 2 * (1 + 2 * u),
				velocity: 6 * maxRebound * u * (1 - u) / capture }
		}
		return { remaining: 0, compression: 0, rebound: 0, velocity: 0 }
	}

	const compressionMs = maxCompression > 0 ? peakTime * 1000 : 0
	return { approachMs: approach * 1000, compressionMs, releaseMs: contact * 1000 - compressionMs,
		reboundMs: outward * 1000, returnMs: capture * 1000, durationMs,
		maxCompression, maxRebound, reboundTravel: 2 * maxRebound, sample }
}
