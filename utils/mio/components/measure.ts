// #ifdef MP-WEIXIN
import type { ComponentPublicInstance } from 'vue'

/** 部分微信 API 会枚举组件对象。优先传原生组件作用域，避免枚举 Vue 代理。 */
export function weixinScope(owner: ComponentPublicInstance) {
	return (owner as ComponentPublicInstance & { $scope?: ComponentPublicInstance }).$scope ?? owner
}
// #endif

export type ElementBox = { left: number, top: number, width: number, height: number }

/** 参与定位或命中的元素必须已有布局，坐标有限且宽高为正。 */
export function validBox(box: ElementBox | null): box is ElementBox {
	return box != null && Number.isFinite(box.left) && Number.isFinite(box.top)
		&& Number.isFinite(box.width) && Number.isFinite(box.height) && box.width > 0 && box.height > 0
}

export async function readElementRect(element : UniElement | null) {
	try {
		return await element?.getBoundingClientRectAsync() ?? null
	} catch {
		return null
	}
}

export function readRectDimension(value : unknown, field : 'width' | 'height') : number | null {
	if (value == null || typeof value !== 'object') return null
	const rect = value as { width ?: number, height ?: number }
	const size = field === 'width' ? rect.width : rect.height
	return typeof size === 'number' && Number.isFinite(size) && size >= 0 ? size : null
}

// 描述各端共用的读数，微信编译时不依赖 UniResizeObserverEntry。
type SizeEntry = { contentRect: Pick<ElementBox, 'width' | 'height'> }

export function observeElementSize(element : UniElement, onResize : (entries ?: SizeEntry[]) => void) : (() => void) | null {
	// #ifdef APP || WEB
	try {
		const observer = new UniResizeObserver(onResize)
		observer.observe(element)
		return () => observer.disconnect()
	} catch {
		return null
	}
	// #endif
	// #ifndef APP || WEB
	return null
	// #endif
}
