import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { MioCountDownCurrent, MioCountDownProps } from '@/components/mio-count-down/types'
import { compileFormat } from './format'

type Options = Pick<MioCountDownProps, 'time' | 'deadline' | 'autoStart' | 'format'>
interface CountDownOutput {
	hidden: Readonly<Ref<boolean>>
	/** 插槽可读取总秒数，加载中的按钮只需要到期通知。 */
	refresh: 'display' | 'seconds' | 'finish'
	finish(): void
	change?(current: MioCountDownCurrent): void
}

// 超长冷却分段等待，避免超过 setTimeout 的有符号 32 位上限。
const MAX_DELAY = 2147483647

// 无效输入视为零，避免无穷时长或无效定时器。
function positive(value?: number) {
	return typeof value === 'number' && value > 0 && value <= Number.MAX_SAFE_INTEGER ? Math.ceil(value) : 0
}

/** 一个实例只维护一个截止时刻。定时器唤醒时按实时时间校准。 */
export function useCountDown(options: Options, output: CountDownOutput) {
	const running = ref(false)
	const remaining = ref(0)
	const instant = ref(true)
	const resumeTurn = ref(0)
	const format = computed(() => compileFormat(options.format))
	const display = computed(() => format.value.render(remaining.value, running.value))
	let endAt = 0
	let paused = false
	let disposed = false
	let scheduledRefresh = output.refresh
	let timer: ReturnType<typeof setTimeout> | null = null
	let revision = 0

	// 使在途回调失效，包括事件处理函数中同步触发的重置和重启。
	function cancel() {
		revision++
		if (timer != null) clearTimeout(timer)
		timer = null
	}

	// 对齐下一个显示边界，小数秒限制刷新频率，最后一帧准确调度到零。
	function schedule() {
		if (!running.value || output.hidden.value) return
		scheduledRefresh = output.refresh
		let delay = MAX_DELAY
		if (scheduledRefresh !== 'finish') {
			const step = scheduledRefresh === 'seconds' ? Math.min(1000, format.value.step) : format.value.step
			delay = step < 16 ? 16 : remaining.value % step || step
		}
		const turn = revision
		timer = setTimeout(() => {
			if (turn !== revision) return
			timer = null
			sample(false)
		}, Math.min(remaining.value, delay))
	}

	// 先发布最终快照再报告完成。后台恢复、重设与换格式都直接落位。
	function sample(snap: boolean, notify = true) {
		const turn = revision
		const previous = remaining.value
		const left = Math.max(0, endAt - Date.now())
		remaining.value = left
		instant.value = snap
		running.value = left > 0
		// 先安排下一次唤醒，避免同步 change 的耗时推迟到期。回调里暂停或重置会取消它。
		if (left > 0) schedule()
		if (output.change) {
			const step = format.value.step
			if (!left || (notify && Math.ceil(left / step) !== Math.ceil(previous / step))) {
				output.change(display.value.current)
			}
		}
		if (left === 0 && turn === revision) output.finish()
	}

	// 相对时长的暂停冻结毫秒余量，固定截止时间直接复用时间戳。
	function start() {
		if (disposed || running.value) return
		cancel()
		const resume = paused
		paused = false
		const now = Date.now()
		const fixed = options.deadline != null
		endAt = fixed ? positive(options.deadline)
			: Math.min(Number.MAX_SAFE_INTEGER, now + (resume ? remaining.value : positive(options.time)))
		if (resume && fixed) {
			sample(true)
			return
		}
		remaining.value = Math.max(0, endAt - now)
		running.value = remaining.value > 0
		instant.value = true
		schedule()
	}

	// 暂停前再取一次当前时间，保留两次显示刷新之间的进度。
	function pause() {
		if (!running.value) return
		cancel()
		const left = Math.max(0, endAt - Date.now())
		if (!left) {
			sample(true)
			return
		}
		remaining.value = left
		instant.value = true
		running.value = false
		paused = true
	}

	// 停止并恢复初始显示，重置本身不自动开始。
	function reset() {
		if (disposed) return
		cancel()
		running.value = false
		paused = false
		instant.value = true
		remaining.value = options.deadline == null ? positive(options.time) : Math.max(0, positive(options.deadline) - Date.now())
	}

	// 隐藏时立即停表，恢复交给目标监听器，等同一轮父页面的参数一起生效。
	watch(output.hidden, hidden => {
		if (!running.value) return
		cancel()
		if (!hidden) resumeTurn.value = revision
	}, { flush: 'sync' })

	// 仅恢复原格式时补发跨过的显示边界。切换精度或插槽本身不会产生 change。
	function syncRefresh(formatChanged = false, resumed = false) {
		if (!formatChanged && !resumed && scheduledRefresh === output.refresh) return
		instant.value = true
		if (!running.value || output.hidden.value) return
		cancel()
		sample(true, resumed && !formatChanged)
	}

	// 同一轮更新优先处理新目标。Vapor 可单独更新加载状态，直接跟踪刷新方式。
	watch([
		() => options.deadline == null ? undefined : positive(options.deadline),
		() => options.deadline == null ? positive(options.time) : undefined,
		() => options.format,
		resumeTurn,
		() => output.refresh
	], ([deadline, time, pattern, turn], [oldDeadline, oldTime, oldPattern]) => {
		if (deadline !== oldDeadline || time !== oldTime) {
			reset()
			if (options.autoStart !== false && remaining.value > 0) start()
			return
		}
		syncRefresh(pattern !== oldPattern, turn === revision)
	}, { immediate: true })
	onBeforeUnmount(() => {
		disposed = true
		running.value = false
		cancel()
	})
	return { display, running, instant, start, pause, reset, syncRefresh }
}
