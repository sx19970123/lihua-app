import { computed } from 'vue'
import { useMioTheme } from '@/utils/mio/theme'
import { resolveColors, parseGradient, buttonPressColor, solidLabelColors, tintTextOn,
	darkPalette, lightPalette } from '@/utils/mio/components/color'
import type { SwipeAction } from '../types'
import type { SwipeContext } from '../swipe-context'
import type { SwipeButton } from './swipe-side'

/** 确认和全滑共用实底。自定义渐变保留自己的前景与按压叠层。 */
export function swipePalette(action: Pick<SwipeAction, 'type' | 'color'>, dark: boolean) {
	const semantic = action.type === 'danger' ? 'danger' : 'primary'
	const input = action.color ?? semantic
	const custom = resolveColors(input, dark)
	const colors = custom ?? resolveColors(semantic, dark)!
	const solid = solidLabelColors(custom ? input : semantic, colors, dark)
	const image = colors.backgroundImage ?? ''
	const tint = image ? resolveColors(parseGradient(input)?.from ?? semantic, dark)! : colors
	const tintText = tintTextOn(tint)
	const palette = dark ? darkPalette : lightPalette
	return {
		image, base: solid.background, text: solid.text,
		press: buttonPressColor(colors, solid.text, solid.background) ?? solid.background,
		tint: tint.tintBg, tintText, tintPress: buttonPressColor(tint, tintText) ?? tint.tintBg,
		disabled: palette.disabledShallowBg, disabledText: palette.tertiaryColor
	}
}

/** 色板只跟随操作和主题变化，越线时直接在淡色与实色之间切换。 */
export function useSwipeAppearance(ctx: SwipeContext) {
	const theme = useMioTheme()
	const { press, pressedButton } = ctx

	const palettes = computed(() => ctx.buttons.value.map(item => swipePalette(item.action, theme.isDark)))
	const appearance = computed(() => ctx.buttons.value.map(item => {
		const palette = palettes.value[item.slot]
		const confirming = ctx.confirmation.value === item
		const submitted = ctx.submitted.value?.item === item
		const loading = ctx.props.loading === true && submitted
		const solid = confirming || ctx.armed.value === item || submitted || (!!palette.image && !item.fullSwipe)
		const disabled = ctx.disabled.value || item.disabled
		const down = press.pressed.value && pressedButton.value === item
		const image = disabled || !solid ? '' : palette.image
		const background = disabled ? palette.disabled : solid ? palette.base : palette.tint
		const color = disabled ? palette.disabledText : solid ? palette.text : palette.tintText
		const pressed = solid ? palette.press : palette.tintPress
		return {
			loading, confirming, color, image, background,
			hover: !disabled && !ctx.props.loading && !ctx.removing.value && !ctx.submitted.value && !down,
			overlay: down && image ? pressed : '',
			paint: {
				backgroundColor: !disabled && down && !image ? pressed : background,
				backgroundImage: image,
				'--mio-swipe-press': pressed
			}
		}
	}))

	/** 确认胶囊的触摸不能冒泡成点按空白取消。 */
	function onBtnTouchStart(event: UniTouchEvent, item: SwipeButton) {
		if (ctx.confirmation.value === item) event.stopPropagation()
		if (!ctx.confirm.canTap(item) || event.touches.length !== 1) {
			ctx.tapBlocked = true
			press.cancel()
			return
		}
		ctx.tapBlocked = false
		const paint = appearance.value[item.slot]
		if (press.start(event, ctx.essential.value ? false : item.id, paint.image || paint.background)) pressedButton.value = item
	}

	/** 滑动取消、手势提交和离页后的延迟点击全部丢弃。 */
	function onActionClick(item: SwipeButton) {
		if (pressedButton.value === item && press.suppressed.value) return
		ctx.confirm.onActionClick(item)
	}

	return { appearance, onBtnTouchStart, onActionClick }
}
