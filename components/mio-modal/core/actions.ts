import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import { readElementRect } from '@/utils/mio/components/measure'
import { MIO_GAP_SM, MIO_GAP_XL, MIO_GAP_2XL, MIO_TEXT_SM, MIO_TEXT_BASE, MIO_TEXT_LG } from '@/utils/mio/tokens'
import type { ModalAction, ModalButtonLayout, ModalProps } from '../types'

type ActionProps = Readonly<ModalProps & Required<Pick<ModalProps, 'showCancel' | 'confirmText' | 'cancelText'>>>

/** 保留六个全角字符的上限。窄面板按字宽提前换行，不在动画中测量文字。 */
function needsColumn(label: string, fontSize: number, available: number): boolean {
	let units = 0
	let width = 0
	for (const char of label) {
		if (char === '\n' || char === '\r') return true
		const ascii = char.charCodeAt(0) <= 127
		units += ascii ? 1 : 2
		if (units > 12) return true
		const wide = !ascii || 'MWmw@'.includes(char)
		width += fontSize * (wide ? 1 : char >= 'A' && char <= 'Z' ? 0.75 : 0.6)
		// 字重和像素取整会让临界宽度略大于字号之和。
		if (width + 2 > available) return true
	}
	return false
}

// #ifdef APP || WEB
/** 布局宽度不受祖先的入场缩放影响。 */
function layoutWidth(node: UniElement): number {
	try {
		const width = node.offsetWidth
		return Number.isFinite(width) && width > 0 ? width : 0
	} catch {
		return 0
	}
}
// #endif

/** 仅自定义外壳需要量操作区，退场中保留最后的排布。 */
function useActionWidth(props: ActionProps, panelWidth: ComputedRef<number>, layout: ComputedRef<ModalButtonLayout>) {
	const actionsEl = shallowRef<UniElement | null>(null)
	const measured = ref(0)
	const settled = ref(false)
	// 只深度跟踪自定义外壳的样式，兼容原地修改 padding，避免遍历原生节点。
	watch(() => {
		if (!props.visible || !actionsEl.value) return null
		if (!props.showCancel || layout.value !== 'auto' || (!props.rootClass && !props.rootStyle)) return false
		return { rootClass: props.rootClass, rootStyle: props.rootStyle, width: panelWidth.value, settled: settled.value }
	}, (custom, _, cleanup) => {
		const node = actionsEl.value
		if (custom == null || !node) return
		if (!custom) {
			measured.value = 0
			return
		}
		// #ifdef APP || WEB
		const width = layoutWidth(node)
		if (width > 0) {
			measured.value = width
			return
		}
		// #endif
		// 微信和布局尚未就绪的原生节点须等缩放结束。
		if (!custom.settled) return
		let stale = false
		cleanup(() => { stale = true })
		readElementRect(node).then(box => {
			if (!stale) measured.value = box && Number.isFinite(box.width) && box.width > 0 ? box.width : 0
		})
	}, { deep: true, flush: 'post' })
	const actionsWidth = computed(() => measured.value || panelWidth.value - 2 * MIO_GAP_XL)
	return { actionsEl, settled, actionsWidth }
}

/** 内置按钮为等宽 block，宽度扣除面板留白、按钮间距和两侧含边框的内距。 */
export function useModalActions(props: ActionProps, panelWidth: ComputedRef<number>) {
	const config = useMioComponentConfig('modal')
	const button = useMioComponentConfig('button')
	const resolvedVariant = computed(() => props.confirmVariant ?? config.get('confirmVariant') ?? 'primary')
	const resolvedMotion = computed(() => props.motion ?? config.get('motion'))
	const layout = computed(() => props.buttonLayout ?? config.get('buttonLayout') ?? 'auto')
	const { actionsEl, settled, actionsWidth } = useActionWidth(props, panelWidth, layout)
	const verticalButtons = computed(() => {
		if (layout.value !== 'auto') return layout.value === 'vertical'
		if (!props.showCancel) return false
		const size = button.get('size')
		const fontSize = size === 'large' ? MIO_TEXT_LG : size === 'small' ? MIO_TEXT_SM : MIO_TEXT_BASE
		const buttonWidth = (actionsWidth.value - MIO_GAP_SM) / 2
		const available = buttonWidth - 2 * MIO_GAP_2XL
		return needsColumn(props.confirmText, fontSize, available) || needsColumn(props.cancelText, fontSize, available)
	})
	const actions = computed<ModalAction[]>(() => {
		if (!props.showCancel) return ['confirm']
		const reversed = props.reverseButtons ?? config.get('reverseButtons') ?? false
		return verticalButtons.value !== reversed ? ['confirm', 'cancel'] : ['cancel', 'confirm']
	})
	const actionWidthClass = computed(() => verticalButtons.value ? 'mio-modal-action-full' : 'mio-modal-action-equal')
	const actionGapClass = computed(() => verticalButtons.value ? 'mio-modal-action-below' : 'mio-modal-action-beside')
	return { resolvedVariant, resolvedMotion, verticalButtons, actions, actionsEl, settled, actionWidthClass, actionGapClass }
}
