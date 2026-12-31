import { computed, shallowRef } from 'vue'
import type { MioContextMenuProps } from '../types'
import type { MioMenuOption, MioMenuOptions } from '@/components/mio-menu/types'
import { hasMenuEntries } from '@/components/mio-menu/index'
import { onPopoverHoldEnd } from '@/shared/mio/popover/hold'

type Target = 'panel' | 'native'
type Owner = { card: unknown, target: Target }
type Events = {
	open(value: unknown): void
	close(value: unknown): void
	preview(value: unknown): void
	select(value: unknown, option: MioMenuOption): void
	expand(value: unknown, option: MioMenuOption): void
}

/** 只有确实没有可展示项时才反馈空菜单。 */
function menuStatus(items: MioMenuOptions | null) {
	if (items == null) return 'unavailable'
	return hasMenuEntries(items) ? 'ready' : 'empty'
}

/** 当前卡片独占一次会话。用会话身份区分同一张卡的两次长按。 */
export function createContextSession(props: MioContextMenuProps, events: Events) {
	const active = shallowRef<Owner | null>(null)
	const pending = shallowRef<Owner | null>(null)

	/** 取值异常时取消展示，避免误发空菜单反馈。 */
	function readOptions(card: unknown): MioMenuOptions | null {
		const source = props.menuOptions
		if (typeof source !== 'function') return source
		try {
			return source(card)
		} catch (error) {
			console.warn('[mio-context-menu] 获取菜单选项失败', error)
			return null
		}
	}

	// 从按压到展示沿用同一个条目，依赖变化时仍会重新求值。
	const source = computed(() => active.value ?? pending.value)
	const items = computed(() => source.value && readOptions(source.value.card))
	const status = computed(() => menuStatus(items.value))
	const available = computed(() => active.value != null && status.value === 'ready')
	const options = computed(() => active.value == null ? [] : items.value ?? [])

	/** 取消按压只释放尚未交给浮层的条目。 */
	function clearPending() {
		pending.value = null
	}

	/** 在读取原卡尺寸前检查选项，空菜单无需量测。 */
	function isEmpty(card: unknown) {
		const owner = active.value
		if (owner != null) return owner.target === 'panel' && Object.is(owner.card, card) && status.value === 'empty'
		if (!onPopoverHoldEnd(props.controller, card, clearPending)) return menuStatus(readOptions(card)) === 'empty'
		pending.value ??= { card, target: 'panel' }
		return status.value === 'empty'
	}

	/** 只有长按真正进入展示阶段才发送 open。取消预排版时没有配对事件。 */
	function begin(value: unknown, target: Target) {
		if (active.value != null) return null
		const cached = pending.value
		const owner = cached?.target === target && Object.is(cached.card, value) ? cached : { card: value, target }
		active.value = owner
		clearPending()
		if (!available.value) {
			active.value = null
			return null
		}
		let opened = false
		let committed = false
		return {
			get committed() { return committed },
			open() {
				if (active.value !== owner || opened || !available.value) return
				opened = true
				events.open(value)
			},
			finish() {
				if (active.value !== owner) return
				active.value = null
				if (opened) events.close(value)
			},
			preview() {
				if (active.value !== owner || !opened || committed || !available.value) return
				committed = true
				events.preview(value)
			},
			action(event: 'select' | 'expand', option: MioMenuOption) {
				if (active.value !== owner || !opened || committed || !available.value) return
				if (event === 'select' && option.closeOnSelect !== false) committed = true
				events[event](value, option)
			}
		}
	}
	return { active, options, available, isEmpty, begin }
}

export type ContextSession = ReturnType<typeof createContextSession>
export type ContextPresentation = NonNullable<ReturnType<ContextSession['begin']>>
