import { alpha } from '@/utils/mio/components/color'
import { MIO_GAP_SM, MIO_LEADING_2XS, MIO_LEADING_SM, MIO_TEXT_SM, MIO_TEXT_2XS } from '@/utils/mio/tokens'

// 读数比推动它的触点快一点，在触点抵达端点前完成穿越。
export const VALUE_PUSH_SPEED = 1.25
export const VALUE_SNAP_AT = 0.6
/** 更长的文案由单个文字节点排版。 */
export const MAX_VALUE_GLYPHS = 16
export const VALUE_BLUR_PX = 3
/** 边缘作用范围随字号变化，横向、纵向和两端使用同一曲线。 */
export const READOUT_EDGE = { blurPx: 5, blurReach: 1.8, scaleReach: 3, shrinkAlong: 0.26, shrinkAcross: 0.64 } as const

/** 相邻汉字的字心相隔一个字号，首字到达管口时第四个字保持原尺寸。 */
export function edgeRanges(font: number, span: number) {
	const blur = font * READOUT_EDGE.blurReach
	const scale = Math.max(blur, Math.min(span * 0.55, font * READOUT_EDGE.scaleReach))
	return { blur, scale }
}

function smooth(t: number) {
	return t * t * (3 - 2 * t)
}

export type ValueEnd = 'start' | 'end'
export type ValueSide = ValueEnd | 'middle'

/** 从当前端挤压读数。room 是接触边缘到轨道端点的距离，travel 是穿越所需位移。 */
export function pushValue(from: ValueEnd, room: number, travel: number) {
	const fromStart = from === 'start'
	const pushed = (travel - room) * VALUE_PUSH_SPEED / travel
	// 比例转回像素可能产生微小尾差，保证两个方向刚好到六成时都能接管。
	if (pushed >= VALUE_SNAP_AT - 1e-9) {
		const side: ValueEnd = fromStart ? 'end' : 'start'
		return { side, progress: null, remaining: Math.max(0, 1 - pushed) }
	}
	const progress = pushed <= 0 ? null : fromStart ? pushed : 1 - pushed
	return { side: from, progress, remaining: 0 }
}

/** 用每个字到管口的距离控制收缩。旋转过的竖排文字，最右边的字朝上。 */
export function valueGlyphs(label: ReturnType<typeof valueSize>, side: ValueSide, depth: number, color: string, gap = MIO_GAP_SM) {
	const { cells, font, rotate, upright, span } = label
	const direction = (side === 'start') !== rotate ? 1 : -1
	const travel = span + 2 * gap
	const center = (0.5 - depth) * travel
	const { blur, scale } = edgeRanges(font, span)
	const entry = label.split || upright ? Math.min(1, depth * travel / gap) : 0
	const ramp = scale === blur ? entry : smooth(Math.min(1, depth * travel / (gap + font / 2)))
	let faded: (ReturnType<typeof valueInk> & { transform: string }) | undefined
	return cells.map(({ char, left, width, offset }, i) => {
		const distance = center + offset * direction
		// 数字和标点间距更窄。前面第三个字的字心尚未越过管口时，本字保持原样。
		const ahead = cells[i - direction * READOUT_EDGE.scaleReach]
		const reach = ahead ? Math.min(scale, Math.abs(offset - ahead.offset)) : scale
		if (!entry || distance >= reach) return { char, style: { left, width, color, textShadow: 'none', transform: 'scale(1, 1)' } }
		// 越过管口的字共用最小尺寸和同一份阴影，避免逐字解析颜色。
		if (distance <= 0 && ramp === 1) {
			faded ??= { ...valueInk(color, 1), transform: glyphTransform(1, upright) }
			return { char, style: { left, width, ...faded } }
		}
		const soft = smooth(Math.max(0, Math.min(entry, 1 - distance / Math.min(blur, reach))))
		const squeeze = scale === blur ? soft : smooth(ramp * Math.min(1, 1 - distance / reach))
		return { char, style: { left, width, ...valueInk(color, soft * soft), transform: glyphTransform(squeeze, upright) } }
	})
}

function glyphTransform(squeeze: number, upright: boolean) {
	const along = 1 - READOUT_EDGE.shrinkAlong * squeeze
	const across = 1 - READOUT_EDGE.shrinkAcross * squeeze
	return upright ? 'scale(' + across + ', ' + along + ')' : 'scale(' + along + ', ' + across + ')'
}

/** 数字前景的同色柔化轮廓。偏移量只用于将窗口外的字形投影回原位。 */
export function valueShadow(color: string, radius: number, offsetY = 0) {
	return '0px ' + offsetY + 'px ' + radius + 'px ' + color
}

/** 只柔化穿过管口的字。逐渐减淡实字，用同色、零偏移的阴影保留轮廓，不模糊下方的进度色。 */
export function valueInk(color: string, blur: number) {
	// 限制阴影档位，减少慢拖时重复更新文字样式。
	const soft = Math.round(blur * 16) / 16
	if (!soft) return { color, textShadow: 'none' }
	return {
		color: alpha(color, 1 - 0.875 * soft),
		textShadow: valueShadow(alpha(color, soft), READOUT_EDGE.blurPx * soft)
	}
}

/** 字距与绘制框分开。数字变成 % 时，即使原生节点被复用，也有足够的空间画完整个字。 */
function valueCells(text: string, width: number, font: number, split: boolean) {
	if (!split) return [{ char: text, offset: 0, left: '0px', width: width + 'px' }]
	const chars = text.split('')
	const advances = chars.map(char => font * (/[ .,]/.test(char) ? 0.32 : /[0-9+\-]/.test(char) ? 0.65 : 1))
	const box = font + 2 * READOUT_EDGE.blurPx
	let x = (width - advances.reduce((sum, step) => sum + step, 0)) / 2
	// 空格只推进排版位置，两端的清晰层和虚化层都不需要为它创建节点。
	const cells: { char: string, offset: number, left: string, width: string }[] = []
	chars.forEach((char, index) => {
		const step = advances[index]
		const left = x + (step - box) / 2
		x += step
		if (char !== ' ') cells.push({ char, offset: left + (box - width) / 2, left: left + 'px', width: box + 'px' })
	})
	return cells
}

function valuePitch(width: number, font: number, count: number) {
	return Math.min(font * 0.72, width / count)
}

/** 数值按两端和相邻刻度预留位数。长文案保留单个文字节点，由原生排版处理省略号。 */
function valueSize(text: string, vertical: boolean, crossLimit: number, reservedDigits: number, small: boolean, maxWidth = Infinity) {
	const font = small ? MIO_TEXT_2XS : MIO_TEXT_SM
	const height = small ? MIO_LEADING_2XS : MIO_LEADING_SM
	const units = text.replace(/[0-9.,\-+]/g, '').length
	const actualDigits = text.length - units
	const digits = actualDigits ? Math.max(reservedDigits, actualDigits) : 0
	const natural = Math.ceil(digits * font * 0.65 + units * font)
	const width = Math.min(natural, maxWidth)
	const ellipsis = natural > width
	const rotate = vertical && width > crossLimit
	const upright = vertical && !rotate
	const split = !ellipsis && !upright && text.length <= MAX_VALUE_GLYPHS && text.trim().length > 0 &&
		/^[ 0-9.,+%‰×°℃:/a-zA-Z\u4e00-\u9fff-]+$/.test(text)
	const cells = valueCells(text, width, font, split)
	// 只补足排版时预留的数字，9 → 10 → 100 复用同一批节点。
	const spare = digits - actualDigits
	const capacity = split ? Math.min(MAX_VALUE_GLYPHS, cells.length + spare) : 1
	const pitch = valuePitch(width, font, cells.length)
	return { text, width, height, rotate, upright, cells, pitch, capacity, split, font, small, ellipsis, span: upright ? MIO_LEADING_SM : width }
}

type ValueLayoutOptions = {
	vertical?: boolean
	crossLimit?: number
	reservedDigits?: number
	limit?: number
}

/** 按单侧可用宽度复用常规、紧凑和省略布局。 */
export function createTrackValueLayout(text: string, options: ValueLayoutOptions = {}) {
	const { vertical = false, crossLimit = 0, reservedDigits = 3, limit = Infinity } = options
	const reserved = Math.max(3, reservedDigits)
	const normal = valueSize(text, vertical, crossLimit, reserved, vertical)
	let small: ReturnType<typeof valueSize> | undefined
	let compact: ReturnType<typeof valueSize> | null | undefined
	// 同一段文本只会走去掉预留位或省略显示其中一种，复用最后一次排版即可。
	let fallback: ReturnType<typeof valueSize> | undefined
	return (capacity: number) => {
		const room = Math.min(capacity, limit)
		if (normal.span <= room) return normal
		small ??= vertical ? normal : valueSize(text, vertical, crossLimit, reserved, true)
		if (small.span <= room) return small

		// 只有一组数值时保留符号、小数和常用单位，不从时间、比值等复合文本中猜测主值。
		if (compact === undefined) {
			const numbers = text.match(/[+\-−]?(?:\d+(?:[.,]\d+)*|[.,]\d+)(?:[eE][+\-]?\d+)?(?:\s?(?:[%％‰×℃℉]|°[CF]?|[a-zA-Z]+(?:\/[a-zA-Z]+)?))?/g)
			compact = numbers?.length === 1 ? valueSize(numbers[0], vertical, crossLimit, reserved, true) : null
		}
		if (compact) {
			if (compact.span <= capacity) return compact
			// 舍弃预留位后仍放不下时隐藏读数，避免截断数字。
			fallback ??= valueSize(compact.text, vertical, crossLimit, 0, true)
			return fallback.span <= capacity ? fallback : null
		}
		if (capacity < 2 * MIO_TEXT_2XS) return null
		const width = Math.min(capacity, Math.max(2 * MIO_TEXT_2XS, limit))
		if (fallback?.width !== width) fallback = valueSize(text, vertical, crossLimit, 0, true, width)
		return fallback
	}
}
