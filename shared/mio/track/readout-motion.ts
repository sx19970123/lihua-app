import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import type { ValueSide } from './readout'

const VALUE_SNAP_MS = 80

type TransferPosition = {
	side: ValueSide
	progress: number | null
	remaining: number
}

/** 数字达到吸附阈值后，最后一小段自行滑完。再次推向另一端或让位给中间时，立即交还控制。 */
export function useValueTransfer(placement: ComputedRef<TransferPosition | null>) {
	const player = createSliderPlayback()
	const remaining = ref(0)
	watch(() => {
		const space = placement.value
		return space?.progress != null ? 'pushing' : space?.side ?? null
	}, () => {
		const from = placement.value?.remaining ?? 0
		if (from <= 0) {
			player.cancel()
			remaining.value = 0
			return
		}
		player.play(ms => {
			const t = Math.min(1, ms / VALUE_SNAP_MS)
			remaining.value = from * (1 - t) ** 2
			return t === 1
		})
	}, { flush: 'sync' })
	onBeforeUnmount(player.cancel)
	return computed(() => {
		const space = placement.value
		if (!space || !remaining.value) return space?.progress ?? null
		return space.side === 'start' ? remaining.value : 1 - remaining.value
	})
}
