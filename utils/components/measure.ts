export async function readElementRect(element : UniElement | null) : Promise<DOMRect | null> {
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

export function observeElementSize(element : UniElement, onResize : () => void) : (() => void) | null {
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
