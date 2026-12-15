import { MIO_HIT_SIZE, MIO_HIT_SIZE_COMPACT, MIO_ICON_SIZE, MIO_ICON_XL, MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import type { RateProps } from '../types'

const metrics = {
	small: { size: MIO_ICON_SIZE.large, cell: MIO_HIT_SIZE_COMPACT },
	default: { size: MIO_ICON_XL, cell: MIO_HIT_SIZE },
	large: { size: 34, cell: MIO_ROW_HEIGHT }
}

/** 每档命中区均分图标间隙，半星模式仅拆分横向命中区。 */
export function rateScale(props: RateProps) {
	const count = props.count != null && Number.isSafeInteger(props.count) && props.count > 0 ? props.count : 5
	const step = props.step === 0.5 ? 0.5 : 1
	const preset = metrics[props.size ?? 'default'] ?? metrics.default
	const size = props.iconSize != null && Number.isFinite(props.iconSize) && props.iconSize > 0 ? props.iconSize : preset.size
	const gap = props.gap != null && Number.isFinite(props.gap) ? Math.max(0, props.gap) : preset.cell - preset.size
	const cell = Math.max(28, size + gap)
	const height = Math.max(preset.cell, size)
	const width = cell * count
	/** 外部小数仅限制上下界，不套用输入步长。 */
	function read(value: number) {
		return Number.isFinite(value) ? Math.min(count, Math.max(0, value)) : 0
	}
	/** 横滑超出两端时停在最低非零分或满分。 */
	function at(ratio: number) {
		return Math.max(step, Math.min(count, (Math.floor(ratio * count / step) + 1) * step))
	}
	return { count, step, size, height, width, cell, read, at }
}

/** 分值在首尾颜色节点之间的位置，半星及以下使用首色。 */
export function ratePosition(value: number, count: number) {
	return count === 1 ? 1 : Math.max(0, value - 1) / (count - 1)
}

/** 到达阈值后按得分比例逐档增加粒子，满分保留完整效果。 */
export function rateParticles(ratio: number, threshold = 0.6) {
	const limit = Number.isFinite(threshold) ? Math.min(1, Math.max(0, threshold)) : 0.6
	if (ratio < limit || ratio <= 0) return 0
	return ratio >= 1 ? 6 : ratio >= 0.8 ? 4 : 2
}
