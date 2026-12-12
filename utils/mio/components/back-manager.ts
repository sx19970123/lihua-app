import { getCurrentInstance, onUnmounted, watch } from 'vue'

export type BackBehavior = 'block' | 'close' | 'navigate'

type BackEntry = {
	behavior : () => BackBehavior | null
	close : () => void
	priority : number
	swipeBehavior : () => BackBehavior | null
}

type PageBackState = {
	listeners : BackEntry[]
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

const pages = new Map<UniPage, PageBackState>()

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

// #ifdef APP-IOS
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
	const page = getCurrentInstance()?.proxy?.$page as UniPage | null | undefined
	if (page == null) return

	const state : PageBackState = pages.get(page) ?? { listeners: [], active: [], swipeOverride: null }
	pages.set(page, state)
	const entry : BackEntry = { behavior, close, priority, swipeBehavior }
	state.listeners.push(entry)

	const stop = watch(isActive, (active : boolean) => {
		if (active) {
			state.active.push(entry)
		} else {
			state.active = state.active.filter(item => item !== entry)
		}
		// #ifdef APP-IOS
		syncSwipeBack(page, state)
		// #endif
	}, { immediate: true, flush: 'sync' })

	// #ifdef APP-IOS
	watch(swipeBehavior, () => syncSwipeBack(page, state), { flush: 'sync' })
	// #endif

	onBackPress(() : boolean => {
		// 由首个仍挂载的接入方分发一次，组件卸载后由下一位接手。
		if (state.listeners[0] !== entry) return false

		const { top, behavior } = getTopEntry(state.active, item => item.behavior())
		if (behavior === 'close') top?.close()
		return behavior === 'close' || behavior === 'block'
	})

	onUnmounted(() => {
		stop()
		state.active = state.active.filter(item => item !== entry)
		state.listeners = state.listeners.filter(item => item !== entry)
		// #ifdef APP-IOS
		syncSwipeBack(page, state)
		// #endif
		if (state.listeners.length === 0) pages.delete(page)
	})
	// #endif
}
