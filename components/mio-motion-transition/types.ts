import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { ExecutionPath, Timeline } from '@/shared/mio/motion/types'
import type { MioFrameRate, MioMotion } from '../../shared/mio/config/types/base'
import type { MotionTransitionName } from './presets'

export type { MotionTransitionName } from './presets'

/** 只继承动效偏好，显隐、预设和进退场开关由实例控制。 */
export type MotionTransitionConfig = Pick<MioGlobalConfig, 'motion' | 'frameRate'>

export interface MioMotionTransitionProps {
	/** 控制插槽的挂载和显隐。 */
	show?: boolean
	/** 本次挂载的过渡预设，默认使用居中弹窗。 */
	name?: MotionTransitionName
	/** 关闭后直接显示，仍依次通知 enter 和 after-enter。 */
	enter?: boolean
	/** 关闭后直接卸载，仍通知 after-leave。 */
	leave?: boolean
	/** 将过渡容器固定到页面四边。 */
	fullscreen?: boolean
	/** 仅必要动效时直接显隐，系统减少动态效果优先。 */
	motion?: MioMotion
	/** 每次起播时读取，只用于本次时间线。 */
	frameRate?: MioFrameRate
}

// 仅供宿主编排同一轮播放和观察实际路径，不向插槽内的其他过渡传递。
export const MOTION_TRANSITION_SCOPE = 'mio-motion-transition-scope'
export interface MotionTransitionScope {
	driver?: () => 'auto' | 'script'
	/** 在提交前加入关联目标，所有轨道共享回退和中断。 */
	append?: (line: Timeline, show: boolean, duration: number) => void
	/** 仅在起播或执行路径改变时通知。 */
	report?: (show: boolean, path: ExecutionPath, reason: string | null) => void
}
