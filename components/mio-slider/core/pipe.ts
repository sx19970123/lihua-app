import type { Motion } from '@/shared/mio/motion/types'
import type { FollowDriver } from '@/shared/mio/motion/gesture/follow'
import { linkFollow } from '@/shared/mio/motion/scene/scene-plan'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import { bindValuePipe, type PipeNodes } from '@/shared/mio/track/pipe'
import { VALUE_PUSH_SPEED, VALUE_SNAP_AT, type ValueEnd, type createTrackValueLayout } from '@/shared/mio/track/readout'
import { VALUE_SNAP_MS } from '@/shared/mio/track/readout-motion'
import { MIO_GAP_SM } from '@/utils/mio/tokens'

export type PipeLabel = NonNullable<ReturnType<ReturnType<typeof createTrackValueLayout>>>
export type SliderPipe = {
	driver: FollowDriver
	label: PipeLabel
	vertical: boolean
	length: number
	inset: number
	position: number
	side: ValueEnd
}

/** 跟手输入独立于业务刻度。两端之间只在越过吸附点时交给时间轨道，途中停手也能自行走完。 */
export function linkSliderPipe(fx: Motion, nodes: PipeNodes, options: SliderPipe, fail: () => void) {
	const { driver, label, length, inset, position, side, vertical } = options
	const travel = label.span + 2 * MIO_GAP_SM
	const reach = travel - inset
	const push = travel / VALUE_PUSH_SPEED
	const snap = reach - VALUE_SNAP_AT * push
	const point = fx.value(position)
	// 进位预留的空字位放到一个读数宽度之外，不占用相邻字的收缩范围。
	function positionOf(cell?: PipeLabel['cells'][number]) {
		return cell?.offset ?? 2 * label.span
	}
	let layout = label.cells
	const offsets = Array.from({ length: nodes.cells.length / 4 }, (_, i) => fx.value(positionOf(label.cells[i])))
	let end = side === 'end'
	const lane = fx.value(end ? 1 : 0)
	// 两端接触区之间的坐标对文字等价。仅合并脚本读数输入，手势仍保留原始位置和速度。
	const unlink = driver.id || !driver.observe ? linkFollow(driver, point)
		: driver.observe(px => point.set(px >= reach && px <= length - reach ? reach : px))

	/** 从吸附点交接到另一端，允许快速折返时由触点接管。 */
	function transfer(toEnd: boolean) {
		if (toEnd === end) return
		end = toEnd
		// 吸附的起点和目标一起交给显示层，避免中间提交一条静止轨道。
		batchValues(fx, () => {
			lane.set(end ? VALUE_SNAP_AT : 1 - VALUE_SNAP_AT)
			lane.to(end ? 1 : 0, { duration: VALUE_SNAP_MS, ease: [1 / 3, 2 / 3, 2 / 3, 1],
				onError: fail, onFallback: () => { if (driver.id) fail() } })
		})
	}

	try {
		const scene = fx.scene(s => {
			const left = point.map([snap, reach], [VALUE_SNAP_AT, 0])
			const right = point.map([length - reach, length - snap], [1, 1 - VALUE_SNAP_AT])
			const progress = s.when(lane.eq(0), left, s.when(lane.eq(1), right, lane))
			bindValuePipe(s, nodes, { progress, offsets, label, gap: MIO_GAP_SM, extent: 0, vertical })
			s.on(point.lte(snap), 'enter', () => transfer(true))
			s.on(point.gte(length - snap), 'enter', () => transfer(false))
			// 极速折返越过整条轨道，碰到另一侧时立即把尚未走完的吸附交还给触点。
			s.on(point.lt(reach), 'enter', () => { if (!end && lane.target != null) lane.set(0) })
			s.on(point.gt(length - reach), 'enter', () => { if (end && lane.target != null) lane.set(1) })
		}, { onError: fail })
		if (driver.id && scene.path !== driver.path) {
			scene.dispose()
			throw new Error(scene.reason ?? '跟手联动不可用')
		}
		return {
			resize(cells: PipeLabel['cells']) {
				// 同位数换字跳过场景提交，字宽或位数变化时一次同步两端。
				if (cells.length === layout.length && cells.every((cell, i) => positionOf(cell) === positionOf(layout[i]))) return
				layout = cells
				batchValues(fx, () => {
					offsets.forEach((offset, i) => offset.set(positionOf(cells[i])))
				})
			},
			dispose() {
				unlink()
				scene.dispose()
				lane.stop()
			}
		}
	} catch (error) {
		unlink()
		throw error
	}
}
