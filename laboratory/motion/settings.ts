import type { MotionTransitionScope } from '@/components/mio-motion-transition/types'

// 模板与静态弹窗共用一组设置，避免与页面内的插槽示例混记播放结果。
export const MOTION_MODAL_SETTINGS = 'mio-lab-motion-modal'
export interface MotionModalSettings extends MotionTransitionScope {
	groupMask: () => boolean
}
