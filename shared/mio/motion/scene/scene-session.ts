import type { Clock } from '../core/clock'
import { stationary, type SceneEvent, type SceneFrame, type SceneSession, type SceneTrack } from './scene-plan'
import type { SceneClock, Source } from './value'
import type { MotionFrameStats } from '../types'

/** 原生时钟只在命令、越界、到站与显式读取时校准。常规显示帧完全留在平台。 */
export function sceneSession(clock: Clock, sources: Source[], validEvents: (events: SceneEvent[]) => boolean, render: (now: number) => void,
	crossed: (events: SceneEvent[]) => void, rejected: (reason: string) => void, fail: (reason: string) => void, follow?: number) {
	let session: SceneSession | null = null
	let generation = 0
	let tracks: SceneTrack[] = []
	let owners: (number | undefined)[] = []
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

	// 通用帧按进入运行队列的先后结算。同帧到站时保持这一顺序，避免回调互相抢占。
	function orderedJobs() {
		return sources.map(source => source.job).filter((job): job is NonNullable<Source['job']> => !!job)
			.sort((a, b) => a.id - b.id)
	}

	function detach() {
		const previous = session
		if (!previous) return
		session = null
		frameStats = null
		tracks = []
		owners = []
		generation++
		try { previous.dispose() } catch { /* 宿主可能已经释放 */ }
		for (const source of sources) source.peer = null
		for (const job of orderedJobs()) job.route()
	}

	const peer: SceneClock = {
		get path() { return session?.path ?? 'ios' },
		get origin() { return peer.path === 'web' ? 'web-animation' : 'native-frame' },
		inspect: now => !!read(now),
		refresh(now) {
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
			owners = sources.map(source => source.job?.id)
			tracks = sources.map(source => source.job?.pack(now) ?? stationary(source.current))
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
		for (const job of jobs) job.settle(now)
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
		settle(now: number) { for (const job of orderedJobs()) job.settle(now) },
		read, receive, update, detach
	}
}
