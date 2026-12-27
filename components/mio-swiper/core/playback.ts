import { computed, watch, type ComponentPublicInstance, type Ref } from 'vue'
import { useProgressVisibility } from '@/shared/mio/progress/visibility'
import type { MioSwiperProps } from '../types'
import type { PageRange } from './window'

interface PlaybackState {
	owner?: ComponentPublicInstance | null
	track: Ref<UniElement | null>
	hidden: Readonly<Ref<boolean>>
	ready: Readonly<Ref<boolean>>
	range: Readonly<Ref<PageRange>>
	selected: Ref<number>
	busy: Ref<boolean>
	pressed: Ref<boolean>
}

/** 每次落稳或重新可见后单独计时。手指按住、无下一页或未开启播放时不保留计时器。 */
export function useAutoplay(props: MioSwiperProps, state: PlaybackState, next: () => void) {
	const { range, selected, track, busy, pressed, hidden, ready } = state
	const enabled = computed(() => !!props.autoplay && !props.paused && !hidden.value && ready.value
		&& range.value.count > 1 && (range.value.circular || selected.value < range.value.max))
	const visible = useProgressVisibility(track, enabled, state.owner, '.mio-swiper-track', { buffer: 0, waitForWebEntry: true })
	const interval = computed(() => {
		const ms = props.interval
		return ms != null && Number.isFinite(ms) && ms > 0 ? Math.min(ms, 2147483647) : 3000
	})
	const canPlay = computed(() => enabled.value && visible.value && !busy.value && !pressed.value)
	watch([canPlay, interval, selected, () => props.resetKey], ([play, delay], _, cleanup) => {
		if (!play) return
		const timer = setTimeout(() => { if (canPlay.value) next() }, delay)
		cleanup(() => clearTimeout(timer))
	}, { immediate: true, flush: 'sync' })
}
