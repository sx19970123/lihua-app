import { MIO_GAP_XS, MIO_GAP_SM, MIO_GAP_MD, MIO_GAP_LG, MIO_GAP_XL } from '@/utils/mio/tokens'
import type { MioSpaceGap, MioSpaceGapValue, MioSpaceProps } from '../types'

const presets = { none: 0, xs: MIO_GAP_XS, sm: MIO_GAP_SM, md: MIO_GAP_MD, lg: MIO_GAP_LG, xl: MIO_GAP_XL }

function pixels(value: MioSpaceGapValue) {
	if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, value) : MIO_GAP_SM
	const px = presets[value]
	return typeof px === 'number' ? px : MIO_GAP_SM
}

/** 间距对始终按水平、垂直取值。切换方向或关闭换行时显式清空闲置轴。 */
export function spaceGapStyle(gap: MioSpaceGap, direction: MioSpaceProps['direction'], wrap?: boolean) {
	const vertical = direction === 'vertical'
	const pair = typeof gap === 'object'
	const x = vertical ? 0 : pixels(pair ? gap[0] : gap)
	const y = vertical || wrap ? pixels(pair ? gap[1] : gap) : 0
	return { columnGap: x + 'px', rowGap: y + 'px' }
}
