import type { Ref } from 'vue'

export interface Size { width: number, height: number }

interface CanvasLayout {
	fit(extent: number): number
	connect(ctx: CanvasRenderingContext2D): Size
	release(size: Size): void
}

function density() {
	try { return Math.max(1, uni.getWindowInfo().pixelRatio || 1) } catch { return 1 }
}

// #ifdef APP-IOS
// iOS 标准基座退出页面后仍可能持有画布图层。只累计连续卸载的像素，不保留节点。
let retiredPixels = 0, lastRelease = 0
function recentPixels(released = 0) {
	const now = Date.now()
	if (now < lastRelease || now - lastRelease > 3000) retiredPixels = 0
	if (released > 0) {
		retiredPixels += released
		lastRelease = now
	}
	return retiredPixels
}
// #endif

/** 只读画布用布局控制分配，脚本只记录本帧尺寸。其他端直接调整画布像素。 */
export function canvasLayout(style: Ref<string>, refresh: () => void): CanvasLayout {
	// #ifdef APP-ANDROID || APP-IOS
	const dpr = density(), limit = Math.max(1, Math.floor(4096 / dpr))
	let sampling = dpr
	// #ifdef APP-IOS
	let restore: ReturnType<typeof setTimeout> | null = null
	// 约 64 MiB 双缓冲。快速换图先按一倍屏绘制，停留后恢复当前帧的清晰度。
	if (recentPixels() >= 8 * 1024 * 1024) sampling = 1
	// #endif

	/** 首次布局即设上限。超长边按同一比例缩小两轴，再将画面铺回原画框。 */
	function fit(extent: number) {
		const scale = Math.max(dpr / sampling, extent / limit)
		const size = 100 / scale + '%'
		style.value = 'max-width:' + limit + 'px;max-height:' + limit + 'px;width:' + size + ';height:' + size +
			';transform-origin:left top;transform:scale(' + scale + ');'
		return dpr / scale
	}
	fit(0)
	return {
		fit,
		connect() {
			// #ifdef APP-IOS
			if (sampling < dpr) restore = setTimeout(() => {
				sampling = dpr
				refresh()
			}, 750)
			// #endif
			return { width: 0, height: 0 }
		},
		release(pixels) {
			// #ifdef APP-IOS
			if (restore != null) clearTimeout(restore)
			recentPixels(pixels.width * pixels.height)
			// #endif
		}
	}
	// #endif
	// #ifndef APP-ANDROID || APP-IOS
	return {
		fit: (extent: number) => Math.min(density(), 4096 / Math.max(extent, 1)),
		connect: ctx => ctx.canvas,
		release(canvas) { canvas.width = canvas.height = 1 }
	}
	// #endif
}
