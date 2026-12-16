import { MIO_GAP_XS, MIO_GAP_SM } from '@/utils/mio/tokens'
import { TRACK_METRICS, trackBreadth } from '@/shared/mio/track/geometry'
import { createTrackValueLayout, pushValue, type ValueSide } from '@/shared/mio/track/readout'

export { valueGlyphs, valueInk, type ValueSide } from '@/shared/mio/track/readout'

// 与圆角分段器保持相同内距。拉伸时先算轨道厚度，再向内收两侧的间距。
const THUMB_INSET = 2

/** 把手短边与展开后的轨道等距。 */
function sliderMetrics(size: keyof typeof TRACK_METRICS) {
	const { track, expanded } = TRACK_METRICS[size]
	return { track, thumb: expanded - 2 * THUMB_INSET }
}

export const SLIDER_METRICS = {
	small: sliderMetrics('small'),
	default: sliderMetrics('default'),
	large: sliderMetrics('large')
} as const
const MAX_THINNING = 0.15
export const FILL_FADE_SPAN = 0.08
// iOS 的内外两层若恰好同高，按压时可能各自舍入到相邻的物理像素。
export const GRADIENT_BLEED = 0.5

/** 按下后把手与滑轨端部的圆弧同心。真实行程不变，越界时只延伸受力端。 */
export function sliderShape(thumb: number, circle: boolean, track: number, press: number, stretch: number, limit: number) {
	const tension = limit > 0 ? Math.min(1, Math.abs(stretch) / limit) : 0
	const thin = 1 - tension * MAX_THINNING
	const expanded = Math.max(track, thumb + 2 * THUMB_INSET)
	const breadth = trackBreadth(track, expanded, press, thin)
	const short = thumb + (expanded * thin - 2 * THUMB_INSET - thumb) * press
	const restLength = circle ? thumb : thumb + 8
	// 自定义厚轨下保证长边不短于直径，避免端部圆角变成纵向胶囊。
	const pressedLength = Math.max(thumb + (circle ? 6 : 12), expanded - 2 * THUMB_INSET)
	const long = restLength + (pressedLength - restLength) * press
	const cap = (pressedLength / 2 + THUMB_INSET) * press
	return { long, short, breadth, start: cap - Math.min(0, stretch), end: cap + Math.max(0, stretch) }
}

/** 展开的色条包住把手，取值接近最小值（双把手接近重合）时按实际行程渐隐。 */
export function fillOpacity(span: number, press: number) {
	if (span <= 0) return 0
	if (span >= FILL_FADE_SPAN || press === 0) return 1
	const t = span / FILL_FADE_SPAN
	return 1 - press * (1 - t * t * (3 - 2 * t))
}

/** 渐变只扣掉未选中的行程，拉伸量由轨道统一提供。贴边的一端交给轨道裁圆，避免重复抗锯齿。 */
export function gradientClip(low: number, high: number, length: number, breadth: number, vertical: boolean,
	bleed = 0) {
	const cross = -bleed + 'px'
	const inset = (ratio: number) => length > 0 ? ratio * length + 'px' : ratio * 100 + '%'
	const start = inset(low)
	const end = inset(1 - high)
	const radius = breadth / 2 + 'px'
	const first = low === 0 ? '0px' : radius
	const last = high === 1 ? '0px' : radius
	return {
		left: vertical ? cross : start, right: vertical ? cross : end,
		top: vertical ? start : cross, bottom: vertical ? end : cross,
		borderTopLeftRadius: first, borderBottomRightRadius: last,
		borderTopRightRadius: vertical ? first : last, borderBottomLeftRadius: vertical ? last : first
	}
}

/** 底色只铺未选区和进度圆头背后，避免按压时在整段渐变下沿露出亮线。 */
export function gradientTails(low: number, high: number, length: number, breadth: number, vertical: boolean, color: string) {
	function tail(start: boolean, gap: number) {
		// 以轨道外端为基准，伸到内侧圆头的圆心。按压和拉伸增加的长度已计入进度。
		const size = gap * length + breadth / 2 + GRADIENT_BLEED + 'px'
		const anchor = start ? { top: '0px', left: '0px' } : { bottom: '0px', right: '0px' }
		const bounds = vertical ? { width: '100%', height: size } : { width: size, height: '100%' }
		return { side: start ? 'start' : 'end', style: { ...anchor, ...bounds, backgroundColor: color } }
	}
	const tails = []
	if (low > 0) tails.push(tail(true, low))
	if (high < 1) tails.push(tail(false, 1 - high))
	return tails
}

/** 两端留出管口和把手的间距。双把手中间只需避开两颗把手。 */
export function valueBounds(points: number[], length: number, shape: ReturnType<typeof sliderShape>) {
	const first = Math.min(...points)
	const last = Math.max(...points)
	const before = first + shape.start - shape.long / 2
	const after = length + shape.end - last - shape.long / 2
	const between = last - first - shape.long - 2 * MIO_GAP_XS
	const capacity = Math.floor(Math.max(Math.max(before, after) - MIO_GAP_SM - MIO_GAP_XS, between))
	return { before, after, between, capacity, middle: (first + last) / 2 }
}

/** 沿屏幕方向计算，反向数轴也从左向右（竖向从上到下）。达到吸附阈值时就记住新端。 */
export function valueSpace(bounds: ReturnType<typeof valueBounds>, length: number, shape: ReturnType<typeof sliderShape>,
	span: number, previous?: ValueSide) {
	const { before, after, between, middle } = bounds
	// 从一侧的静止位置移到另一侧，两个副本始终相隔一整条可见轨道。
	const travel = span + 2 * MIO_GAP_SM
	const start = travel / 2 - shape.start
	const end = length + shape.end - travel / 2
	const slots = { start, end, middle, travel }
	if ((previous === 'start' && after >= travel) || (previous === 'end' && before >= travel)) {
		const fromStart = previous === 'start'
		const room = fromStart ? before : after
		return { ...slots, ...pushValue(previous, room, travel) }
	}
	// 首次按下直接选完整空位。另一端被第二颗把手挡住时，仍可缩小间距或退到区间中间。
	const minimum = span + MIO_GAP_SM + MIO_GAP_XS
	let side: ValueSide
	if (before >= travel) side = 'start'
	else if (after >= travel) side = 'end'
	else if (before >= minimum) side = 'start'
	else if (after >= minimum) side = 'end'
	else if (between >= span) side = 'middle'
	else return null
	return { ...slots, side, progress: null, remaining: 0 }
}

/** 以把手居中时的单侧空间为预算，避免拖动中点时反复切换字号。只在文字或轨道规格变化时重新排字。 */
export function createValueLayout(text: string, vertical: boolean, thumb: number, reservedDigits: number, length: number) {
	const limit = Math.floor(length / 2 + THUMB_INSET - 2 * MIO_GAP_SM)
	const crossLimit = (thumb + 2 * THUMB_INSET) * (1 - MAX_THINNING)
	return createTrackValueLayout(text, { vertical, crossLimit, reservedDigits, limit })
}
