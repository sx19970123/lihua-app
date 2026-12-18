import type { MotionFrameRate } from '../types'

/** 省略时由执行层继承全局偏好。显式 system 只撤销本次调用的高刷请求。 */
export function frameRateHint(rate?: MotionFrameRate) {
	if (rate === undefined) return undefined
	if (rate === 'system') return false
	if (rate === 'maximum') return true
	throw new RangeError('不支持的刷新率策略')
}

export function createFrameRateSetter(update?: (enabled: boolean) => void) {
	let current: MotionFrameRate = 'system'
	return (next: MotionFrameRate) => {
		const previous = current
		if (previous === next) return previous
		const high = frameRateHint(next)
		if (high === undefined) throw new RangeError('请指定刷新率策略')
		update?.(high)
		current = next
		return previous
	}
}
