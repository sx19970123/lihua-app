import type { MotionProps, Timeline } from '@/shared/mio/motion/index'

/** 策略只追加轨道，播放、中断和卸载由调用方统一处理。 */
export interface TransitionStrategy {
	duration: { enter: number, leave: number }
	/** 退场途中跳过入场动画时，立即恢复到此状态。 */
	shown: MotionProps
	measureHeight?: boolean
	append: (options: {
		line: Timeline
		node: UniElement
		show: boolean
		fresh: boolean
		height: number
		duration: number
		speed: number
	}) => void
}
