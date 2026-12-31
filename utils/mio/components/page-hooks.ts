import { getCurrentInstance, ref, watch, type ComponentInternalInstance, type Ref } from 'vue'

/** 所属页来自组件实例，切页期间可能与页面栈顶不同。 */
export function componentPage() {
	const proxy = getCurrentInstance()?.proxy as { $page?: UniPage } | null | undefined
	return proxy?.$page
}

/** Web 根实例跨页共用，页面钩子按所在页面区分。 */
export function pageHookKey() {
	// #ifdef WEB
	return componentPage()
	// #endif
	// #ifndef WEB
	return getCurrentInstance()?.root
	// #endif
}

/** Web Vapor 会在注册组件卸载时移除回调。按页面复用的钩子应由页面自身持有。 */
export function pageHookTarget(): ComponentInternalInstance | undefined {
	// #ifdef WEB
	return componentPage()?.vm?.$
	// #endif
	// #ifndef WEB
	return undefined
	// #endif
}

type Register = (listener: () => void, target?: ComponentInternalInstance) => void

/** 组件卸载时 Vue 自动解除订阅，滚动与尺寸通知各自独立。 */
function pageEvent() {
	const signals = new WeakMap<object, Ref<number>>()
	return (register: Register, listener: () => void, flush: 'sync' | 'post' = 'post') => {
		const key = pageHookKey()
		let signal = key && signals.get(key)
		if (!signal) {
			const count = ref(0)
			if (key) signals.set(key, count)
			register(() => { count.value++ }, pageHookTarget())
			signal = count
		}
		// 直接传给 watch。额外包一层闭包会让页面回调同时持有第一个组件的 listener。
		watch(signal, listener, { flush })
	}
}

export const watchPageResize = pageEvent()
// #ifndef WEB
export const watchPageScroll = pageEvent()
// #endif
