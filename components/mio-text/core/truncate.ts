import { splitGraphemes } from '@/utils/mio/components/graphemes'
import type { MioTextEllipsisPosition } from '../types'

export interface TextRun {
	body: string
	action: string
}

export interface TextLayout {
	collapsed: TextRun
	expanded: TextRun
	/** 本次插入的省略号之前，收展两态都保留的原文。 */
	prefix: string
	lineHeight: number
	collapsedHeight: number
	expandedHeight: number
}

export interface TextOptions {
	text: string
	lines: number
	position: MioTextEllipsisPosition
	expandable: boolean
	expandText: string
	collapseText: string
	hideCollapse: boolean
}

/** 行内按钮只占用实际文案宽度，省略号跟随正文颜色。 */
function actionLabel(label: string, fallback: string) {
	return '\u00a0' + (label.trim() || fallback).replace(/[\r\n]+/g, ' ')
}

/** 从字素边界取左右两段，中间省略时将奇数余位留给文件名后缀。 */
export function truncateText(parts: string[], keep: number, position: MioTextEllipsisPosition) {
	const head = position === 'start' ? 0 : position === 'middle' ? Math.floor(keep / 2) : keep
	const tail = keep - head
	const left = parts.slice(0, head).join('').trimEnd()
	const right = parts.slice(parts.length - tail).join('').trimStart()
	return { body: left + '…' + right, prefix: left }
}

/** 按真实排版高度搜索能和操作文字一起放入指定行数的最长片段。 */
export async function fitText(options: TextOptions, lineHeight: number, measure: (run: TextRun) => Promise<number>): Promise<TextLayout> {
	const { text, lines, position, expandable } = options
	const full = { body: text, action: '' }
	const height = await measure(full)
	const limit = lines * lineHeight + 0.5
	if (height <= limit) return { collapsed: full, expanded: full, prefix: text, lineHeight, collapsedHeight: height, expandedHeight: height }

	const action = expandable ? actionLabel(options.expandText, '展开') : ''
	const expanded = expandable && !options.hideCollapse
		? { body: text, action: actionLabel(options.collapseText, '收起') } : full
	const expandedHeight = expanded === full ? height : await measure(expanded)
	// 长文尾省略先试预计可见字数的两倍，多取一个字素判断是否取完。
	// 高度比例只用于缩小搜索范围，遇到开头字窄或后文空行多时仍按实测扩到全文。
	const bound = position === 'end' ? Math.ceil(2 * text.length * limit / height) : text.length
	let parts = splitGraphemes(text, bound + 1)
	let low = 0
	let high = parts.length - 1
	let collapsed = { body: '…', action }
	let prefix = ''
	let collapsedHeight = 0
	while (low <= high) {
		const checkBound = high === bound
		const mid = checkBound ? high : Math.floor((low + high) / 2)
		const cut = truncateText(parts, mid, position)
		const run = { body: cut.body, action }
		const measured = await measure(run)
		// 极窄窗口下优先保留可用的展开入口，复用最后一次量测。
		if (measured <= limit || mid === 0) {
			collapsed = run
			prefix = cut.prefix
			collapsedHeight = measured
			low = mid + 1
			if (checkBound) {
				parts = splitGraphemes(text)
				high = parts.length - 1
			}
		} else {
			high = mid - 1
		}
	}
	return { collapsed, expanded, prefix, lineHeight, collapsedHeight, expandedHeight }
}
