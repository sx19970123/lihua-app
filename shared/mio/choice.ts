import { computed, type Slots, type StyleValue } from 'vue'
import type { MIO_ICON_SIZE } from '@/utils/mio/tokens'
import { usePressFeedback } from '@/utils/mio/components/press-feedback'
import { normalizeStyleObject } from '@/utils/mio/components/style'

type ChoiceProps = {
	variant?: 'default' | 'list'
	iconPosition?: 'left' | 'right'
	direction?: 'horizontal' | 'vertical'
	size?: keyof typeof MIO_ICON_SIZE
	disabled?: boolean
	readonly?: boolean
}

/** 组和选项读取同一份响应式属性。自定义插槽接管布局时沿用普通选项。 */
export function choiceGroup(props: Readonly<ChoiceProps>, slots: Slots) {
	return {
		props,
		listIconPosition: () => props.variant === 'list' && !slots.custom ? props.iconPosition ?? 'right' : null
	}
}

export type ChoiceGroup = ReturnType<typeof choiceGroup>

/** 仅普通选项需要自己的布局和按压状态，列表选项交给 ListItem。 */
export function usePlainChoice(props: { rootStyle?: StyleValue }, group: ChoiceGroup | null, disabled: () => boolean) {
	const resolvedRootStyle = computed(() => normalizeStyleObject(props.rootStyle))
	const horizontal = group != null && computed(() => group.props.direction === 'horizontal')
	// #ifndef WEB
	let cancelledAt = 0
	// #endif
	const { pressed, suppressed, start, move, end, cancelTouch } = usePressFeedback({
		disabled,
		// #ifndef WEB
		onFeedback(phase) {
			if (phase !== 'start' && suppressed.value) cancelledAt = Date.now()
		}
		// #endif
	})

	/** 滚动后可能补发 click。鼠标、键盘和稍后的读屏激活无需新的 touchstart。 */
	function cancelled(event?: UniPointerEvent) {
		if (!suppressed.value) return false
		// #ifdef WEB
		const pointer = event as PointerEvent | undefined
		return pointer?.pointerType != null ? pointer.pointerType === 'touch' : pointer?.detail !== 0
		// #endif
		// #ifndef WEB
		return Date.now() - cancelledAt < 500
		// #endif
	}

	return { resolvedRootStyle, horizontal, pressed, startPress: start, movePress: move, endPress: end, cancelTouch, cancelled }
}
