import type { Motion, Timeline } from '@/shared/mio/motion/index'
import { modal } from './effects/modal'
import { fade } from './effects/fade'
import { slideBottom } from './effects/slide-bottom'
import { rotate } from './effects/rotate'
import { mirror } from './effects/mirror'
import { move } from './effects/move'
import { reset } from './effects/reset'

export const transitionStrategies = {
	modal, fade, 'slide-bottom': slideBottom, rotate, mirror, move, reset
}

// 从策略实际提供的方法推导调用时可用的名称，无需再维护预设清单。
type Strategies = typeof transitionStrategies
type WithMethod<Method extends string> = {
	[Name in keyof Strategies]: Method extends keyof Strategies[Name] ? Name : never
}[keyof Strategies]
// 显式保留 string，Vue 编译宏才能为 name 生成 String 校验。
export type MotionTransitionName = WithMethod<'append'> & string
export type MotionPreset = WithMethod<'ease'>

// 保留遮罩使用的进退场时长表，值始终包含 enter 和 leave。
export const transitionDurations = Object.fromEntries(
	Object.entries(transitionStrategies)
		.filter(([, strategy]) => 'append' in strategy)
		.map(([name, strategy]) => [name, strategy.duration])
) as { [Name in MotionTransitionName]: Strategies[Name]['duration'] }

/** 仅新挂载时设置起点。折返时由 Motion 从上次显示的位置接管。 */
export function appendTransition(line: Timeline, node: UniElement, name: MotionTransitionName,
	show: boolean, fresh: boolean, height = 0, speed = 1) {
	const strategy = transitionStrategies[name]
	const times = strategy.duration
	const duration = (show ? times.enter : times.leave) / speed
	strategy.append({ line, node, show, fresh, height, duration, speed })
	return duration
}

/** 由 Motion 推进时间，调用方按原有曲线的进度绘制，返回单次播放的取消函数。 */
export function playMotion(fx: Motion, name: MotionPreset, render: (progress: number) => void) {
	const strategy = transitionStrategies[name]
	const progress = fx.effect(0, time => {
		// 调用方已经设置起点，跳过 Motion 在起播时同步写入的零。
		if (time > 0) render(strategy.ease(time))
	})
	const job = fx.to(progress, { value: 1, duration: strategy.duration, ease: 'linear' })
	return () => job.cancel()
}
