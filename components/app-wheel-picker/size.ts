import { STD_CONTROL_PAD_Y, STD_CONTROL_PAD_Y_LG, STD_CONTROL_PAD_Y_SM, STD_LEADING_BASE, STD_LEADING_LG, STD_LEADING_SM, STD_TEXT_BASE, STD_TEXT_LG, STD_TEXT_SM } from '@/utils/tokens-std'
import type { WheelSize } from './types'

export type WheelMetrics = { text: 'sm' | 'base' | 'lg', fontSize: number, rowHeight: number }

/** 档位给出文字尺寸和行高。显式行高优先，省略档位时沿用默认 44px。 */
export function wheelMetrics(size?: WheelSize, itemSize?: number): WheelMetrics {
	const small = size === 'small'
	const large = size === 'large'
	const leading = small ? STD_LEADING_SM : large ? STD_LEADING_LG : STD_LEADING_BASE
	const padding = small ? STD_CONTROL_PAD_Y_SM : large ? STD_CONTROL_PAD_Y_LG : STD_CONTROL_PAD_Y
	const rowHeight = itemSize != null && Number.isFinite(itemSize) ? Math.max(24, itemSize)
		: size == null ? 44 : leading + padding * 2
	return {
		text: small ? 'sm' : large ? 'lg' : 'base',
		fontSize: small ? STD_TEXT_SM : large ? STD_TEXT_LG : STD_TEXT_BASE,
		rowHeight
	}
}

/** 将可见行数转换成正整数。 */
export function wheelRows(count: number): number {
	return Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 5
}
