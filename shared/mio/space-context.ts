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

let supportsGap: boolean | undefined

// #ifdef WEB
// Safari 14 只在 Grid 支持 gap。首次选用时检查真实的 Flex 间距，不在各个子项量测。
function webFlexGap() {
	if (typeof document === 'undefined' || !document.body || typeof CSS === 'undefined' ||
		!CSS.supports?.('gap', '1px')) return false
	const box = document.createElement('div')
	box.style.cssText = 'position:absolute;visibility:hidden;display:flex;flex-direction:column;row-gap:1px;padding:0'
	box.append(document.createElement('div'), document.createElement('div'))
	try {
		document.body.appendChild(box)
		return box.clientHeight === 1
	} finally {
		box.remove()
	}
}
// #endif

/** 5.38 iOS 能编译 gap 但没有间距。只在实测过的运行时采用容器间距。 */
function supportsSpaceGap() {
	if (supportsGap !== undefined) return supportsGap
	// #ifdef VUE3-VAPOR
	// #ifdef APP-IOS || APP-ANDROID
	try {
		const info = uni.getAppBaseInfo()
		supportsGap = Number(info.uniRuntimeVersionCode ?? info.uniRuntimeVersion) >= 5.41
	} catch { supportsGap = false }
	// #endif
	// #ifdef WEB
	supportsGap = webFlexGap()
	// #endif
	// #endif
	return supportsGap ?? false
}

// 仅间距变化时保留子项样式引用，只有容器需要提交新样式。
const singleItem = { flexShrink: 0 }
const wrapItem = { flexShrink: 1 }

export function resolveSpaceLayout(gap: MioSpaceGap, props: MioSpaceProps) {
	const vertical = props.direction === 'vertical'
	const wrap = !vertical && props.wrap
	const pair = typeof gap === 'object'
	const x = vertical ? 0 : gapPixels(pair ? gap[0] : gap)
	const y = vertical || wrap ? gapPixels(pair ? gap[1] : gap) : 0
	// 自动高度、内容宽度和换行都需要先按内容占位。
	const flexBasis = vertical || wrap || props.inline ? 'auto' : '0px'
	if (props.nativeGap && supportsSpaceGap()) {
		return {
			layout: { columnGap: x + 'px', rowGap: y + 'px' },
			item: wrap ? wrapItem : singleItem, flexBasis
		}
	}
	// 只在左、上两侧补偿，避免布局层超出容器右边界或底边。
	return {
		layout: { marginLeft: -x + 'px', marginTop: -y + 'px' },
		// 换行时允许过长的子项收缩到行宽。
		item: { marginLeft: x + 'px', marginTop: y + 'px', flexShrink: wrap ? 1 : 0 },
		flexBasis
	}
}

export const SPACE_LAYOUT_KEY: InjectionKey<ComputedRef<ReturnType<typeof resolveSpaceLayout>>> = Symbol('mio-space-layout')
