import { watch, type WatchSource } from 'vue'
import { observeElementSize } from '@/utils/mio/components/measure'

/** 布局宽度不包含祖先缩放。Web 保留小数，避免换行临界点两侧的 offsetWidth 相同。 */
export function layoutWidth(node: UniElement) {
	// #ifdef APP || WEB
	try {
		const width = node.offsetWidth
		if (!Number.isFinite(width) || width <= 0) return 0
		// #ifdef WEB
		if (typeof getComputedStyle === 'function') {
			const value = getComputedStyle(node as unknown as Element).width
			const pixels = Number.parseFloat(value)
			if (value.endsWith('px') && Number.isFinite(pixels) && pixels > 0) return pixels
		}
		// #endif
		return width
	} catch {
		// 原生节点首次挂载时可能暂时无法同步读取，调用方继续尝试异步量测。
	}
	// #endif
	return 0
}

/** 能观察实际尺寸时忽略纯外观变化。微信和不支持观察器的宿主才监听窗口属性。 */
export function watchTextSize(target: WatchSource<UniElement | null>, styles: WatchSource[], check: () => void) {
	watch(target, (node, _, cleanup) => {
		if (!node) return
		cleanup(observeElementSize(node, check) ?? watch(styles, check, { flush: 'post' }))
	}, { flush: 'post' })
}
