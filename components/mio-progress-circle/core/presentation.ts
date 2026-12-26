import { alpha, darkPalette, lightPalette, resolveColors } from '@/utils/mio/components/color'
import { MIO_ON_COLOR } from '@/utils/mio/tokens'
import type { MioProgressCircleProps } from '../types'

/** 只接受可用于布局的正数。 */
function positive(value?: number): value is number {
	return value != null && Number.isFinite(value) && value > 0
}

/** 独立圆环有确定的占位。覆盖时仅量取内容，内部动效不参与外壳布局。 */
export function circleMetrics(props: MioProgressCircleProps, shortSide: number | null, available = Infinity) {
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
	// 独立显示时没有宿主短边约束，限制异常输入的占位。
	const diameter = Math.min(attached ? limit : Math.min(1024, available), Math.max(1, requested))
	const base = sector ? Math.max(1.25, diameter / 20) : Math.max(1.5, Math.round(diameter * .18) / 2)
	const width = positive(props.strokeWidth) ? props.strokeWidth
		: positive(props.thickness) ? diameter * props.thickness / 100 : base
	const stroke = Math.min(diameter * (sector ? .16 : .4), width)
	// 散开范围由宿主短边限制。
	const side = attached ? Math.min(limit, Math.ceil(2 * diameter)) : diameter
	return { diameter, stroke, side }
}

/** 外框与内圆之间留一圈间距。退出时倍率受短边约束，避免圆周被图片边缘截平。 */
export function circleGeometry({ diameter, stroke, side }: ReturnType<typeof circleMetrics>, ring: boolean) {
	const gap = Math.min(diameter * .1, Math.max(1.3, diameter * .064))
	const piece = ring ? diameter : Math.max(0, diameter - 2 * (stroke + gap))
	const arc = ring ? diameter : Math.min(piece, diameter * .52)
	const band = ring ? stroke : Math.min(arc / 4, Math.max(1.35, diameter * .07))
	const expansion = diameter > 0 ? Math.min(1.54, side / diameter) : 1
	return { piece, arc, band, expansion }
}

const icons = { success: 'check-circle', warning: 'warning', error: 'close' }
export const shortLabels = { preparing: '准备', paused: '暂停', finishing: '收尾', completed: '完成', failed: '失败' }

/** 业务失败优先，普通状态色只影响图形，不会推进任务或触发退场。 */
export function circleColors(props: Pick<MioProgressCircleProps, 'variant' | 'phase' | 'status' | 'color' | 'trackColor'>,
	dark: boolean, masked: boolean, empty: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const status = props.phase === 'failed' ? 'error' : props.status
	const accent = status === 'error' ? palette.danger : status === 'warning' ? palette.warning
		: status === 'success' ? palette.success : null
	const color = accent ?? resolveColors(props.color ?? '', dark)?.base ?? (masked ? MIO_ON_COLOR : palette.primary)
	const ringTrack = masked ? alpha(MIO_ON_COLOR, .28) : palette.secondaryActiveBg
	const custom = resolveColors(props.trackColor ?? '', dark)?.base
	const emptyError = status === 'error' && empty
	const trackColor = props.variant === 'sector' ? (accent ?? custom ?? color)
		: emptyError ? alpha(palette.danger, .3) : custom ?? ringTrack
	return {
		color, trackColor, text: masked ? MIO_ON_COLOR : palette.emphasisColor,
		icon: status ? icons[status] : ''
	}
}
