import { computed } from 'vue'
import { previewDragTransform, panelTransform } from '../popover-platform'
import type { MotionTarget, PopoverPlatform } from '../popover-platform'

/** iOS、鸿蒙与 Web 只改动独立动画层，页面更新不会覆盖当前缩放。 */
export function createPlatform(target: MotionTarget): PopoverPlatform {
	const empty = computed(() => ({}))
	return {
		needsFrameSync: true,
		frameStyle: empty,
		bodyStyle: empty,
		previewStyle: empty,
		previewShadowStyle: empty,
		dragStyle: empty,
		shift(x, y) {
			target.dragEl.value?.style.setProperty('transform', previewDragTransform(x, y))
		},
		write(value, transform) {
			const frame = target.frame.value
			const body = target.body.value
			// 节点可能分批挂载，单个引用短暂缺失不能让其他层也停在透明初态。
			if (frame != null) {
				frame.style.setProperty('transform', panelTransform(value.scale, transform))
				frame.style.setProperty('opacity', String(value.opacity))
			}
			if (body != null) body.style.setProperty('opacity', String(value.content))
			const preview = target.preview.value
			if (transform != null && preview != null) {
				preview.style.setProperty('transform', transform.copy)
				preview.style.setProperty('opacity', '1')
				target.previewShadow.value?.style.setProperty('opacity', String(transform.shadowOpacity))
			}
		}
	}
}
