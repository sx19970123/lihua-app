import type { MioCountDownCurrent } from '@/components/mio-count-down/types'

export type CountDownPart = { key: string, text: string, value?: number, digits?: number }
type Token = { key: string, field: number, text: string }

const units = [86400000, 3600000, 60000, 1000]

/** 识别连续的时间字段和 [原样文字]，秒后可接一至三位小数。 */
function parseFormat(format?: string) {
	if (!format || typeof format !== 'string') return null
	const tokens: Token[] = []
	let first = -1
	let last = -1
	let step = 1000
	for (const token of format.match(/\[[^\[\]]*\]|D+|H+|m+|s+|S+|[^\[\]a-zA-Z]+|./g) ?? []) {
		const key = token[0]
		const field = 'DHmsS'.indexOf(key)
		if (field < 0) {
			if (/^[a-zA-Z\[\]]$/.test(token)) return null
			const text = key === '[' ? token.slice(1, -1) : token
			const previous = tokens[tokens.length - 1]
			if (previous?.field === -1) previous.text += text
			else if (text) tokens.push({ key: 'text' + tokens.length, field, text })
			continue
		}
		if (last >= 0 && field !== last + 1) return null
		if (key === 'S') {
			if (last !== 3 || token.length > 3) return null
			step = 10 ** (3 - token.length)
		} else {
			if (token.length > 2) return null
			if (first < 0) first = field
			step = units[field]
		}
		last = field
		tokens.push({ key, field, text: token })
	}
	return first < 0 ? null : { tokens, first, step }
}

/** 格式变化时编译一次，调度和展示共用最小时间单位（毫秒）。 */
export function compileFormat(format?: string) {
	const { tokens, first, step } = parseFormat(format) ?? parseFormat('HH:mm:ss')!
	// 缓存只属于当前格式。替换变化的段，已交给视图的数组和数位保持不变。
	const segments: CountDownPart[] = tokens.map(({ key, text }) => ({ key, text }))

	/** 先按精度进位再拆分，只有展示中的最高位累计更高单位。 */
	function render(remaining: number, running: boolean) {
		if (!Number.isFinite(remaining) || remaining <= 0 || remaining > Number.MAX_SAFE_INTEGER) remaining = 0
		const ms = Math.ceil(remaining)
		const rounded = Math.ceil(ms / step) * step
		const days = Math.floor(rounded / units[0])
		const hours = Math.floor(rounded / units[1]) % 24
		const minutes = Math.floor(rounded / units[2]) % 60
		const seconds = Math.floor(rounded / units[3]) % 60
		const milliseconds = rounded % 1000
		const values = [days, hours, minutes, seconds]
		values[first] = Math.floor(rounded / units[first])
		let text = ''
		for (let i = 0; i < tokens.length; i++) {
			const { key, field, text: pattern } = tokens[i]
			if (key === 'S') {
				segments[i] = { key, text: String(milliseconds).padStart(3, '0').slice(0, pattern.length) }
			} else if (field >= 0 && segments[i].value !== values[field]) {
				const value = values[field]
				const digits = pattern.length
				segments[i] = { key, text: String(value).padStart(digits, '0'), value, digits }
			}
			text += segments[i].text
		}
		const current: MioCountDownCurrent = {
			remaining, totalSeconds: Math.ceil(ms / 1000), running: running && remaining > 0,
			text, days, hours, minutes, seconds, milliseconds
		}
		return { current, parts: segments.slice() }
	}

	return { step, render }
}
