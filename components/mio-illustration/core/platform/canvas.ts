import { nextTick, type ComponentPublicInstance, type Ref } from 'vue'
import { observeElementSize, readElementRect } from '@/utils/mio/components/measure'
// #ifdef MP-WEIXIN
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
import type { Movie } from '../svg/model'
import type { Surface } from '../player'
import { painter } from './paint'
import { canvasLayout, type Size } from './canvas-layout'

/** 微信通过组件内查询取布局，App 和 Web 使用根元素的异步量测。 */
function measure(owner: ComponentPublicInstance, element: UniElement | null, id: string): Promise<Size | null> {
	// #ifdef MP-WEIXIN
	return new Promise(resolve => {
		uni.createSelectorQuery().in(weixinScope(owner)).select('#' + id).boundingClientRect().exec(result => {
			resolve(result[0] as Size | null)
		})
	})
	// #endif
	// #ifndef MP-WEIXIN
	return readElementRect(element)
	// #endif
}

/** 画布只在动态文件被选中后挂载。换源期间旧的异步量测不能修改新节点。 */
export function mountCanvas(id: string, movie: Movie, owner: ComponentPublicInstance, root: UniElement | null,
	ready: (surface: Surface) => void, failed: (reason: unknown) => void, style: Ref<string>) {
	let disposed = false, started = false
	let element: Size | null = null
	let draw: ReturnType<typeof painter> | null = null
	let disconnect: (() => void) | null = null
	let sequence = 0, time = 0
	let retry: ReturnType<typeof setTimeout> | null = null
	const layout = canvasLayout(style, refresh)

	/** 停止补测和重绘，在允许改写尺寸的平台归还像素缓存。 */
	function dispose() {
		if (disposed) return
		disposed = true
		if (retry != null) clearTimeout(retry)
		disconnect?.()
		if (element) layout.release(element)
		element = null
		draw = null
	}
	/** 停播后的尺寸变化仍重绘当前帧。 */
	function render(seconds: number) {
		time = seconds
		if (element && draw) draw(time, element.width, element.height)
	}
	/** 无可用上下文时及时通知宿主。 */
	function fail(reason: unknown) {
		if (disposed) return
		dispose()
		failed(reason)
	}
	/** 捕捉布局生效晚于节点创建的情况，隐藏容器恢复尺寸时再画。 */
	async function resize(attempt: number) {
		if (disposed || !element) return
		const revision = ++sequence
		try {
			const box = await measure(owner, root, id)
			if (revision !== sequence || disposed) return
			if (!box || !(box.width > 0 && box.height > 0)) {
				if (!started && attempt < 3) {
					retry = setTimeout(() => resize(attempt + 1), 32 * (attempt + 1))
					return
				}
				if (started) return
				if (box == null) throw new Error('未取得 SVG 画布尺寸')
			}
			const previous = style.value
			const ratio = layout.fit(Math.max(box.width, box.height))
			if (previous !== style.value) {
				await nextTick()
				await readElementRect(root)
				if (revision !== sequence || disposed) return
			}
			const width = Math.max(1, Math.round(box.width * ratio)), height = Math.max(1, Math.round(box.height * ratio))
			if (started && element.width === width && element.height === height) return
			element.width = width
			element.height = height
			if (started) render(time)
			else {
				started = true
				ready({ renderer: 'canvas', render, dispose })
			}
		} catch (reason) { fail(reason) }
	}
	/** 合并初始化补测和外部样式更新。 */
	function refresh() {
		if (retry != null) clearTimeout(retry)
		resize(0)
	}
	/** 对齐 Vue 更新，避免在上一轮同名节点上取上下文。 */
	function connect() {
		if (disposed) return
		try {
			uni.createCanvasContextAsync({
				id, component: owner, fail,
				success: context => {
					if (disposed) return
					try {
						const ctx = context.getContext('2d')
						if (!ctx) throw new Error('无法创建 SVG 画布')
						element = layout.connect(ctx)
						draw = painter(ctx, movie)
						// #ifdef MP-WEIXIN
						// 小程序运行时提供窗口事件，uni-app x 的公共声明没有这两个方法。
						const events = uni as typeof uni & {
							onWindowResize(fn: () => void): void
							offWindowResize(fn: () => void): void
						}
						events.onWindowResize(refresh)
						disconnect = () => events.offWindowResize(refresh)
						// #endif
						// #ifndef MP-WEIXIN
						disconnect = root ? observeElementSize(root, refresh) : null
						// #endif
						refresh()
					} catch (reason) { fail(reason) }
				}
			})
		} catch (reason) { fail(reason) }
	}
	nextTick(connect)
	return { dispose, refresh }
}
