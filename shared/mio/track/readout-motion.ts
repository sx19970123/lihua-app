import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import { animateProgress } from './motion'
import type { ValueSide } from './readout'

const VALUE_SNAP_MS = 80

type TransferPosition = {
	side: ValueSide
	progress: number | null
	remaining: number
	/** 点按换端时走完整行程，拖动达到阈值后只吸附最后一段。 */
	travelMs?: number
}

/** 数字达到吸附阈值后，最后一小段自行滑完。再次推向另一端或让位给中间时，立即交还控制。 */
export function useValueTransfer(placement: ComputedRef<TransferPosition | null>) {
	const player = createSliderPlayback()
	const remaining = ref(0)
	watch(() => {
		const space = placement.value
		return space?.progress != null ? 'pushing' : space?.side ?? null
	}, () => {
		const space = placement.value
		if (space?.travelMs != null) {
			// 两端深度互补，穿梭中反向时沿用当前画面，时长随剩余距离缩短。
			remaining.value = 1 - remaining.value
			animateProgress(player, remaining, 0, space.travelMs)
			return
		}
		const from = space?.remaining ?? 0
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
