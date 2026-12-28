import type { Clock } from '../core/clock'
import { stationary, type SceneEvent, type SceneFrame, type SceneSession, type SceneTrack } from './scene-plan'
import type { SceneClock, Source } from './value-source'
import type { MotionFrameStats } from '../types'

/** 原生时钟只在命令、越界、到站与显式读取时校准。常规显示帧完全留在平台。 */
export function sceneSession(clock: Clock, sources: Source[], validEvents: (events: SceneEvent[]) => boolean, render: (now: number) => void,
	crossed: (events: SceneEvent[]) => void, rejected: (reason: string) => void, fail: (reason: string) => void,
	follow?: number, aligned?: () => void) {
	let session: SceneSession | null = null
	let generation = 0
	let tracks: SceneTrack[] = []
	const owners: (number | undefined)[] = []
	let moving = false
	let frameStats: MotionFrameStats | null = null

	function valid(frame: SceneFrame | null): frame is SceneFrame {
		return !!frame && frame.revision === generation &&
			(follow == null || Number.isFinite(frame.followPosition)) &&
			Array.isArray(frame.positions) && frame.positions.length === sources.length &&
			frame.positions.every((t, i) => Number.isFinite(t) && t >= 0 && t <= (tracks[i]?.duration ?? 0)) &&
			validEvents(frame.events)
	}

	function align(frame: SceneFrame, now: number) {
		if (follow != null) sources[follow].current = frame.followPosition!
		for (let i = 0; i < sources.length; i++) {
			// 换目标时旧任务的取消回调可以同步读取快照，回传的位置只属于已提交的那轮任务。
			const job = sources[i].job
			if (tracks[i]?.direction && job && job.id === owners[i]) job.align(frame.positions[i], now)
		}
		if (!frame.error) aligned?.()
	}

	function read(now: number, presentation = false) {
		if (!session) return null
		try {
			const frame = session.read(presentation)
			if (valid(frame) && !frame.error) {
				align(frame, now)
				return frame
			}
		} catch { /* 插件失效时保留本地轨迹 */ }
		return null
	}

	/** 挂载时跟手坐标可能已经跨档，轨道也可能刚到站，不能再等下一次平台回调。 */
	function start(now: number) {
		if (follow != null) {
			const first = read(now)
			if (!first) throw new Error('无法读取跟手起点')
			crossed(first.events)
		}
		settle(now)
	}

	// 按入队顺序结算，同一命令的多次跨档通知可复用任务快照。重入时新命令另建快照。
	type Job = NonNullable<Source['job']>
	let order: Job[] | null = null
	function orderedJobs() {
		if (order) return order
		const list: Job[] = []
		for (const source of sources) if (source.job) list.push(source.job)
		if (list.length > 1) list.sort((a, b) => a.id - b.id)
		return order = list
	}

	/** 同帧到站的输入逐一交还写入权，避免一个完成回调抛错后其他输入永久处于播放中。 */
	function settle(now: number, jobs = orderedJobs()) {
		let failure: { cause: unknown } | undefined
		let running = 0
		for (const job of jobs) {
			try { job.settle(now) } catch (cause) { failure ??= { cause } }
			if (job.handle.state === 'running') running++
		}
		// 所有轨道到站后下一条命令无需读回。回调中已换批时，不能复位新批次。
		if (order === jobs) {
			if (!running) moving = false
			if (running !== jobs.length) order = null
		}
		if (failure) throw failure.cause
	}

	function detach() {
		const previous = session
		if (!previous) return
		session = null
		frameStats = null
		tracks = []
		owners.length = 0
		order = null
		generation++
		try { previous.dispose() } catch { /* 宿主可能已经释放 */ }
		for (const source of sources) source.peer = null
		for (const job of orderedJobs()) job.route()
		order = null
	}

	const peer: SceneClock = {
		follow: follow == null ? undefined : sources[follow],
		get path() { return session?.path ?? 'ios' },
		get origin() { return peer.path === 'web' ? 'web-animation' : 'native-frame' },
		inspect: now => !!read(now),
		refresh(now) {
			// 静止的普通输入与本地一致。原生跟手可独立于脚本前进，仍须读回。
			if (!moving && follow == null) return
			if (!read(now)) peer.fallback(peer.path === 'web' ? '无法读取浏览器联动进度' : '无法读取原生联动进度')
		},
		submit: render,
		fallback(reason) {
			if (!session) return
			detach()
			rejected(reason)
		}
	}

	function update(now: number): string | null {
		if (!session) return null
		frameStats = null
		try {
			order = null
			moving = false
			const next: SceneTrack[] = []
			for (let i = 0; i < sources.length; i++) {
				const { job, current } = sources[i]
				owners[i] = job?.id
				const last = tracks[i]
				const track = job ? job.pack(now)
					: last?.direction === 0 && last.value === current ? last : stationary(current)
				if (track.direction) moving = true
				next.push(track)
			}
			tracks = next
			if (session.update(++generation, tracks)) return null
		} catch (error) {
			detach()
			return '平台联动转回通用时钟 · ' + String(error)
		}
		detach()
		return '平台联动未接受轨道，转回通用时钟'
	}

	function receive(frame: SceneFrame) {
		if (!session || (frame && frame.revision >= 0 && frame.revision !== generation)) return
		if (!valid(frame)) return peer.fallback(peer.path === 'web' ? '无效的浏览器联动通知' : '无效的原生联动通知')
		const now = clock.now()
		align(frame, now)
		if (frame.error) return fail(frame.error)
		if (frame.fallback) return peer.fallback(frame.fallback)
		const stats = frame.frameStats
		if (stats && Number.isSafeInteger(stats.intervals) && stats.intervals > 0 &&
			Number.isFinite(stats.elapsedMs) && Number.isFinite(stats.longestMs) &&
			stats.longestMs > 0 && stats.elapsedMs >= stats.longestMs) frameStats = stats
		const jobs = orderedJobs()
		crossed(frame.events)
		// 条件回调可以重新定向、反播或销毁，旧任务只有仍在终点时才能完成。
		settle(now, jobs)
	}

	return {
		get active() { return !!session },
		get frameStats() { return frameStats },
		get path() { return session ? peer.path : 'script' as const },
		get origin() { return peer.origin },
		connect(next: SceneSession, now: number) {
			session = next
			for (const source of sources) {
				source.peer = peer
				source.job?.route()
			}
			return sources.some(source => source.job) ? update(now) : null
		},
		start, settle,
		read, receive, update, detach
	}
}
