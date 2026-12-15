import {
	MIO_CONTROL_PAD_Y, MIO_CONTROL_PAD_Y_LG, MIO_CONTROL_PAD_Y_SM, MIO_HIT_SIZE, MIO_ICON_SIZE,
	MIO_LEADING_BASE, MIO_LEADING_LG, MIO_LEADING_SM, MIO_TEXT_BASE, MIO_TEXT_LG, MIO_TEXT_SM
} from '@/utils/mio/tokens'
import type { WheelSize } from '@/components/mio-wheel-picker/types'

export type WheelMetrics = { text: 'sm' | 'base' | 'lg', fontSize: number, iconSize: number, rowHeight: number }

export const WHEEL_VISIBLE_COUNT = 5

/** 档位给出文字尺寸和行高。显式行高优先，省略档位时沿用默认 44px。 */
export function wheelMetrics(size?: WheelSize, itemSize?: number): WheelMetrics {
	const small = size === 'small'
	const large = size === 'large'
	const leading = small ? MIO_LEADING_SM : large ? MIO_LEADING_LG : MIO_LEADING_BASE
	const padding = small ? MIO_CONTROL_PAD_Y_SM : large ? MIO_CONTROL_PAD_Y_LG : MIO_CONTROL_PAD_Y
	const rowHeight = itemSize != null && Number.isFinite(itemSize) ? Math.max(24, itemSize)
		: size == null ? MIO_HIT_SIZE : leading + padding * 2
	return {
		text: small ? 'sm' : large ? 'lg' : 'base',
		fontSize: small ? MIO_TEXT_SM : large ? MIO_TEXT_LG : MIO_TEXT_BASE,
		iconSize: small ? MIO_ICON_SIZE.small : large ? MIO_ICON_SIZE.large : MIO_ICON_SIZE.default,
		rowHeight
	}
}

/** 将可见行数转换成正整数。 */
export function wheelRows(count: number): number {
	return Number.isFinite(count) ? Math.max(1, Math.floor(count)) : WHEEL_VISIBLE_COUNT
}
