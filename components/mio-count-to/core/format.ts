import type { MioCountToProps } from '../types'

export type NumberFormat = Pick<MioCountToProps, 'precision' | 'minDigits' | 'separator' | 'decimalSeparator' | 'trimTrailingZeros'>
export type NumberPart = { key: string, char: string }

const MAX_PRECISION = 20
const MAX_MIN_DIGITS = 32

/** 拆成无符号数字串与小数位数，科学计数法的正指数可以让位数为负。 */
function decimal(value: number) {
	const [mantissa, exponent] = String(Number.isFinite(value) ? Math.abs(value) : 0).split('e')
	const [whole, fraction = ''] = mantissa.split('.')
	return { digits: whole + fraction, scale: fraction.length - Number(exponent ?? 0) }
}

/** 取数值自身的显示精度，供渐变期间固定小数位。 */
export function decimalPlaces(value: number) {
	return Math.min(MAX_PRECISION, Math.max(0, decimal(value).scale))
}

/** 按十进制字符串四舍五入，避免放大浮点数时丢失末位，连续的 9 向前进位。 */
function roundDigits(digits: string, length: number): string {
	if (length < 0) return '0'
	if (length >= digits.length) return digits.padEnd(length, '0')
	if (digits[length] < '5') return digits.slice(0, length)
	let i = length - 1
	while (i >= 0 && digits[i] === '9') i--
	if (i < 0) return '1' + '0'.repeat(length)
	return digits.slice(0, i) + (Number(digits[i]) + 1) + '0'.repeat(length - i - 1)
}

/** 两种动效共用舍入、整数补零和符号判断，取整为零后隐藏负号。 */
function parts(value: number, options: NumberFormat) {
	const { digits, scale } = decimal(value)
	const { precision, minDigits, separator, decimalSeparator, trimTrailingZeros } = options
	const places = Math.max(0, Math.min(MAX_PRECISION, Number.isFinite(precision) ? Math.trunc(precision!) : scale))
	const width = Number.isFinite(minDigits) ? Math.max(1, Math.min(MAX_MIN_DIGITS, Math.trunc(minDigits!))) : 1
	const rounded = roundDigits(digits, digits.length - scale + places).padStart(width + places, '0')
	const point = rounded.length - places
	const fraction = rounded.slice(point)
	return {
		sign: value < 0 && /[1-9]/.test(rounded) ? '-' : '',
		integer: rounded.slice(0, point),
		fraction: trimTrailingZeros ? fraction.replace(/0+$/, '') : fraction,
		decimalSeparator: typeof decimalSeparator === 'string' ? decimalSeparator : '.',
		separator: typeof separator === 'string' ? separator : ''
	}
}

/** 渐变逐帧只生成文本，不分配各数位的滚动节点。 */
export function formatNumber(value: number, options: NumberFormat = {}): string {
	const { sign, integer, fraction, separator, decimalSeparator } = parts(value, options)
	let text = sign + integer
	if (separator && integer.length > 3) {
		let i = integer.length % 3 || 3
		text = sign + integer.slice(0, i)
		for (; i < integer.length; i += 3) text += separator + integer.slice(i, i + 3)
	}
	return fraction ? text + decimalSeparator + fraction : text
}

/** 按相对小数点的位置复用列，增减位数时保持个位和小数各位的身份。 */
export function splitNumber(value: number, options: NumberFormat = {}): NumberPart[] {
	const { sign, integer, fraction, separator, decimalSeparator } = parts(value, options)
	const result: NumberPart[] = []
	if (sign) result.push({ key: 'sign', char: sign })
	for (let i = 0; i < integer.length; i++) {
		const index = integer.length - i - 1
		result.push({ key: 'i' + index, char: integer[i] })
		if (separator && index > 0 && index % 3 === 0) result.push({ key: 's' + index, char: separator })
	}
	if (fraction && decimalSeparator) result.push({ key: 'point', char: decimalSeparator })
	for (let i = 0; i < fraction.length; i++) result.push({ key: 'f' + (i + 1), char: fraction[i] })
	return result
}
