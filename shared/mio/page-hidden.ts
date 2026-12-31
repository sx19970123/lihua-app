import { onBeforeUnmount, ref, watch, type ComponentInternalInstance, type Ref } from 'vue'
import { componentPage, pageHookKey, pageHookTarget } from '@/utils/mio/components/page-hooks'

type PageHook = (callback: () => void, target?: ComponentInternalInstance) => void
interface PageVisibility {
	/** 页面显隐，初始值包含浏览器标签页的后台状态。 */
	hidden: Readonly<Ref<boolean>>
	/** 只跟随页面栈和页面事件，不把浏览器标签页的初始状态当成离页。 */
	covered: Readonly<Ref<boolean>>
}
const visibility = new WeakMap<object, PageVisibility>()

// 异步数据可能在离页后才挂载第一个组件，此时已错过 onPageHide。
function initiallyCovered(page?: object | null) {
	if (!page) return false
	const pages = getCurrentPages()
	// 新页面在 setup 时可能尚未入栈，只判断明确被其他页面覆盖的情况。
	return pages.some((item, index) => item === page && index < pages.length - 1)
}

/** 每页只登记一次，回调只持有标记，组件卸载时由 Vue 解除订阅。 */
export function usePageVisibility(onHide: PageHook, onShow: PageHook): PageVisibility {
	const key = pageHookKey()
	const existing = key && visibility.get(key)
	if (existing) return existing
	const covered = ref(false)
	let hidden = covered
	const target = pageHookTarget()
	onHide(() => { covered.value = hidden.value = true }, target)
	onShow(() => { covered.value = hidden.value = false }, target)
	// 子组件注册 onPageShow 时运行时会立即回调一次，注册完成后再核对页面栈。
	covered.value = initiallyCovered(componentPage())
	// #ifdef WEB
	// 只有后台标签页首次挂载时，两种初始状态才可能不同。
	if (!covered.value && typeof document !== 'undefined' && document.hidden) hidden = ref(true)
	// #endif
	const state = { hidden, covered }
	if (key) visibility.set(key, state)
	return state
}

/** 后台挂载时立即暂停，页面显示后恢复。 */
export function usePageHidden(onHide: PageHook, onShow: PageHook) {
	return usePageVisibility(onHide, onShow).hidden
}

/** 后台挂载时立即暂停，离页和卸载时同步撤销本组件的交互。 */
export function usePageActivity(onHide: PageHook, onShow: PageHook, activity: { suspend(): void, resume?(): void }) {
	watch(usePageHidden(onHide, onShow), hidden => {
		if (hidden) activity.suspend()
		else activity.resume?.()
	}, { immediate: true, flush: 'sync' })
	onBeforeUnmount(activity.suspend)
}
