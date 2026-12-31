import { ref, watch, type ComponentPublicInstance, type Ref } from 'vue'
import type { ElementBox } from '@/utils/mio/components/measure'
// #ifdef MP-WEIXIN
import { weixinScope } from '@/utils/mio/components/measure'

type WeixinScope = ComponentPublicInstance & {
	createIntersectionObserver?: (options: { initialRatio: number, thresholds: number[] }) => ReturnType<typeof uni.createIntersectionObserver>
}
// #endif
// #ifdef APP
import { readElementRect, validBox } from '@/utils/mio/components/measure'
// #endif

// 组件接近视口时提前恢复动效，单位 px。
const BUFFER = 64

interface VisibilityOptions {
	waitForEntry?: boolean
	/** 在可见区域外提前启动的距离，严格按窗口判定时传 0。 */
	buffer?: number
	/** App 已经要读取布局的组件可以复用同一次异步量测。 */
	measure?: () => Promise<ElementBox | null>
}

// #ifdef APP
interface Viewport { width: number, height: number }
type Check = () => void
const pending = new Map<Check, boolean>()
let timer: ReturnType<typeof setTimeout> | null = null
let snapshot: Viewport | null | undefined

/** 同一批挂载或复测共享窗口读数。下一个批次重新读取，适应横竖屏和分屏变化。 */
function viewport(): Viewport | null {
	if (snapshot !== undefined) return snapshot
	snapshot = null
	Promise.resolve().then(() => { snapshot = undefined })
	try {
		const { windowWidth, windowHeight } = uni.getWindowInfo()
		if (Number.isFinite(windowWidth) && Number.isFinite(windowHeight) && windowWidth > 0 && windowHeight > 0) {
			snapshot = { width: windowWidth, height: windowHeight }
		}
	} catch { /* 窗口尚未就绪 */ }
	return snapshot
}

/** 只调度量测已经返回的节点。远离窗口且位置稳定时跳过一轮。 */
function schedule() {
	if (timer !== null || !pending.size) return
	timer = setTimeout(() => {
		timer = null
		for (const [check, skip] of pending) {
			if (skip) pending.set(check, false)
			else {
				pending.delete(check)
				check()
			}
		}
		schedule()
	}, 250)
}

function intersects(box: ElementBox, view: Viewport, margin: number) {
	return box.left < view.width + margin && box.left + box.width > -margin
		&& box.top < view.height + margin && box.top + box.height > -margin
}

/** App 5.41 起由组件内的观察器通知出入屏。旧基座、挂载失败或没有首报时恢复量测。 */
function observeApp(owner: ComponentPublicInstance, selector: string, buffer: number,
	report: (visible: boolean) => void, fallback: () => void) {
	let observer: ReturnType<typeof uni.createIntersectionObserver> | null = null
	let closed = false
	// 最多等旧调度的两个周期。收到首报后不再唤醒脚本。
	let timeout: ReturnType<typeof setTimeout> | null = setTimeout(fail, 500)
	function stopWaiting() {
		if (timeout == null) return
		clearTimeout(timeout)
		timeout = null
	}
	function close() {
		if (closed) return
		closed = true
		stopWaiting()
		try { observer?.disconnect() } catch { /* 页面已释放 */ }
		observer = null
	}
	function fail() {
		if (closed) return
		close()
		fallback()
	}
	try {
		// 从中间比例起算，完全可见和完全离屏都能触发首次通知。
		observer = uni.createIntersectionObserver(owner, { initialRatio: 0.5, thresholds: [0, 0.001, 0.5, 1] })
		observer.relativeToViewport({ left: buffer, right: buffer, top: buffer, bottom: buffer })
			.observe(selector, entry => {
				if (closed) return
				const ratio = entry?.intersectionRatio
				if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) return fail()
				// #ifdef APP-IOS
				// Vapor 浮层内的可见节点首报可能是全零矩形，改用实际节点量测，避免误停正在播放的动效。
				// 公共声明只有四条边，iOS 回调提供的宽高属于可选读数。
				const box: Partial<ElementBox> = entry.boundingClientRect
				if (timeout != null && ratio === 0 && box?.width === 0 && box.height === 0) return fail()
				// #endif
				stopWaiting()
				report(ratio > 0)
			})
	} catch { fail() }
	return closed ? null : close
}

/** 一次性退场前确认元素仍在窗口内，静止等待期间无需保持轮询。 */
export function progressInWindow(box: ElementBox | null) {
	const view = viewport()
	return validBox(box) && (!view || intersects(box, view, 0))
}
// #endif

/** 只在动效生效期间跟踪视口。有观察器的循环动效可等首次相交通知再起播，避免给离屏节点提交动画。 */
export function useProgressVisibility(rail: Readonly<Ref<UniElement | null>>, active: Readonly<Ref<boolean>>,
	owner?: ComponentPublicInstance | null, selector = '.mio-progress-rail', options?: VisibilityOptions) {
	const waitForEntry = options?.waitForEntry === true
	const buffer = options?.buffer ?? BUFFER
	const inView = ref(!waitForEntry)
	watch([rail, active], ([element, enabled], _, cleanup) => {
		if (!element || !enabled) {
			inView.value = !waitForEntry
			return
		}
		inView.value = !waitForEntry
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
		let failures = 0
		let distant: ElementBox | null = null
		/** 读数返回后才安排下一轮。首次读不到时补测一次，连续失败则保持可见。 */
		async function check() {
			if (!current()) return
			const view = viewport()
			const box = await (options?.measure?.() ?? readElementRect(element))
			if (!current()) return
			let skip = false
			if (view && validBox(box)) {
				failures = 0
				inView.value = intersects(box, view, buffer)
				const far = !intersects(box, view, Math.max(buffer, view.height / 2))
				skip = far && distant?.top === box.top && distant.left === box.left
				distant = far ? box : null
			} else {
				distant = null
				inView.value = true
				if (++failures >= 2) return
			}
			if (!current()) return
			pending.set(check, skip)
			schedule()
		}
		function poll() {
			if (!current()) return
			inView.value = true
			dispose = () => {
				pending.delete(check)
				if (!pending.size && timer !== null) {
					clearTimeout(timer)
					timer = null
				}
			}
			check()
		}
		if (owner && typeof uni.createIntersectionObserver === 'function') {
			const close = observeApp(owner, selector, buffer, visible => {
				if (current()) inView.value = visible
			}, poll)
			if (close) dispose = close
		} else poll()
		// #endif

		// #ifdef WEB || MP-WEIXIN
		try {
			// #ifdef WEB
			if (typeof IntersectionObserver === 'undefined' || typeof Element === 'undefined' || !(element instanceof Element)) {
				inView.value = true
				return
			}
			const webObserver = new IntersectionObserver(entries => {
				if (current() && entries.length) inView.value = entries[entries.length - 1].isIntersecting !== false
			}, { rootMargin: buffer + 'px' })
			dispose = () => webObserver.disconnect()
			webObserver.observe(element)
			// #endif
			// #ifdef MP-WEIXIN
			if (!owner) {
				inView.value = true
				return
			}
			// 微信全局接口可能在页面中查找组件内部的选择器。优先由原生组件实例观察自身节点。
			const scope = weixinScope(owner) as WeixinScope
			const local = scope.createIntersectionObserver?.({ initialRatio: 0.5, thresholds: [0, 0.001, 0.5, 1] })
			const observer = local ?? uni.createIntersectionObserver(owner, { initialRatio: 1, thresholds: [0, 0.001] })
			if (!local) inView.value = true
			if (!observer) return
			// 恰好与初始比例相同的节点可能没有首报。只在等待入屏时做一次兜底。
			let timeout: ReturnType<typeof setTimeout> | null = local && waitForEntry ? setTimeout(() => {
				timeout = null
				if (current()) inView.value = true
			}, 500) : null
			function stopWaiting() {
				if (timeout != null) clearTimeout(timeout)
				timeout = null
			}
			dispose = () => {
				stopWaiting()
				observer.disconnect()
			}
			observer.relativeToViewport({ left: buffer, right: buffer, top: buffer, bottom: buffer })
				.observe(selector, entry => {
					stopWaiting()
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
