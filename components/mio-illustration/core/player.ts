import { clock, type Clock } from '@/shared/mio/motion/core/clock'
import type { MioIllustrationInfo } from '../types'

/** 原生接收一次播放指令，Canvas 按需接收当前秒数。两者共用同一份时间基准。 */
export interface Surface {
	renderer: MioIllustrationInfo['renderer']
	render(seconds: number, rate: number, loop: boolean): void
	dispose(): void
}

interface PlayerEvents {
	active(value: boolean): void
	load(info: MioIllustrationInfo): void
	play(): void
	pause(): void
	ended(): void
	failed(reason: unknown): void
}

/** 不用响应式数据逐帧写进度。主动暂停会取消播放意图，离屏暂停则保留。 */
export function createPlayer(events: PlayerEvents, timer: Clock = clock) {
	let surface: Surface | null = null
	let duration = 0, position = 0, origin = 0, speed = 1
	let fileLoop = false, loopOverride: boolean | undefined
	let wanted = false, running = false, visible = false, reduced = false
	let notifyingLoad = false
	let stillTime: number | null = null
	let cancel: (() => void) | null = null

	/** 省略循环设置时，跟随当前文件。 */
	const looping = () => loopOverride ?? fileLoop

	/** 按起点计算实际时间，跨过多帧或多轮也不累加舍入误差。 */
	function current(now = timer.now()) {
		if (!running) return position
		const value = position + Math.max(0, now - origin) * speed / 1000
		return looping() ? value % duration : Math.min(duration, value)
	}

	/** 用当前配置记录进度，返回切换前的播放状态供事件判断。 */
	function freeze() {
		const wasRunning = running
		position = current()
		running = false
		cancel?.()
		cancel = null
		return wasRunning
	}

	/** 换源、加载失败和卸载都释放旧画面，禁止在旧时间轴上继续播放。 */
	function reset(autoplay = false) {
		freeze()
		const previous = surface
		surface = null
		position = duration = 0
		wanted = autoplay
		events.active(false)
		previous?.dispose()
	}

	/** 同一画面的停帧只提交一次。恢复播放必须重新下发速率。 */
	function draw(seconds = position) {
		if (!running && stillTime === seconds) return true
		try {
			surface?.render(seconds, running ? speed : 0, looping())
			stillTime = running ? null : seconds
			return true
		} catch (reason) {
			reset()
			events.failed(reason)
			return false
		}
	}

	/** 原生连续播放只需在非循环的终点唤醒一次。 */
	function schedule() {
		if (surface?.renderer === 'native' && timer.wake) {
			cancel = looping() ? null : timer.wake((duration - position) * 1000 / speed, tick)
		} else cancel = timer.subscribe(tick)
	}

	/** Canvas 每帧只重绘矢量内容。终点在派发 ended 前先完成停帧。 */
	function tick(now: number) {
		if (!running || !surface) return
		const time = current(now)
		if (!looping() && time >= duration) {
			freeze()
			position = duration
			wanted = false
			events.active(false)
			if (draw()) events.ended()
		} else if (surface.renderer === 'native' && timer.wake) {
			position = time
			origin = now
			schedule()
		} else draw(time)
	}

	/** 发出新指令前已保存当前位置，倍速和循环切换都从这一帧接续。 */
	function sync(wasRunning: boolean) {
		if (!surface || !duration || notifyingLoad) return
		if (reduced) {
			position = duration
			wanted = false
		}
		events.active(wanted)
		running = wanted && visible
		origin = timer.now()
		if (!draw()) return
		if (running) schedule()
		if (running !== wasRunning) {
			if (running) events.play()
			else events.pause()
		}
	}

	/** load 期间只更新播放意图，回调结束后一次性提交最终帧和播放状态。 */
	function ready(target: Surface, seconds: number, repeat: boolean) {
		surface = target
		stillTime = null
		duration = seconds
		fileLoop = repeat
		position = reduced ? seconds : Math.min(position, seconds)
		if (!duration || reduced || position === duration) wanted = false
		notifyingLoad = true
		try {
			events.load({ duration, renderer: target.renderer })
		} finally {
			notifyingLoad = false
		}
		if (target === surface && !running) sync(false)
	}

	/** 允许挂载前和异步读取期间发出指令，完成加载后按最后一次意图执行。 */
	function command(action: 'play' | 'pause' | 'stop' | 'replay' | 'seek', seconds = 0) {
		if (reduced || (surface && !duration) || !Number.isFinite(seconds)) return
		if ((action === 'play' && wanted) || (action === 'pause' && !wanted)) return
		const wasRunning = freeze()
		if (action === 'seek') {
			position = Math.max(0, surface ? Math.min(seconds, duration) : seconds)
			if (surface && position === duration) wanted = false
		} else {
			wanted = action === 'play' || action === 'replay'
			if (action === 'stop' || action === 'replay' || (wanted && surface && position >= duration)) position = 0
		}
		sync(wasRunning)
	}

	/** 隐藏期间冻结，不补播离开页面时过去的秒数。 */
	function visibility(value: boolean) {
		if (visible === value) return
		visible = value
		if (!wanted) return
		const wasRunning = freeze()
		sync(wasRunning)
	}

	/** 退出必要动效模式后保持末帧，直到主动重播或换源。 */
	function configure(rate: number, repeat: boolean | undefined, essential: boolean) {
		const nextSpeed = rate > 0 && rate <= Number.MAX_SAFE_INTEGER ? rate : 1
		if (speed === nextSpeed && looping() === (repeat ?? fileLoop) && reduced === essential) {
			// 当前文件的播放方式相同，换源时仍要区分显式设置和继承。
			loopOverride = repeat
			return
		}
		const wasRunning = freeze()
		speed = nextSpeed
		loopOverride = repeat
		reduced = essential
		sync(wasRunning)
	}

	return {
		reset, ready, visibility, configure,
		controls: {
			get duration() { return duration },
			get currentTime() { return current() },
			play: () => command('play'), pause: () => command('pause'),
			stop: () => command('stop'), replay: () => command('replay'), seek: (seconds: number) => command('seek', seconds)
		}
	}
}
