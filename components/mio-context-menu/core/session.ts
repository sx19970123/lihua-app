import { computed, shallowRef } from 'vue'
import type { MioContextMenuProps } from '../types'
import type { MioMenuOption, MioMenuOptions } from '@/components/mio-menu/types'
import { hasMenuEntries } from '@/components/mio-menu/index'

type Target = 'panel' | 'native'
type Events = {
	open(value: unknown): void
	close(value: unknown): void
	preview(value: unknown): void
	select(value: unknown, option: MioMenuOption): void
	expand(value: unknown, option: MioMenuOption): void
}

/** 当前卡片独占一次会话。用会话身份区分同一张卡的两次长按。 */
export function createContextSession(props: MioContextMenuProps, events: Events) {
	const active = shallowRef<{ card: unknown, target: Target } | null>(null)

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

	// 每个宿主只建一组选项计算。Vue 3.4 在按下回调里创建的 computed 不会随组件卸载。
	const options = computed(() => active.value == null ? [] : readOptions(active.value.card) ?? [])
	const available = computed(() => hasMenuEntries(options.value))

	/** 已预排版时复用当前选项，避免重复调用数据源。 */
	function isEmpty(card: unknown) {
		const owner = active.value
		if (owner != null) return owner.target === 'panel' && Object.is(owner.card, card) && !available.value
		const items = readOptions(card)
		return items != null && !hasMenuEntries(items)
	}

	/** 只有长按真正进入展示阶段才发送 open。取消预排版时没有配对事件。 */
	function begin(value: unknown, target: Target) {
		if (active.value != null) return null
		const owner = { card: value, target }
		active.value = owner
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
