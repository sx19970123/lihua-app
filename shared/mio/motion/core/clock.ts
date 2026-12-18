/** 脚本执行层共享一个帧请求。平台接管的动画不订阅这个时钟。 */
type Tick = (now: number) => void
export interface Clock {
	now(): number
	subscribe(tick: Tick): () => void
}

const ticks = new Set<Tick>()
let pending: (() => void) | null = null

function request() {
	if (pending || ticks.size === 0) return
	if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
		const id = requestAnimationFrame(flush)
		pending = () => cancelAnimationFrame(id)
	} else {
		const id = setTimeout(flush, 16)
		pending = () => clearTimeout(id)
	}
}

function flush() {
	pending = null
	const now = clock.now()
	// 本帧启动的任务已提交起点，下一帧再采样。
	try {
		for (const tick of Array.from(ticks)) {
			if (ticks.has(tick)) tick(now)
		}
	} finally {
		request()
	}
}

export const clock: Clock = {
	now: () => typeof performance !== 'undefined' && typeof performance.now === 'function'
		? performance.now() : Date.now(),
	subscribe(tick) {
		ticks.add(tick)
		request()
		return () => {
			ticks.delete(tick)
			if (!ticks.size) {
				pending?.()
				pending = null
			}
		}
	}
}
