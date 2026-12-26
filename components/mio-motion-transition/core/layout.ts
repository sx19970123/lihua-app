import { nextTick, type ComponentPublicInstance } from 'vue'
import { readElementRect } from '@/utils/mio/components/measure'

// 限制插槽隐藏或停在半途等待布局的时间。
const MEASURE_TIMEOUT_MS = 160

/** 微信单个 view 的 key 只是普通属性。先提交 wx:if 移除，再允许 after-leave 同步重开。 */
export function transitionLayout(host?: ComponentPublicInstance | null) {
	// #ifdef MP-WEIXIN
	/** 先让本次渲染入队，再只等待当前实例，避免其他页面未返回的 setData 阻塞。 */
	async function afterRender(task: () => void) {
		await Promise.resolve()
		await (host?.$nextTick?.() ?? nextTick())
		task()
	}
	return { afterRender, afterRemoval: afterRender }
	// #endif
	// #ifndef MP-WEIXIN
	return { afterRender: nextTick, afterRemoval: (task: () => void) => task() }
	// #endif
}

/** 只接收本轮第一次返回的高度。取消和超时都要释放计时器并忽略晚到的布局。 */
export function measureSlideHeight(node: UniElement, done: (height: number) => void) {
	let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => finish(0), MEASURE_TIMEOUT_MS)

	/** 反向或卸载时终止等待，不触发显隐回调。 */
	function cancel() {
		if (timer != null) clearTimeout(timer)
		timer = null
	}

	/** 高度为零时由调用方直接完成本次显隐。 */
	function finish(height: number) {
		if (timer == null) return
		cancel()
		done(Number.isFinite(height) && height > 0 ? height : 0)
	}

	readElementRect(node).then(box => finish(box?.height ?? 0))
	return cancel
}
