import type { ComputedRef, Ref } from 'vue'
import type { MotionFrame } from './popover-motion'
import type { PreviewTransform } from './preview-presentation'

export type FrameStyle = { opacity?: number, transform?: string }
export type MotionTarget = {
	frame: Ref<UniElement | null>
	body: Ref<UniElement | null>
	preview: Ref<UniElement | null>
	previewShadow: Ref<UniElement | null>
	dragEl: Ref<UniElement | null>
}

export type PopoverPlatform = {
	/** 直接写入的样式在节点重挂时需要补帧，模板绑定的样式会自行恢复。 */
	readonly needsFrameSync: boolean
	frameStyle: ComputedRef<FrameStyle>
	bodyStyle: ComputedRef<FrameStyle>
	previewStyle: ComputedRef<FrameStyle>
	previewShadowStyle: ComputedRef<FrameStyle>
	dragStyle: ComputedRef<FrameStyle>
	shift: (x: number, y: number) => void
	write: (value: MotionFrame, transform?: PreviewTransform) => void
}

/** 菜单以顶边为缩放原点，位移不随缩放倍率变化。 */
export function panelTransform(scale: number, preview?: PreviewTransform): string {
	const offset = preview != null && preview.offsetY > 0 ? 'translateY(' + preview.offsetY + 'px) ' : ''
	return offset + 'scale(' + scale + ')'
}

/** 只平移预览外层，避免影响菜单位置和副本自身的开合动画。 */
export function previewDragTransform(x: number, y: number): string {
	return 'translate(' + x + 'px, ' + y + 'px)'
}
