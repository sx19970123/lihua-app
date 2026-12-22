import type { ComputedRef, InjectionKey } from 'vue'
import type { MioSpaceGap, MioSpaceGapValue, MioSpaceProps } from '@/components/mio-space/types'
import { MIO_GAP_XS, MIO_GAP_SM, MIO_GAP_MD, MIO_GAP_LG, MIO_GAP_XL } from '@/utils/mio/tokens'

const presets = { none: 0, xs: MIO_GAP_XS, sm: MIO_GAP_SM, md: MIO_GAP_MD, lg: MIO_GAP_LG, xl: MIO_GAP_XL }

/** 单轴间距以 px 计，保留小数，非法值回到默认档。 */
function gapPixels(value: MioSpaceGapValue): number {
	if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, value) : MIO_GAP_SM
	const px = presets[value]
	return typeof px === 'number' ? px : MIO_GAP_SM
}

/** 只在左、上两侧补偿，避免布局层超出容器右边界或底边。 */
export function resolveSpaceLayout(gap: MioSpaceGap, props: MioSpaceProps) {
	const vertical = props.direction === 'vertical'
	const wrap = !vertical && props.wrap
	const pair = typeof gap === 'object'
	const x = vertical ? 0 : gapPixels(pair ? gap[0] : gap)
	const y = vertical || wrap ? gapPixels(pair ? gap[1] : gap) : 0
	return {
		layout: { marginLeft: -x + 'px', marginTop: -y + 'px' },
		// 换行时允许过长的子项收缩到行宽。
		item: { marginLeft: x + 'px', marginTop: y + 'px', flexShrink: wrap ? 1 : 0 },
		// 自动高度、内容宽度和换行都需要先按内容占位。
		flexBasis: vertical || wrap || props.inline ? 'auto' : '0px'
	}
}

export const SPACE_LAYOUT_KEY: InjectionKey<ComputedRef<ReturnType<typeof resolveSpaceLayout>>> = Symbol('mio-space-layout')
