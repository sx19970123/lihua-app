import { alpha } from '@/utils/mio/components/color'
import { MIO_GAP_SM, MIO_LEADING_2XS, MIO_LEADING_SM, MIO_TEXT_SM, MIO_TEXT_2XS } from '@/utils/mio/tokens'

// 读数比推动它的触点快一点，在触点抵达端点前完成穿越。
export const VALUE_PUSH_SPEED = 1.25
export const VALUE_SNAP_AT = 0.6
/** 更长的文案由单个文字节点排版。 */
export const MAX_VALUE_GLYPHS = 8
export const VALUE_BLUR_PX = 3
/** 两种绘制路径共用边缘效果。blurAt 是虚化达到峰值时读数框被裁掉的比例。 */
export const READOUT_EDGE = { blurPx: 5, blurAt: 0.64, shrinkAlong: 0.26, shrinkAcross: 0.64 } as const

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
	const { cells, pitch, font, rotate, upright, span } = label
	const direction = (side === 'start') !== rotate ? 1 : -1
	const travel = span + 2 * gap
	const center = (0.5 - depth) * travel
	const ink = valueInk(color, (depth * travel - gap) / span)
	return cells.map(({ char, left, width }, index) => {
		const distance = center + (index - (cells.length - 1) / 2) * pitch * direction
		// 越靠近管口收得越紧，沿行进方向保留更多字宽。
		const t = Math.max(0, Math.min(1, depth * travel / gap, 1 - distance / (font * 1.4)))
		const squeeze = t * t * (3 - 2 * t)
		const along = 1 - READOUT_EDGE.shrinkAlong * squeeze
		const across = 1 - READOUT_EDGE.shrinkAcross * squeeze
		const transform = upright ? 'scale(' + across + ', ' + along + ')' : 'scale(' + along + ', ' + across + ')'
		return { char, style: { left, width, ...ink, transform } }
	})
}

/** 数字前景的同色柔化轮廓。偏移量只用于将窗口外的字形投影回原位。 */
export function valueShadow(color: string, radius: number, offsetY = 0) {
	return '0px ' + offsetY + 'px ' + radius + 'px ' + color
}

/** 只柔化穿过管口的字。逐渐减淡实字，用同色、零偏移的阴影保留轮廓，不模糊下方的进度色。 */
export function valueInk(color: string, clipped: number) {
	// 限制阴影档位，减少慢拖时重复更新文字样式。
	const t = Math.max(0, Math.min(1, clipped / READOUT_EDGE.blurAt))
	const soft = Math.round(t * t * (3 - 2 * t) * 16) / 16
	if (!soft) return { color, textShadow: 'none' }
	return {
		color: alpha(color, 1 - 0.875 * soft),
		textShadow: valueShadow(alpha(color, soft), READOUT_EDGE.blurPx * soft)
	}
}

/** 字距与绘制框分开。数字变成 % 时，即使原生节点被复用，也有足够的空间画完整个字。 */
function valueCells(text: string, width: number, font: number, split: boolean) {
	if (!split) return [{ char: text, left: '0px', width: width + 'px' }]
	const chars = text.split('')
	const advances = chars.map(char => font * (/[.,]/.test(char) ? 0.32 : /[0-9+\-]/.test(char) ? 0.65 : 1))
	const box = font + 2 * READOUT_EDGE.blurPx
	let x = (width - advances.reduce((sum, step) => sum + step, 0)) / 2
	return chars.map((char, index) => {
		const step = advances[index]
		const left = x + (step - box) / 2
		x += step
		return { char, left: left + 'px', width: box + 'px' }
	})
}

export function valuePitch(width: number, font: number, count: number) {
	return Math.min(font * 0.72, width / count)
}

/** 数值按两端和相邻刻度预留位数。长文案保留单个文字节点，由原生排版处理省略号。 */
function valueSize(text: string, vertical: boolean, crossLimit: number, reservedDigits: number, small: boolean, maxWidth = Infinity) {
	const font = small ? MIO_TEXT_2XS : MIO_TEXT_SM
	const height = small ? MIO_LEADING_2XS : MIO_LEADING_SM
	const units = text.replace(/[0-9.,\-+]/g, '').length
	const digits = units === text.length ? 0 : Math.max(reservedDigits, text.length - units)
	const natural = Math.ceil(digits * font * 0.65 + units * font)
	const width = Math.min(natural, maxWidth)
	const ellipsis = natural > width
	const rotate = vertical && width > crossLimit
	const upright = vertical && !rotate
	const split = !ellipsis && !upright && text.length <= MAX_VALUE_GLYPHS && /^[0-9.,+%‰×°℃:/a-zA-Z\u4e00-\u9fff-]+$/.test(text)
	const cells = valueCells(text, width, font, split)
	const pitch = valuePitch(width, font, cells.length)
	return { text, width, height, rotate, upright, cells, pitch, font, small, ellipsis, span: upright ? MIO_LEADING_SM : width }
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
			const tight = valueSize(compact.text, vertical, crossLimit, 0, true)
			return tight.span <= capacity ? tight : null
		}
		if (capacity < 2 * MIO_TEXT_2XS) return null
		return valueSize(text, vertical, crossLimit, 0, true, Math.min(capacity, Math.max(2 * MIO_TEXT_2XS, limit)))
	}
}
