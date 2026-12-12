export type TimeUnit = 'hour' | 'minute' | 'second'

/** 用当天起点或终点补齐省略的单位，按目标精度保留固定宽度。 */
export function normalizeTime(input: string | undefined, precision: TimeUnit, upper = false): string {
	const fallback = upper ? '23:59:59' : '00:00:00'
	const time = typeof input === 'string' && /^(?:[01]\d|2[0-3])(?::[0-5]\d){0,2}$/.test(input)
		? input + fallback.slice(input.length) : fallback
	return time.slice(0, precision === 'hour' ? 2 : precision === 'minute' ? 5 : 8)
}

/** 等长时间字符串按字典序比较，修改高位时一次修正分、秒。 */
export function clampTime(time: string, min: string, max: string): string {
	return time < min ? min : time > max ? max : time
}
