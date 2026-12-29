import { computed, watch, type ComputedRef, type Ref } from 'vue'
import { buttonName, type useButtonConfig } from '@/components/mio-button/index'
import { resolveNativeIcon } from '@/components/mio-icon/index'
import { resolveColors } from '@/utils/mio/components/color'
import {
	MIO_CONTROL_PAD_Y, MIO_CONTROL_PAD_Y_LG, MIO_CONTROL_PAD_Y_SM, MIO_GAP_XS, MIO_ICON_SIZE,
	MIO_LEADING_BASE, MIO_LEADING_LG, MIO_LEADING_SM, MIO_TEXT_BASE, MIO_TEXT_LG, MIO_TEXT_SM
} from '@/utils/mio/tokens'
import { mapNativeMenu, type NativeMenu } from '@/components/mio-menu/native'
import type { MioButtonMenuProps } from '../types'

type EncodedMenu = { levels: string, actions: NativeMenu['actions'] }

/** 只将可交给系统控件的样式映射为原生配置，玻璃参数留给跨端回退。 */
export function nativeButton(props: MioButtonMenuProps, config: ReturnType<typeof useButtonConfig>, dark: boolean, blocked: boolean) {
	const variant = props.variant ?? props.type ?? 'primary'
	if (variant === 'dashed' || variant === 'outlined' || variant === 'link') return null
	const appearance = variant === 'text' ? 'plain' : variant === 'solid' || variant === 'primary' ? 'prominent' : 'glass'
	const color = config.color.value ?? (appearance === 'glass' ? '' : 'primary')
	const tint = color ? resolveColors(color, dark)?.base : ''
	if (tint == null) return null
	const icon = resolveNativeIcon(props.icon)
	if (props.icon && !icon) return null
	const small = config.size.value === 'small'
	const large = config.size.value === 'large'
	const pad = small ? MIO_CONTROL_PAD_Y_SM : large ? MIO_CONTROL_PAD_Y_LG : MIO_CONTROL_PAD_Y
	const line = small ? MIO_LEADING_SM : large ? MIO_LEADING_LG : MIO_LEADING_BASE
	return {
		title: props.text ?? '', icon, voice: buttonName(props), appearance, tint,
		round: config.round.value, disabled: blocked, loading: !!props.loading, height: line + 2 * (pad + 1),
		fontSize: small ? MIO_TEXT_SM : large ? MIO_TEXT_LG : MIO_TEXT_BASE,
		iconSize: small ? MIO_ICON_SIZE.small : large ? MIO_ICON_SIZE.large : MIO_ICON_SIZE.default, gap: MIO_GAP_XS
	}
}

/** 按钮标题、加载或主题变化时复用菜单树，回退到自绘时释放快照和操作表。 */
export function useNativeMenu(props: MioButtonMenuProps, button: ComputedRef<ReturnType<typeof nativeButton>>,
	hidden: Readonly<Ref<boolean>>) {
	// Vapor 断开最后一个订阅时会丢弃菜单树的计算依赖。用普通变量短路，
	// 只在离页期间确实有更新时读取 hidden.value，订阅下一次显示。
	let paused = hidden.value
	watch(hidden, value => { paused = value }, { flush: 'sync' })
	const shouldDefer = () => paused && hidden.value

	const options = computed(() => button.value == null ? null : props.menuOptions)
	const menu = computed<EncodedMenu | null>(previous => {
		const items = options.value
		if (items == null) return null
		if (shouldDefer()) return previous ?? null
		const tree = mapNativeMenu(items)
		return tree == null ? null : { levels: JSON.stringify(tree.levels), actions: tree.actions }
	})
	return computed<(NativeMenu & { height: number }) | null>(previous => {
		const spec = button.value
		const tree = menu.value
		if (tree == null || spec == null) return null
		if (shouldDefer()) return previous ?? null
		// 两部分均由 JSON 编码，仍按原生插件的单份快照协议提交。
		const payload = `{"button":${JSON.stringify(spec)},"levels":${tree.levels}}`
		return { payload, actions: tree.actions, height: spec.height }
	})
}
