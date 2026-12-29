import { getCurrentInstance, type ComponentInternalInstance } from 'vue'

/** Web Vapor 会在注册组件卸载时移除回调。按页面复用的钩子应由页面自身持有。 */
export function pageHookTarget(): ComponentInternalInstance | undefined {
	// #ifdef WEB
	const proxy = getCurrentInstance()?.proxy as { $page?: UniPage } | null | undefined
	return proxy?.$page?.vm?.$
	// #endif
	// #ifndef WEB
	return undefined
	// #endif
}
