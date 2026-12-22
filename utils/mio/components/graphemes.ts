// 部分 App 和小程序运行时没有 Intl.Segmenter。仅在遇到复杂字符时初始化。
let segmenter: Intl.Segmenter | null | undefined

/** 两个区域指示符共同组成一面旗帜。 */
function isRegional(code: number): boolean {
	return code >= 0x1f1e6 && code <= 0x1f1ff
}

/** 未提供字素分段器时，保留组合音标、肤色、变体、旗帜、键帽和 ZWJ 表情。 */
export function fallbackGraphemes(text: string, limit: number): string[] {
	const result: string[] = []
	let joinNext = false
	let regional = false
	for (const ch of text) {
		const code = ch.codePointAt(0) ?? 0
		const flag = isRegional(code)
		const extend = code === 0x200d || code === 0x20e3 ||
			(code >= 0x300 && code <= 0x36f) || (code >= 0xfe00 && code <= 0xfe0f) ||
			(code >= 0x1f3fb && code <= 0x1f3ff) || (code >= 0xe0020 && code <= 0xe007f) ||
			(code >= 0xe0100 && code <= 0xe01ef) || code === 0x3099 || code === 0x309a
		if (result.length > 0 && (extend || joinNext || (flag && regional) || (ch === '\n' && result[result.length - 1] === '\r'))) {
			result[result.length - 1] += ch
		} else {
			if (result.length >= limit) break
			result.push(ch)
		}
		regional = flag && !regional
		joinNext = code === 0x200d
	}
	return result
}

/** 按完整字素拆分，可限制返回的字素数量。 */
export function splitGraphemes(text: string, limit = Infinity): string[] {
	if (/^[\x20-\x7e\u4e00-\u9fff]*$/.test(text)) return text.slice(0, limit).split('')
	if (segmenter === undefined) {
		segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
			? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
	}
	if (!segmenter) return fallbackGraphemes(text, limit)
	const result: string[] = []
	for (const part of segmenter.segment(text)) {
		result.push(part.segment)
		if (result.length >= limit) break
	}
	return result
}
