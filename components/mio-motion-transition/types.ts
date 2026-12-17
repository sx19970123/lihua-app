import type { ExecutionPath, Timeline } from '@/shared/mio/motion/index'
import type { MotionTransitionName } from './presets'

export type { MotionTransitionName } from './presets'

export interface MioMotionTransitionProps {
	/** 控制插槽的挂载和显隐。 */
	show?: boolean
	/** 本次挂载的过渡预设，默认使用居中弹窗。 */
	name?: MotionTransitionName
	/** 关闭后直接显示，仍通知 enter。 */
	enter?: boolean
	/** 关闭后直接卸载，仍通知 after-leave。 */
	leave?: boolean
	/** 将过渡容器固定到页面四边。 */
	fullscreen?: boolean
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
