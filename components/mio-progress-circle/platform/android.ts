import { circleShape } from '../core/draw'
import type { circleColors, circleMetrics } from '../core/presentation'

/** 低性能设备上 Canvas 提交可能落后于遮罩。满圆后仅靠两个圆形边框完成散开。 */
export function androidExitStyle(metrics: ReturnType<typeof circleMetrics>, colors: ReturnType<typeof circleColors>,
	ring: boolean, leaving: boolean, appear: number, exit: number) {
	const { radius, width, opacity, inner, hole, diskOpacity } = circleShape(metrics, appear, exit)
	const size = metrics.diameter + 'px'
	const scale = (2 * radius + width) / metrics.diameter
	const disk = 2 * inner + 'px'
	return {
		outer: {
			width: size, height: size, opacity: leaving ? opacity : 0, transform: 'scale(' + scale + ')',
			borderWidth: width / scale + 'px', borderColor: ring ? colors.color : colors.trackColor
		},
		center: {
			width: disk, height: disk, opacity: leaving && hole < inner ? diskOpacity : 0,
			borderWidth: Math.max(0, inner - hole) + 'px', borderColor: colors.color
		}
	}
}
