import { computed, shallowRef } from 'vue'
import { previewDragTransform, panelTransform } from '../popover-platform'
import type { FrameStyle, MotionTarget, PopoverPlatform } from '../popover-platform'
import type { PreviewTransform } from '../preview-presentation'
import type { MotionFrame } from '../popover-motion'

/** 把动画帧保留在模板样式中，节点重挂时可以直接显示当前帧。 */
export function createPlatform(_target: MotionTarget): PopoverPlatform {
	const offset = shallowRef<FrameStyle>({})
	const frame = shallowRef<MotionFrame | null>(null)
	const preview = shallowRef<PreviewTransform | undefined>(undefined)
	return {
		needsFrameSync: false,
		frameStyle: computed(() => ({
			opacity: frame.value?.opacity ?? 0,
			transform: panelTransform(frame.value?.scale ?? 1, preview.value)
		})),
		bodyStyle: computed(() => ({ opacity: frame.value?.content ?? 0 })),
		previewStyle: computed(() => preview.value == null ? {} : { opacity: 1, transform: preview.value.copy }),
		previewShadowStyle: computed(() => ({ opacity: preview.value?.shadowOpacity ?? 0 })),
		dragStyle: computed(() => offset.value),
		shift(x, y) {
			offset.value = { transform: previewDragTransform(x, y) }
		},
		write(value, transform) {
			frame.value = value
			preview.value = transform
		}
	}
}
