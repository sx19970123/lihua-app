/** 单位质量的阻尼弹簧解析解。offset 相对目标，初始速度直接承接手势。 */
export function sampleSpringFrom(offset: number, speed: number, stiffness: number, damping: number) {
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
export const EDGE_RELEASE_MS = 300
const edgeDecay = 10 / (EDGE_RELEASE_MS / 1000)
export const EDGE_RELEASE_SPRING = { duration: EDGE_RELEASE_MS, stiffness: edgeDecay * edgeDecay, damping: 2 * edgeDecay } as const

/** 端点形变按视觉位移（px）和向外速度（px/s）释放。返回按已过时间（ms）取样的函数。 */
export function createEdgeRelease(offset: number, velocity: number, limit: number): (elapsedMs: number) => number {
	if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(offset)) return () => 0
	const initial = Math.min(limit, Math.max(0, offset))
	const from = initial / limit
	// 以形变上限为单位。向内限制速度，令弹簧始终在原点同侧。
	// 向外分量 v·t·exp(-decay·t) 的峰值为 v/(e·decay)，最多使用剩余空间。
	const speed = Number.isFinite(velocity) ? velocity / limit : 0
	const bounded = Math.max(-edgeDecay * from, Math.min(speed, Math.E * edgeDecay * (1 - from)))
	const sample = sampleSpringFrom(from, bounded, EDGE_RELEASE_SPRING.stiffness, EDGE_RELEASE_SPRING.damping)
	return elapsedMs => {
		if (!Number.isFinite(elapsedMs) || elapsedMs >= EDGE_RELEASE_MS) return 0
		if (elapsedMs <= 0) return initial
		return limit * Math.min(1, Math.max(0, sample(elapsedMs / 1000).offset))
	}
}
