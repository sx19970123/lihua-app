import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, watch, type Ref, type WatchSource } from 'vue'
import { useProgressVisibility } from '@/shared/mio/progress/visibility'
import type { Motion, Playback } from '@/shared/mio/motion/index'

interface TextLoop {
	viewport: Ref<UniElement | null>
	selector: string
	ready: Readonly<Ref<boolean>>
	changes: WatchSource[]
	delay?: number
	create: () => Motion
	prepare?: () => Promise<boolean>
	start: (fx: Motion, failed: () => void) => Playback | undefined
	reset?: (fx: Motion) => void
}

/** Web 切换标签页不一定触发 uni 页面隐藏。只在动效可用时订阅。 */
export function useTextPage(enabled: Readonly<Ref<boolean>>) {
	const page = ref(true)
	const foreground = ref(true)
	// #ifdef WEB
	watch(enabled, (active, _, cleanup) => {
		if (!active || typeof document === 'undefined') return
		const update = () => { foreground.value = !document.hidden }
		update()
		document.addEventListener('visibilitychange', update)
		cleanup(() => document.removeEventListener('visibilitychange', update))
	}, { immediate: true })
	// #endif
	return { page, visible: computed(() => page.value && foreground.value) }
}

/** 离屏、切后台只冻结播放。显式停止、文字或轨迹变化时，撤销旧任务并还原静态展示。 */
export function useTextLoop(options: TextLoop) {
	const { page, visible } = useTextPage(options.ready)
	const failed = ref(false)
	const tracking = computed(() => options.ready.value && !failed.value && visible.value)
	const inView = useProgressVisibility(options.viewport, tracking, getCurrentInstance()?.proxy, options.selector,
		{ waitForWebEntry: true })
	let fx: Motion | undefined
	let playback: Playback | undefined
	let timer: ReturnType<typeof setTimeout> | undefined
	let preparing = false
	let alive = true
	let revision = 0

	/** 暂停期间也不保留等待起播的定时器。 */
	function pause() {
		if (preparing) revision++
		preparing = false
		clearTimeout(timer)
		timer = undefined
		playback?.pause()
	}

	/** 释放渐变绘制层，或将滚动轨道归零。 */
	function reset() {
		revision++
		preparing = false
		clearTimeout(timer)
		timer = undefined
		playback = undefined
		if (!fx) return
		fx.dispose()
		if (alive) options.reset?.(fx)
		fx = undefined
	}

	/** 播放失败时保留正文，不反复提交失败的动画。 */
	async function start() {
		timer = undefined
		if (!alive || !tracking.value || !inView.value) return
		const request = ++revision
		/** 平台缺少绘制能力时一并停止视口轮询，待目标变化时再试。 */
		function fail() {
			if (request !== revision) return
			failed.value = true
			reset()
		}
		try {
			if (options.prepare) {
				preparing = true
				const valid = await options.prepare()
				if (request !== revision) return
				preparing = false
				if (!valid) return fail()
			}
			fx = options.create()
			const job = options.start(fx, fail)
			if (request !== revision) return
			if (!job || job.state === 'failed' || job.state === 'cancelled') return fail()
			playback = job
		} catch {
			fail()
		}
	}

	/** 节点曾离开页面时 Motion 可能已取消播放，此时重新创建。 */
	function sync() {
		if (!alive) return
		if (!tracking.value || !inView.value) {
			pause()
			return
		}
		if (playback?.state === 'running' || timer != null || preparing) return
		if (playback?.state === 'paused') {
			playback.resume()
			return
		}
		if (fx) reset()
		if (options.delay) timer = setTimeout(start, options.delay)
		else start()
	}

	watch([options.ready, ...options.changes], () => {
		failed.value = false
		reset()
		nextTick(sync)
	}, { flush: 'post' })
	// 首次量宽通常同时改变可见性和播放参数，等这轮失效清理结束后只创建一条轨道。
	watch([tracking, inView], () => nextTick(sync), { flush: 'post' })
	onBeforeUnmount(() => {
		alive = false
		reset()
	})
	return {
		hide() {
			page.value = false
			pause()
		},
		show() {
			failed.value = false
			page.value = true
			nextTick(sync)
		}
	}
}
