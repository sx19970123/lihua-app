/** 脚本执行层共享一个帧请求。平台接管的动画不订阅这个时钟。 */
type Tick = (now: number) => void
export interface Clock {
	now(): number
	subscribe(tick: Tick): () => void
	wake?(ms: number, tick: Tick): () => void
}

// 短于一帧的等待继续跟随原时钟，避免频繁切换定时器。
export const MIN_SLEEP = 16

const ticks = new Set<Tick>()
let batch: Tick[] | null = null
let pending: (() => void) | null = null
let dispatch: (() => void) | null = null

function request() {
	if (pending || ticks.size === 0) return
	// 连续播放复用同一个回调。最后一个订阅撤销后，已入队的旧帧不能接管新一轮。
	if (!dispatch) {
		const run = () => { if (dispatch === run) flush() }
		dispatch = run
	}
	if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
		const id = requestAnimationFrame(dispatch)
		pending = () => cancelAnimationFrame(id)
	} else {
		const id = setTimeout(dispatch, 16)
		pending = () => clearTimeout(id)
	}
}

function flush() {
	pending = null
	const now = clock.now()
	// 本帧启动的任务已提交起点，下一帧再采样。先让同帧的其他实例推进，再上报首个异常。
	let failure: { cause: unknown } | undefined
	// 只有订阅集合变化时才重建快照，不在每个显示帧分配数组。
	const current = batch ??= Array.from(ticks)
	for (const tick of current) {
		if (!ticks.has(tick)) continue
		try { tick(now) } catch (cause) {
			ticks.delete(tick)
			batch = null
			failure ??= { cause }
		}
	}
	request()
	if (failure) throw failure.cause
}

export const clock: Clock = {
	now: () => typeof performance !== 'undefined' && typeof performance.now === 'function'
		? performance.now() : Date.now(),
	wake(ms, tick) {
		// 超过宿主定时器上限时分段等待，每次唤醒按绝对时间重新定位。
		const id = setTimeout(() => tick(clock.now()), Math.min(2147483647, Math.ceil(ms)))
		return () => clearTimeout(id)
	},
	subscribe(callback) {
		// 每轮订阅有独立身份。旧回调抛错或取消不能误删它刚注册的新一轮。
		const tick: Tick = now => callback(now)
		ticks.add(tick)
		batch = null
		try { request() } catch (cause) {
			ticks.delete(tick)
			throw cause
		}
		return () => {
			if (!ticks.delete(tick)) return
			batch = null
			if (!ticks.size) {
				dispatch = null
				pending?.()
				pending = null
			}
		}
	}
}
