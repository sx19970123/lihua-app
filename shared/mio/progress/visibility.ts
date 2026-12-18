import { ref, watch, type ComponentPublicInstance, type Ref } from 'vue'
// #ifdef MP-WEIXIN
import { weixinScope } from '@/utils/mio/components/measure'
// #endif
// #ifdef APP
import { readElementRect, validBox, type ElementBox } from '@/utils/mio/components/measure'
// #endif

// 组件接近视口时提前恢复动效，单位 px。
const BUFFER = 64

// #ifdef APP
/** 按页面可用窗口判断，布局或窗口尚未就绪时返回未知。 */
function nearWindow(box: ElementBox | null): boolean | null {
	if (!validBox(box)) return null
	try {
		const { windowWidth, windowHeight } = uni.getWindowInfo()
		if (!Number.isFinite(windowWidth) || !Number.isFinite(windowHeight) || windowWidth <= 0 || windowHeight <= 0) return null
		return box.left < windowWidth + BUFFER && box.left + box.width > -BUFFER
			&& box.top < windowHeight + BUFFER && box.top + box.height > -BUFFER
	} catch {
		return null
	}
}
// #endif

/** 循环动效或连续上报时才跟踪进度组件。微信使用组件内选择器，未知可见性时保持播放。 */
export function useProgressVisibility(rail: Readonly<Ref<UniElement | null>>, active: Readonly<Ref<boolean>>,
	owner?: ComponentPublicInstance | null, selector = '.mio-progress-rail') {
	const inView = ref(true)
	watch([rail, active], ([element, enabled], _, cleanup) => {
		inView.value = true
		if (!element || !enabled) return
		let stale = false
		let dispose: (() => void) | null = null

		/** 拒绝已卸载、停播或换轨之前的异步结果。 */
		function current() {
			return !stale && active.value && element === rail.value
		}

		/** 先作废回调，再释放本轮订阅。 */
		function stop() {
			stale = true
			dispose?.()
			dispose = null
		}
		cleanup(stop)

		// #ifdef APP
		let timer: ReturnType<typeof setTimeout> | null = null
		let failures = 0
		/** 读数返回后才安排下一轮。首次读不到时补测一次，连续失败则保持可见。 */
		async function check() {
			if (!current()) return
			const box = await readElementRect(element)
			if (!current()) return
			const result = nearWindow(box)
			inView.value = result ?? true
			failures = result == null ? failures + 1 : 0
			if (failures < 2) timer = setTimeout(check, 250)
		}
		dispose = () => { if (timer != null) clearTimeout(timer) }
		check()
		// #endif

		// #ifdef WEB || MP-WEIXIN
		try {
			// #ifdef WEB
			if (typeof IntersectionObserver === 'undefined' || typeof Element === 'undefined' || !(element instanceof Element)) return
			const webObserver = new IntersectionObserver(entries => {
				if (current() && entries.length) inView.value = entries[entries.length - 1].isIntersecting !== false
			}, { rootMargin: BUFFER + 'px' })
			dispose = () => webObserver.disconnect()
			webObserver.observe(element)
			// #endif
			// #ifdef MP-WEIXIN
			if (!owner) return
			// 初始比例按可见处理，使挂载时已在屏外的节点也能收到通知。
			const observer = uni.createIntersectionObserver(weixinScope(owner), { initialRatio: 1, thresholds: [0, 0.001] })
			if (!observer) return
			dispose = () => observer.disconnect()
			observer.relativeToViewport({ left: BUFFER, right: BUFFER, top: BUFFER, bottom: BUFFER })
				.observe(selector, entry => {
					if (current()) inView.value = !Number.isFinite(entry.intersectionRatio) || entry.intersectionRatio > 0
				})
			// #endif
		} catch {
			stop()
			inView.value = true
		}
		// #endif
	}, { immediate: true, flush: 'post' })
	return inView
}
