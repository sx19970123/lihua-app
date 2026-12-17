import type { MioMaskExpose } from '@/components/mio-mask/types'
import type { MotionTransitionScope } from '@/components/mio-motion-transition/types'

// 允许宿主为每个弹窗单独编排遮罩。默认由 Mask 自己播放。
export const MODAL_MOTION_SCOPE = 'mio-modal-motion-scope'
export type CreateModalMotionScope = (setProgress: MioMaskExpose['setProgress']) =>
	MotionTransitionScope & { groupMask: () => boolean }
