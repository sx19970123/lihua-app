import { computed, ref, watch, type Ref } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import type { MioProgressPhase } from '../types'

const ENTER_MS = 300
const EXIT_MS = 460
const TAU = Math.PI * 2
const clamp = (t: number) => Math.max(0, Math.min(1, t))
function smooth(t: number) {
	const x = clamp(t)
	return x * x * (3 - 2 * x)
}

/** 任务决定何时跨阶段。只在等待、入场或退场时请求动画帧，不给上传过程设置固定时长。 */
export function useCircleMotion(phase: Readonly<Ref<MioProgressPhase>>, attached: boolean, active: Readonly<Ref<boolean>>) {
	const player = createSliderPlayback()
	const appear = ref(1)
	const exit = ref(attached && phase.value === 'completed' ? 1 : 0)
	const clock = ref(0)
	const strength = ref(0)
	const opacity = computed(() => smooth(appear.value * 1.7) * (1 - smooth(exit.value)))
	const spin = computed(() => ({
		angle: TAU * clock.value / 785,
		length: (2.26 + .74 * Math.sin(TAU * clock.value / 920)) * strength.value,
		strength: strength.value
	}))

	let paused: MioProgressPhase | null = null
	watch([phase, active], ([state, ready], [previous, wasReady], cleanup) => {
		cleanup(player.cancel)
		const leaving = attached && state === 'completed'
		// 暂停保留当前弧线和时钟，恢复同一任务时不重播点扩展。
		if (!ready && state === previous && !leaving) {
			if (wasReady) paused = state
			return
		}
		const resuming = paused === state
		paused = null
		// 初始已完成、离屏完成或页面恢复时直接展示原图，不让遮罩重新闪现。
		if (!ready || (leaving && (!wasReady || previous === 'completed'))) {
			exit.value = leaving ? 1 : 0
			appear.value = 1
			strength.value = 0
			return
		}
		const preparing = state === 'preparing'
		const finishing = state === 'finishing'
		const entering = (preparing && !resuming) || (previous === 'completed' && attached && !leaving)
		const enteringFrom = entering ? 0 : appear.value
		const initial = strength.value
		const start = resuming || leaving ? clock.value : 0
		exit.value = 0
		// #ifdef APP-ANDROID
		// 老设备首帧偶尔延迟数百毫秒，避免一次跳过整个镂空阶段。
		if (leaving) {
			let last = 0
			let elapsed = 0
			strength.value = 0
			player.play(ms => {
				elapsed += Math.max(0, Math.min(ms - last, 48))
				last = ms
				appear.value = clamp(enteringFrom + elapsed / ENTER_MS)
				exit.value = clamp(elapsed / EXIT_MS)
				return exit.value === 1
			})
			return
		}
		// #endif
		player.play(ms => {
			appear.value = clamp(enteringFrom + ms / ENTER_MS)
			if (leaving) exit.value = clamp(ms / EXIT_MS)
			if (preparing || finishing) {
				// 预备弧在点撑成圆环时出现；收尾时先让用户看见完整扇形。
				const delay = preparing ? (1 - enteringFrom) * ENTER_MS - 24 : 90
				const elapsed = ms + (resuming && start > 0 ? start : -delay)
				strength.value = smooth(elapsed / 140)
				clock.value = Math.max(0, elapsed)
			} else if (leaving && previous === 'finishing' && wasReady) {
				clock.value = start + ms
				strength.value = initial * (1 - smooth(ms / 96))
			} else {
				strength.value = 0
			}
			return !preparing && !finishing && appear.value === 1 && (!leaving || exit.value === 1)
		})
	}, { immediate: true })
	return { appear, exit, spin, opacity }
}
