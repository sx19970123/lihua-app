import { alpha } from '@/utils/mio/components/color'
import { MIO_GAP_XS, MIO_GAP_SM, MIO_LEADING_2XS, MIO_LEADING_SM, MIO_TEXT_SM, MIO_TEXT_2XS } from '@/utils/mio/tokens'

// 静止时的轨道厚度与把手短边，横向、竖向共用。
export const SLIDER_METRICS = {
	small: { track: 3, thumb: 20 },
	default: { track: 4, thumb: 24 },
	large: { track: 5, thumb: 28 }
} as const

// 与圆角分段器保持相同内距。拉伸时先算轨道厚度，再向内收两侧的间距。
const THUMB_INSET = 2
const MAX_THINNING = 0.15
export const FILL_FADE_SPAN = 0.08
// iOS 的内外两层若恰好同高，按压时可能各自舍入到相邻的物理像素。
export const GRADIENT_BLEED = 0.5
// 数字比把手快一点，在把手抵达端点前完成穿越。
const VALUE_PUSH_SPEED = 1.25
const VALUE_SNAP_AT = 0.6
const VALUE_BLUR_PX = 3

/** 按下后把手与滑轨端部的圆弧同心。真实行程不变，越界时只延伸受力端。 */
export function sliderShape(thumb: number, circle: boolean, track: number, press: number, stretch: number, limit: number) {
	const tension = limit > 0 ? Math.min(1, Math.abs(stretch) / limit) : 0
	const thin = 1 - tension * MAX_THINNING
	const expanded = Math.max(track, thumb + 2 * THUMB_INSET)
	const breadth = (track + (expanded - track) * press) * thin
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

export type ValueSide = 'start' | 'end' | 'middle'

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
		const pushed = (travel - room) * VALUE_PUSH_SPEED / travel
		// 比例转回像素可能产生微小尾差，保证两个方向刚好到六成时都能接管。
		if (pushed >= VALUE_SNAP_AT - 1e-9) {
			const side: ValueSide = fromStart ? 'end' : 'start'
			return { ...slots, side, progress: null, remaining: Math.max(0, 1 - pushed) }
		}
		const progress = pushed <= 0 ? null : fromStart ? pushed : 1 - pushed
		return { ...slots, side: previous, progress, remaining: 0 }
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

/** 用每个字到管口的距离控制收缩。旋转过的竖排文字，最右边的字朝上。 */
export function valueGlyphs(label: ReturnType<typeof valueSize>, side: ValueSide, depth: number, color: string) {
	const { cells, pitch, font, rotate, upright, span } = label
	const ink = valueInk(color, depth)
	const direction = (side === 'start') !== rotate ? 1 : -1
	const travel = span + 2 * MIO_GAP_SM
	const center = (0.5 - depth) * travel
	return cells.map(({ char, left, width }, index) => {
		const distance = center + (index - (cells.length - 1) / 2) * pitch * direction
		// 最靠近管口时高度减半，沿行进方向只收窄一点，保留字间距和辨识度。
		const t = Math.max(0, Math.min(1, depth * travel / MIO_GAP_SM, 1 - distance / (font * 1.4)))
		const squeeze = t * t * (3 - 2 * t)
		const along = 1 - 0.14 * squeeze
		const across = 1 - 0.5 * squeeze
		const transform = upright ? 'scale(' + across + ', ' + along + ')' : 'scale(' + along + ', ' + across + ')'
		return { char, style: { left, width, ...ink, transform } }
	})
}

/** 只柔化穿过管口的字。逐渐减淡实字，用同色、零偏移的阴影保留轮廓，不模糊下方的进度色。 */
export function valueInk(color: string, depth: number) {
	// 字体越过管口大半时已接近完全裁掉。限制阴影档位，减少慢拖时重复更新文字样式。
	const t = Math.min(1, depth / 0.75)
	const soft = Math.round(t * t * (3 - 2 * t) * 16) / 16
	if (!soft) return { color, textShadow: 'none' }
	return {
		color: alpha(color, 1 - 0.875 * soft),
		textShadow: '0px 0px ' + VALUE_BLUR_PX * soft + 'px ' + alpha(color, soft)
	}
}

/** 字距与绘制框分开。数字变成 % 时，即使原生节点被复用，也有足够的空间画完整个字。 */
function valueCells(text: string, width: number, font: number, split: boolean) {
	if (!split) return [{ char: text, left: '0px', width: width + 'px' }]
	const chars = text.split('')
	const advances = chars.map(char => font * (/[.,]/.test(char) ? 0.32 : /[0-9+\-]/.test(char) ? 0.65 : 1))
	const box = font + 2 * VALUE_BLUR_PX
	let x = (width - advances.reduce((sum, step) => sum + step, 0)) / 2
	return chars.map((char, index) => {
		const step = advances[index]
		const left = x + (step - box) / 2
		x += step
		return { char, left: left + 'px', width: box + 'px' }
	})
}

/** 数值按两端和相邻刻度预留位数。长文案保留单个文字节点，由原生排版处理省略号。 */
function valueSize(text: string, vertical: boolean, thumb: number, reservedDigits: number, small: boolean, maxWidth = Infinity) {
	const font = small ? MIO_TEXT_2XS : MIO_TEXT_SM
	const height = small ? MIO_LEADING_2XS : MIO_LEADING_SM
	const units = text.replace(/[0-9.,\-+]/g, '').length
	const digits = units === text.length ? 0 : Math.max(reservedDigits, text.length - units)
	const natural = Math.ceil(digits * font * 0.65 + units * font)
	const width = Math.min(natural, maxWidth)
	const ellipsis = natural > width
	const rotate = vertical && width > (thumb + 2 * THUMB_INSET) * (1 - MAX_THINNING)
	const upright = vertical && !rotate
	const split = !ellipsis && !upright && text.length <= 8 && /^[0-9.,+%‰×°℃:/a-zA-Z\u4e00-\u9fff-]+$/.test(text)
	const cells = valueCells(text, width, font, split)
	const pitch = Math.min(font * 0.72, width / cells.length)
	return { text, width, height, rotate, upright, cells, pitch, font, small, ellipsis, span: upright ? MIO_LEADING_SM : width }
}

/** 以把手居中时的单侧空间为预算，避免拖动中点时反复切换字号。只在文字或轨道规格变化时重新排字。 */
export function createValueLayout(text: string, vertical: boolean, thumb: number, reservedDigits: number, length: number) {
	const limit = Math.floor(length / 2 + THUMB_INSET - 2 * MIO_GAP_SM)
	const reserved = Math.max(3, reservedDigits)
	const normal = valueSize(text, vertical, thumb, reserved, vertical)
	let small: ReturnType<typeof valueSize> | undefined
	let compact: ReturnType<typeof valueSize> | null | undefined
	return (capacity: number) => {
		const room = Math.min(capacity, limit)
		if (normal.span <= room) return normal
		small ??= vertical ? normal : valueSize(text, vertical, thumb, reserved, true)
		if (small.span <= room) return small

		// 只有一组数值时保留符号、小数和常用单位，不从时间、比值等复合文本中猜测主值。
		if (compact === undefined) {
			const numbers = text.match(/[+\-−]?(?:\d+(?:[.,]\d+)*|[.,]\d+)(?:[eE][+\-]?\d+)?(?:\s?(?:[%％‰×℃℉]|°[CF]?|[a-zA-Z]+(?:\/[a-zA-Z]+)?))?/g)
			compact = numbers?.length === 1 ? valueSize(numbers[0], vertical, thumb, reserved, true) : null
		}
		if (compact) {
			if (compact.span <= capacity) return compact
			// 极窄轨道可以舍弃预留位，但不能把截断的数字当成当前值。
			const tight = valueSize(compact.text, vertical, thumb, 0, true)
			return tight.span <= capacity ? tight : null
		}
		if (capacity < 2 * MIO_TEXT_2XS) return null
		return valueSize(text, vertical, thumb, 0, true, Math.min(capacity, Math.max(2 * MIO_TEXT_2XS, limit)))
	}
}
