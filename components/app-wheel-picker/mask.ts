import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import { useThemeStore } from '@/stores/theme'
import { darkPalette, lightPalette } from '@/utils/components/color'

export type WheelMaskStyle = {
	/** 整块蒙层，给只有一个蒙层节点的平台。 */
	whole : string
	/** 指示条上方那一半蒙层。 */
	top : string
	/** 指示条下方那一半蒙层。 */
	bottom : string
}

/** 滚轮上下蒙层的样式：取卡片表面色，自外沿向指示条边渐隐，跟随亮暗主题。 */
export function useWheelMask() : ComputedRef<WheelMaskStyle> {
	const themeStore = useThemeStore()
	themeStore.init()
	return computed(() : WheelMaskStyle => {
		const palette = themeStore.isDark ? darkPalette : lightPalette
		const fade = (direction : string) : string => 'linear-gradient(' + direction + ',' + palette.wheelMaskEdge + ',' + palette.wheelMaskInner + ')'
		return {
			// 一个蒙层节点上叠两层：上层贴顶向下渐隐，下层贴底向上渐隐
			whole: 'background-color:transparent;background-image:' + fade('to bottom') + ',' + fade('to top') +
				';background-position:top, bottom;background-repeat:no-repeat;',
			top: 'background-color:transparent;background-image:' + fade('to bottom') +
				';background-repeat:no-repeat;background-size:100% 100%;',
			bottom: 'background-color:transparent;background-image:' + fade('to top') +
				';background-repeat:no-repeat;background-size:100% 100%;'
		}
	})
}
