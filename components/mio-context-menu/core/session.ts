import { computed, shallowRef } from 'vue'
import type { MioContextMenuProps } from '../types'
import type { MioMenuOption, MioMenuOptions } from '@/components/mio-menu/types'
import { hasMenuEntries } from '@/components/mio-menu/core/layout'

type Events = {
	open(value: unknown): void
	close(value: unknown): void
	preview(value: unknown): void
	select(value: unknown, option: MioMenuOption): void
	expand(value: unknown, option: MioMenuOption): void
}

/** 当前卡片独占一次会话。用会话身份区分同一张卡的两次长按。 */
export function createContextSession(props: MioContextMenuProps, events: Events) {
	const active = shallowRef<{ card: unknown } | null>(null)
	/** 浮起前只检查内容，真正展示时按当前数据重新取值。 */
	function readOptions(card: unknown): MioMenuOptions {
		const source = props.menuOptions
		if (typeof source !== 'function') return source
		try {
			return source(card)
		} catch (error) {
			console.warn('[mio-context-menu] 获取菜单选项失败', error)
			return []
		}
	}
	const options = computed(() => active.value == null ? [] : readOptions(active.value.card))
	const available = computed(() => hasMenuEntries(options.value))

	/** 只检查当前按住的卡片，加载占位也可以打开。 */
	function canPreview(card: unknown) {
		return active.value == null && hasMenuEntries(readOptions(card))
	}

	/** 只有长按真正进入展示阶段才发送 open。取消预排版时没有配对事件。 */
	function begin(value: unknown) {
		if (active.value != null) return null
		const owner = { card: value }
		active.value = owner
		if (!available.value) {
			active.value = null
			return null
		}
		let opened = false
		let committed = false
		return {
			open() {
				if (active.value !== owner || opened) return
				opened = true
				events.open(value)
			},
			finish() {
				if (active.value !== owner) return
				active.value = null
				if (opened) events.close(value)
			},
			preview() {
				if (active.value !== owner || !opened || committed) return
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
	return { active, options, available, canPreview, begin }
}

export type ContextSession = ReturnType<typeof createContextSession>
export type ContextPresentation = NonNullable<ReturnType<ContextSession['begin']>>
