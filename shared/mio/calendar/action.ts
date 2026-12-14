import { ref, watch } from 'vue'

/** 在实际接收业务插槽的组件里判断面板，避免微信把转发的空插槽识别成面板。 */
export function useCalendarAction(
	props: { showAction?: boolean, mode?: string, precision?: string },
	hasPanel: () => boolean,
	notify: () => void
) {
	const actionOpen = ref(false)

	function closeAction() {
		actionOpen.value = false
	}

	function toggleAction() {
		if (!props.showAction) return
		if (actionOpen.value) closeAction()
		else if (hasPanel()) actionOpen.value = true
		else notify()
	}

	watch([() => props.showAction, () => props.mode, () => props.precision], closeAction)
	return { actionOpen, toggleAction, closeAction }
}
