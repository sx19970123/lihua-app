import { progressValue } from '@/shared/mio/progress/value'
import { alpha, darkPalette, lightPalette, resolveColors } from '@/utils/mio/components/color'
import { MIO_ON_COLOR } from '@/utils/mio/tokens'
import type { MioProgressCircleProps } from '../types'

function positive(value?: number): value is number {
	return value != null && Number.isFinite(value) && value > 0
}

/** 独立圆环有确定的占位。覆盖时仅量取内容，不让画布尺寸反过来撑开宿主。 */
export function circleMetrics(props: MioProgressCircleProps, shortSide: number | null) {
	const sector = props.variant === 'sector'
	const attached = shortSide != null
	const limit = attached && positive(shortSide) ? shortSide : 0
	const size = props.size
	const match = typeof size === 'string' ? size.trim().match(/^(\d+(?:\.\d+)?)(px|%)?$/) : null
	const amount = typeof size === 'number' ? size : Number(match?.[1])
	const relative = match?.[2] === '%'
	const automatic = attached ? Math.min(sector ? 48 : 64, Math.max(24, Math.round(limit * (sector ? .4 : .5)))) : 48
	const requested = !positive(amount) || (relative && !attached) ? automatic
		: relative ? Math.round(limit * amount / 100) : amount
	// 独立显示时没有宿主短边约束，避免异常输入分配过大的位图。
	const diameter = Math.min(attached ? limit : 1024, Math.max(1, requested))
	const base = sector ? Math.max(1.25, diameter / 20) : Math.max(1.5, Math.round(diameter * .18) / 2)
	const width = positive(props.strokeWidth) ? props.strokeWidth
		: positive(props.thickness) ? diameter * props.thickness / 100 : base
	const stroke = Math.min(diameter * (sector ? .16 : .4), width)
	// 散开最多接近两倍直径。大图上不必分配整张图片大小的位图。
	const side = attached ? Math.min(limit, Math.ceil(2 * diameter)) : diameter
	return { diameter, stroke, side }
}

const icons = { success: 'check-circle', warning: 'warning', error: 'close' }

/** 业务失败优先，普通状态色只影响图形，不会推进任务或触发退场。 */
export function circleColors(props: MioProgressCircleProps, dark: boolean, masked: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const status = props.phase === 'failed' ? 'error' : props.status
	const accent = status === 'error' ? palette.danger : status === 'warning' ? palette.warning
		: status === 'success' ? palette.success : null
	const color = accent ?? resolveColors(props.color ?? '', dark)?.base ?? (masked ? MIO_ON_COLOR : palette.primary)
	const ringTrack = masked ? alpha(MIO_ON_COLOR, .28) : palette.secondaryActiveBg
	const custom = resolveColors(props.trackColor ?? '', dark)?.base
	const emptyError = status === 'error' && progressValue(props.value ?? props.percent, props.phase ?? 'running') === 0
	const trackColor = props.variant === 'sector' ? (accent ?? custom ?? color)
		: emptyError ? alpha(palette.danger, .3) : custom ?? ringTrack
	return {
		color, trackColor, text: masked ? MIO_ON_COLOR : palette.emphasisColor,
		icon: status ? icons[status] : ''
	}
}
