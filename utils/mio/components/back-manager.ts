import { getCurrentInstance, onScopeDispose, watch } from 'vue'
import type { BackBehavior } from './overlay-layer'
import { pageHookTarget } from './page-hooks'

export type { BackBehavior } from './overlay-layer'

type BackEntry = {
	behavior : () => BackBehavior | null
	close : () => void
	priority : number
	swipeBehavior : () => BackBehavior | null
}

type PageBackState = {
	active : BackEntry[]
	swipeOverride : {
		original : SwipeBackStyle
		applied : BackBehavior | null
	} | null
}

type SwipeBackStyle = {
	disableSwipeBack : boolean
	swipeBackAsBackPress : boolean
}

const pages = new WeakMap<UniPage, PageBackState>()

/** 优先级相同时，最近打开的浮层先处理返回。 */
function getTopEntry(entries : BackEntry[], read : (entry : BackEntry) => BackBehavior | null) {
	let top : BackEntry | null = null
	let behavior : BackBehavior | null = null
	for (let index = entries.length - 1; index >= 0; index--) {
		const entry = entries[index]
		if (top != null && entry.priority <= top.priority) continue
		const action = read(entry)
		if (action == null) continue
		top = entry
		behavior = action
	}
	return { top, behavior }
}

// #ifdef APP || WEB
/** 返回事件挂在页面上。回调只保留该页的活动列表，浮层重挂时复用。 */
function pageBackState(page : UniPage) : PageBackState {
	const existing = pages.get(page)
	if (existing) return existing
	const state : PageBackState = { active: [], swipeOverride: null }
	pages.set(page, state)
	onBackPress(() : boolean => {
		const { top, behavior } = getTopEntry(state.active, item => item.behavior())
		if (behavior === 'close') top?.close()
		return behavior === 'close' || behavior === 'block'
	}, pageHookTarget())
	return state
}
// #endif

// #ifdef APP-IOS
/** 顶层变化时同步侧滑策略，所有阻挡消失后恢复页面原值。 */
function syncSwipeBack(page : UniPage, state : PageBackState) {
	const { behavior } = getTopEntry(state.active, entry => entry.swipeBehavior())
	if (behavior == null || behavior === 'navigate') {
		const override = state.swipeOverride
		if (override == null) return
		state.swipeOverride = null
		page.setPageStyle({
			disableSwipeBack: override.original.disableSwipeBack,
			swipeBackAsBackPress: override.original.swipeBackAsBackPress
		})
		return
	}

	let override = state.swipeOverride
	if (override == null) {
		const style = page.getPageStyle()
		override = {
			original: {
				disableSwipeBack: style.getBoolean('disableSwipeBack') ?? false,
				swipeBackAsBackPress: style.getBoolean('swipeBackAsBackPress') ?? false
			},
			applied: null
		}
		state.swipeOverride = override
	}
	if (override.applied === behavior) return
	override.applied = behavior
	page.setPageStyle({
		disableSwipeBack: behavior === 'block',
		swipeBackAsBackPress: behavior === 'close'
	})
}
// #endif

// 在页面或组件的 setup 中接入，priority 与弹层显示层级保持一致。
export function useBackManager(
	isActive : () => boolean,
	behavior : () => BackBehavior | null,
	close : () => void,
	priority : number = 0,
	swipeBehavior : () => BackBehavior | null = behavior
) {
	// #ifdef APP || WEB
	const proxy = getCurrentInstance()?.proxy as { $page ?: UniPage } | null | undefined
	const page = proxy?.$page
	if (page == null) return

	const state = pageBackState(page)
	let entry : BackEntry | null = { behavior, close, priority, swipeBehavior }

	function setActive(active : boolean) {
		if (entry == null) return
		if (active) {
			state.active.push(entry)
		} else {
			const index = state.active.indexOf(entry)
			if (index < 0) return
			state.active.splice(index, 1)
		}
		// #ifdef APP-IOS
		syncSwipeBack(page, state)
		// #endif
	}
	watch(isActive, setActive, { immediate: true, flush: 'sync' })

	// #ifdef APP-IOS
	watch(swipeBehavior, () => syncSwipeBack(page, state), { flush: 'sync' })
	// #endif

	onScopeDispose(() => {
		setActive(false)
		// 页面回调可与首次注册共用闭包，释放浮层的行为和关闭函数。
		entry = null
	})
	// #endif
}
