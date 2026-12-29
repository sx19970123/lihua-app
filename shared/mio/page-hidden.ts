import { getCurrentInstance, onBeforeUnmount, ref, watch, type ComponentInternalInstance, type Ref } from 'vue'
import { pageHookTarget } from '@/utils/mio/components/page-hooks'

type PageHook = (callback: () => void, target?: ComponentInternalInstance) => void
const visibility = new WeakMap<object, Readonly<Ref<boolean>>>()

// 异步数据可能在离页后才挂载第一个组件，此时已错过 onPageHide。
function initiallyHidden(page?: object | null) {
	// #ifdef WEB
	if (typeof document !== 'undefined' && document.hidden) return true
	// #endif
	if (!page) return false
	const pages = getCurrentPages()
	// 新页面在 setup 时可能尚未入栈，只判断明确被其他页面覆盖的情况。
	return pages.some((item, index) => item === page && index < pages.length - 1)
}

/** 页面钩子可能比组件活得久。每页只登记一次，回调只持有标记，组件卸载时由 Vue 解除订阅。 */
export function usePageHidden(onHide: PageHook, onShow: PageHook): Readonly<Ref<boolean>> {
	const instance = getCurrentInstance()
	// Web 的根实例跨页面共用，按所在页面区分。
	// #ifdef WEB
	const key = instance?.proxy?.$page
	// #endif
	// #ifndef WEB
	const key = instance?.root
	// #endif
	const existing = key && visibility.get(key)
	if (existing) return existing
	const hidden = ref(false)
	if (key) visibility.set(key, hidden)
	const target = pageHookTarget()
	onHide(() => { hidden.value = true }, target)
	onShow(() => { hidden.value = false }, target)
	// 子组件注册 onPageShow 时运行时会立即回调一次，注册完成后再核对页面栈。
	hidden.value = initiallyHidden(instance?.proxy?.$page)
	return hidden
}

/** 后台挂载时立即暂停，离页和卸载时同步撤销本组件的交互。 */
export function usePageActivity(onHide: PageHook, onShow: PageHook, activity: { suspend(): void, resume?(): void }) {
	watch(usePageHidden(onHide, onShow), hidden => {
		if (hidden) activity.suspend()
		else activity.resume?.()
	}, { immediate: true, flush: 'sync' })
	onBeforeUnmount(activity.suspend)
}
