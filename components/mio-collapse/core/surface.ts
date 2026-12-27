import { ref, shallowRef } from 'vue'

/** 占位和揭示分别裁切，内容层始终保留自然尺寸。直接写入时插槽无需逐帧重绘。 */
export function useCollapseSurface(folded: boolean) {
	const box = shallowRef<UniElement | null>(null)
	const clip = shallowRef<UniElement | null>(null)
	const content = shallowRef<UniElement | null>(null)
	// 初始零高度留在类上。移除类会清除 iOS 的首帧高度，绑定行内 0px 又会覆盖 Web 的落点。
	const fromZero = ref(folded)
	const boxStyle = ref('')
	const clipStyle = ref('')
	const contentStyle = ref('')

	// #ifdef APP || WEB
	let direct = true
	let appliedHeight: string | undefined
	let transformed = false
	let capped = false
	let clipping = false
	// #endif

	/** 高度未知时解除固定高度，部分折叠只限制上界。 */
	function paint(height: number | null, opacity = 1, offset = 0, revealed?: number, cap?: number) {
		const size = height == null ? '' : height + 'px'
		const edge = revealed == null ? '' : revealed + 'px'
		const moving = opacity !== 1 || offset !== 0
		if (height == null) fromZero.value = false
		// #ifdef APP || WEB
		const outer = box.value, inner = content.value
		if (direct && outer?.style?.setProperty) {
			try {
				// 外框始终挂载。等高换文和弹簧回落期间只更新内层，避免重复提交布局。
				if (size !== appliedHeight) {
					outer.style.setProperty('height', size)
					appliedHeight = size
				}
				if (cap != null || capped) outer.style.setProperty('max-height', cap == null ? '' : cap + 'px')
				capped = cap != null
				if (revealed != null || clipping) clip.value?.style.setProperty('height', edge)
				clipping = revealed != null
				if (inner && (moving || transformed)) {
					inner.style.setProperty('opacity', moving ? String(opacity) : '')
					inner.style.setProperty('transform', moving ? 'translateY(' + offset + 'px)' : '')
				}
				transformed = moving && inner != null
				return
			} catch {
				direct = false
			}
		}
		// #endif
		boxStyle.value = cap != null ? 'max-height:' + cap + 'px' : size ? 'height:' + size : ''
		clipStyle.value = edge ? 'height:' + edge : ''
		contentStyle.value = moving ? 'opacity:' + opacity + ';transform:translateY(' + offset + 'px)' : ''
	}

	return { box, clip, content, fromZero, boxStyle, clipStyle, contentStyle, paint }
}
