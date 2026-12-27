import { nextTick, type ComponentPublicInstance } from 'vue'
import { readElementRect } from '@/utils/mio/components/measure'

type Size = { width: number, height: number }
const MEASURE_TIMEOUT = 200

/** 在微信端等待当前实例的视图提交，避免先量到上一轮插槽。 */
export async function afterLayout(host?: ComponentPublicInstance | null) {
	// #ifdef MP-WEIXIN
	await Promise.resolve()
	if (host?.$nextTick) {
		try {
			await host.$nextTick()
			return
		} catch {
			// 宿主在页面切换期间不可用时交给 Vue 队列。
		}
	}
	// #endif
	await nextTick()
}

/** 尺寸监听与手动量测共用校验。宽度为零时祖先仍可能处于隐藏态。 */
function usable(rect?: Size | null): rect is Size {
	return rect != null && Number.isFinite(rect.width) && rect.width > 0
		&& Number.isFinite(rect.height) && rect.height >= 0
}

/** Web 读取布局尺寸，避免把祖先缩放后的可见高度写回布局。 */
async function readSize(node: UniElement) {
	// #ifdef WEB
	const width = node.offsetWidth, height = node.offsetHeight
	if (width > 0 && Number.isFinite(height)) return { width, height }
	// #endif
	return readElementRect(node)
}

/** 每次挂载独立跟踪节点，尺寸通知优先于更早发出的异步量测。 */
export function observeHeight(node: UniElement, accept: (height: number) => void, unavailable: () => void) {
	let disconnect: (() => void) | undefined
	let timer: ReturnType<typeof setTimeout> | undefined
	let stopped = false
	let pending = false
	let revision = 0

	/** 丢弃过期读数，同时释放超时兜底。 */
	function invalidate() {
		revision++
		if (timer != null) clearTimeout(timer)
		timer = undefined
		pending = false
	}

	/** 在途只保留一次后续读取，过期结果不能改变目标高度。 */
	function measure() {
		if (stopped) return
		if (timer != null) {
			pending = true
			return
		}
		const turn = ++revision
		/** 无效布局、拒绝和超时均允许下次重测。 */
		function complete(rect?: Size | null) {
			if (turn !== revision) return
			const repeat = pending
			invalidate()
			if (repeat) return measure()
			if (usable(rect)) accept(rect.height)
			else unavailable()
		}
		timer = setTimeout(complete, MEASURE_TIMEOUT)
		readSize(node).then(complete, () => complete())
	}

	// #ifdef APP || WEB
	try {
		const observer = new UniResizeObserver((entries: UniResizeObserverEntry[]) => {
			const rect = entries[0]?.contentRect
			if (stopped || !usable(rect)) return
			invalidate()
			accept(rect.height)
		})
		observer.observe(node)
		disconnect = () => observer.disconnect()
	} catch {
		// 尺寸监听不可用时，保留插槽更新和显式刷新路径。
	}
	// #endif

	/** 关闭、离页或替换内容层后停止接收所有旧通知。 */
	function stop() {
		stopped = true
		invalidate()
		disconnect?.()
	}

	return { measure, stop, invalidate, observing: disconnect != null }
}
