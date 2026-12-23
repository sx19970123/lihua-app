import { computed } from 'vue'
import { darkPalette, lightPalette, readableColorOn, resolveSeed } from '@/utils/mio/components/color'
import type { Motion } from '@/shared/mio/motion/index'
import { textColor } from './typography'

/** 静态、换文与循环共用字色。不可绘制或光带同色时保留原文。 */
export function useTextInk(color: () => string | undefined, dark: () => boolean, shimmer: () => boolean) {
	const palette = computed(() => dark() ? darkPalette : lightPalette)
	const base = computed(() => {
		const custom = color()
		if (custom) return textColor(custom, palette.value)
		if (!shimmer()) return palette.value.emphasisColor
		return dark() ? readableColorOn(palette.value.fourthColor, palette.value.emphasisBg) : palette.value.secondaryColor
	})
	const glint = computed(() => dark() ? palette.value.emphasisColor : palette.value.fourthColor)
	const canShine = computed(() => shimmer() && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(base.value)
		&& resolveSeed(base.value) !== glint.value)

	/** 光带两端都在笔画之外，重新起播时保持原色。 */
	function attach(fx: Motion, label: UniElement, surface?: UniElement) {
		return fx.gradient(label, {
			clip: 'text', surface, colors: [base.value, glint.value, glint.value, base.value],
			stops: [0, .44, .56, 1], width: .5, position: -.25
		}, { position: 1.25 })
	}
	return { base, glint, canShine, attach }
}
