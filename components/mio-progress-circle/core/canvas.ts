import { ref, watch, type ComponentPublicInstance, type Ref } from 'vue'

const MAX_RETRIES = 3

/** 同一页允许多张图片同时上传。按实例和 id 定位，获取上下文前先等本轮布局落地。 */
export function useCircleCanvas(owner: ComponentPublicInstance, id: string, side: Readonly<Ref<number>>,
	context: Ref<CanvasRenderingContext2D | null>) {
	// 调整尺寸期间保留原来的遮罩，避免画布交接时图片突然闪亮。
	const available = ref(false)
	watch(side, (size, previous, cleanup) => {
		context.value = null
		if (!size) {
			available.value = false
			return
		}
		let stale = false
		let timer: ReturnType<typeof setTimeout> | null = null
		let attempts = 0
		const current = () => !stale && size === side.value
		cleanup(() => {
			stale = true
			if (timer != null) clearTimeout(timer)
		})
		function retry() {
			if (!current()) return
			if (attempts >= MAX_RETRIES) {
				available.value = false
				return
			}
			timer = setTimeout(open, 16 * 2 ** attempts++)
		}
		function open() {
			if (!current()) return
			try {
				uni.createCanvasContextAsync({
					id, component: owner, fail: retry,
					success(handle) {
						if (!current()) return
						try {
							const ctx = handle.getContext('2d')
							if (!ctx) return retry()
							const ratio = uni.getDeviceInfo().devicePixelRatio ?? 1
							const pixels = Math.max(1, Math.round(size * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1)))
							// #ifdef APP
							// iOS 改尺寸的首帧可能仍是旧位图。等布局追上，再用实际像素重设变换。
							const width = ctx.canvas.width
							if (!(width > 0) || (previous > 0 && Math.abs(width - pixels) > 2 && attempts < MAX_RETRIES)) return retry()
							ctx.setTransform(width / size, 0, 0, width / size, 0, 0)
							// #endif
							// Web 和微信重新设置像素尺寸会清空已有变换。
							// #ifndef APP
							const edge = Math.min(4096, pixels)
							ctx.canvas.width = edge
							ctx.canvas.height = edge
							ctx.scale(edge / size, edge / size)
							// #endif
							context.value = ctx
							available.value = true
						} catch { retry() }
					}
				})
			} catch { retry() }
		}
		open()
	}, { flush: 'post' })
	return available
}
