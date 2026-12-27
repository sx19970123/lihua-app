import { frameRateHint } from '../core/frame-rate'
import { linkFollow } from '../scene/scene-plan'
import { batchValues } from '../scene/value-batch'
import type { Motion, MotionFrameRate, MotionValue, NativePath } from '../types'

/** 首指确认主轴前可以让位。只回传交接点，普通移动直接进入原生联动场景。 */
export type AxisContact = { phase: 'unavailable' } | {
	phase: 'hold' | 'start' | 'release' | 'yield' | 'cancel'
	/** 累计位移与本次拖动距离，单位 px。速度为 px/ms，距上次有效采样的时间为 ms。 */
	position: number
	delta: number
	speed: number
	age: number
}

interface AxisDriver {
	id: string
	path: NativePath
	dispose(): void
}

export type AttachAxis = (area: UniElement, axis: 'x' | 'y', slop: number, high: boolean | undefined,
	receive: (sample: AxisContact) => void) => AxisDriver | null

/** 按 Motion 实例选驱动，强制脚本、非原生平台及旧基座沿用脚本输入。 */
export const axisDrivers = new WeakMap<Motion, AttachAxis>()

/** 手指位移和动画位置各有一个来源。松手时在同一次提交中转交位移，避免多算或跳回一帧。 */
export function followAxis(fx: Motion, area: UniElement, vertical: boolean, slop: number, rate: MotionFrameRate | undefined,
	receive: (sample: AxisContact) => void) {
	const attach = axisDrivers.get(fx)
	if (!attach) return null
	const driver = attach(area, vertical ? 'y' : 'x', slop, frameRateHint(rate), receive)
	if (!driver) return null
	const point = fx.value(0)
	const anchor = fx.value(0)
	const unlink = linkFollow(driver, point)
	return {
		area, vertical, rate, path: driver.path,
		/** 时间线和触点按同一坐标系相加，边界限制由场景声明。 */
		relative(value: MotionValue, ratio: number) {
			return value.add(point.sub(anchor).mul(ratio))
		},
		/** 场景解除绑定时已读回最后一帧，外部接管可以直接从这个位置开始。 */
		displacement() { return point.value - anchor.value },
		/** 后续移动从这次交接点重新累计，跨手势无需往返同步识别器。 */
		commit(position: number, value: MotionValue, offset: number) {
			batchValues(fx, () => {
				anchor.set(position)
				value.set(offset)
			})
		},
		dispose() {
			unlink()
			driver.dispose()
		}
	}
}
