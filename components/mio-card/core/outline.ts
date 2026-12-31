import { computed, type StyleValue } from 'vue'
import { normalizeStyleObject } from '@/utils/mio/components/style'
// #ifdef APP
import { nextTick, shallowRef, watchPostEffect } from 'vue'
import { useSurfaceRadius } from '@/utils/mio/components/style'
// #endif

interface CardOutlineOptions {
	active: boolean
	radius?: number
	rootStyle?: StyleValue
	rootClass?: string
	coverMode?: 'top' | 'full'
}

/** 外壳、封面与按压底色共用轮廓，内部层不重复应用位移和尺寸。 */
export function useCardOutline(props: CardOutlineOptions) {
	const resolvedRootStyle = computed<Record<string, string | number>>(() => {
		const style = normalizeStyleObject(props.rootStyle)
		if (props.radius != null && style.borderRadius == null && style['border-radius'] == null) {
			return { borderRadius: props.radius + 'px', ...style }
		}
		return style
	})

	// #ifdef APP
	const shell = shallowRef<UniElement | null>(null)
	const { feedbackStyle, needsClassRadius, readRadius } = useSurfaceRadius(props, shell, resolvedRootStyle)
	// 封面和玻璃在静止时也需要圆角。Vapor 应用外部类后再读，普通卡片等到按下时读。
	watchPostEffect(() => {
		if ((props.coverMode || props.active) && needsClassRadius() && shell.value) nextTick(readRadius)
	})
	// #endif
	// #ifndef APP
	const feedbackStyle = computed(() => ({ borderRadius: 'inherit' }))
	const readRadius = undefined
	// #endif
	const coverStyle = computed(() => props.coverMode === 'full' ? feedbackStyle.value : {
		...feedbackStyle.value, borderBottomLeftRadius: '0px', borderBottomRightRadius: '0px'
	})

	return {
		resolvedRootStyle, feedbackStyle, coverStyle, readRadius,
		// #ifdef APP
		shell
		// #endif
	}
}
