import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { MioCountDownCurrent, MioCountDownProps } from '@/components/mio-count-down/types'
import { compileFormat } from './format'

type Options = Pick<MioCountDownProps, 'time' | 'deadline' | 'autoStart' | 'format'>

// 无效输入视为零，避免无穷时长或无效定时器。
function positive(value?: number) {
	return typeof value === 'number' && value > 0 && value <= Number.MAX_SAFE_INTEGER ? Math.ceil(value) : 0
}

/** 一个实例只维护一个截止时刻。定时器唤醒时按实时时间校准。 */
export function useCountDown(options: Options, finish: () => void, change?: (current: MioCountDownCurrent) => void) {
	const running = ref(false)
	const remaining = ref(0)
	const instant = ref(true)
	const format = computed(() => compileFormat(options.format))
	const display = computed(() => format.value.render(remaining.value, running.value))
	let endAt = 0
	let paused = false
	let hidden = false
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
		if (!running.value || hidden) return
		const step = Math.min(1000, format.value.step)
		const delay = remaining.value % step || step
		const turn = revision
		timer = setTimeout(() => {
			if (turn !== revision) return
			timer = null
			sample(false)
		}, Math.min(remaining.value, Math.max(step < 16 ? 16 : 1, delay)))
	}

	// 先发布最终快照再报告完成。后台恢复、重设与换格式都直接落位。
	function sample(snap: boolean, notify = true) {
		const turn = revision
		const previous = remaining.value
		const left = Math.max(0, endAt - Date.now())
		remaining.value = left
		instant.value = snap
		running.value = left > 0
		const step = format.value.step
		if (!left || (notify && Math.ceil(left / step) !== Math.ceil(previous / step))) {
			change?.(display.value.current)
		}
		if (turn !== revision) return
		if (left === 0) finish()
		else schedule()
	}

	// 相对时长的暂停冻结毫秒余量，固定截止时间直接复用时间戳。
	function start() {
		if (running.value) return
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
		cancel()
		running.value = false
		paused = false
		instant.value = true
		remaining.value = options.deadline == null ? positive(options.time) : Math.max(0, positive(options.deadline) - Date.now())
	}

	// 页面不可见期间不刷新。前台只补最新一帧，手动暂停保持原状。
	function setHidden(value: boolean) {
		if (value === hidden) return
		hidden = value
		cancel()
		if (hidden || !running.value) return
		// 页面可能在 onShow 中替换目标，等新参数生效后再结算。
		const turn = revision
		nextTick(() => {
			if (turn === revision) sample(true)
		})
	}

	// 同一轮更新优先处理新目标。只换格式或重建相同配置对象都保留进度。
	watch([
		() => options.deadline == null ? undefined : positive(options.deadline),
		() => options.deadline == null ? positive(options.time) : undefined,
		() => options.format
	], ([deadline, time], previous) => {
		if (deadline !== previous[0] || time !== previous[1]) {
			reset()
			if (options.autoStart !== false && remaining.value > 0) start()
			return
		}
		instant.value = true
		if (!running.value || hidden) return
		cancel()
		sample(true, false)
	}, { immediate: true })
	onBeforeUnmount(cancel)
	return { display, running, instant, start, pause, reset, setHidden }
}
