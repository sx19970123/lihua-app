import { MAX_SOURCE, type Attributes, type SvgElement } from './model'

/** XML 只读取元素与带引号的属性，禁止文档类型声明、实体扩展和可执行内容。 */
export function readSvg(source: string): SvgElement {
	if (!source || source.length > MAX_SOURCE) throw new Error('SVG 为空或超过 1 MiB 字符上限')
	const root: SvgElement = { tag: '', attrs: {}, children: [] }
	const stack = [root]
	const tag = /<\s*(\/?)\s*([\w.:-]+)/y
	const attribute = /([\w.:-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y
	let elements = 0
	let cursor = 0
	while (cursor < source.length) {
		const start = source.indexOf('<', cursor)
		const text = source.slice(cursor, start < 0 ? source.length : start)
		if (stack.length === 1 && text.trim()) throw new Error('SVG 根元素外出现文字')
		if (start < 0) break
		const skip = source.startsWith('<!--', start) ? '-->' : source.startsWith('<?xml ', start) ? '?>'
			: source.startsWith('<![CDATA[', start) && stack.length > 1 ? ']]>' : ''
		if (skip) {
			const end = source.indexOf(skip, start + 2)
			if (end < 0) throw new Error('SVG 注释或声明未闭合')
			cursor = end + skip.length
			continue
		}
		tag.lastIndex = start
		const name = tag.exec(source)
		if (!name) throw new Error('无效的 SVG 标签或声明')
		const key = name[2].replace(/^svg:/, '')
		if (/^(?:script|foreignObject|iframe)$/i.test(key)) throw new Error('不支持 SVG 脚本或外部文档')
		cursor = tag.lastIndex
		while (/\s/.test(source.charAt(cursor))) cursor++
		if (name[1]) {
			if (source[cursor++] !== '>' || stack.length <= 1 || stack.pop()?.tag !== key) throw new Error('SVG 标签不匹配')
			continue
		}
		if (++elements > 4096 || stack.length > 32) throw new Error('SVG 结构过于复杂')
		const attrs: Attributes = Object.create(null)
		while (cursor < source.length && source[cursor] !== '>' && source[cursor] !== '/') {
			attribute.lastIndex = cursor
			const field = attribute.exec(source)
			if (!field || /^on/i.test(field[1]) || field[1] in attrs) throw new Error('无效或不支持的 SVG 属性')
			attrs[field[1]] = (field[2] ?? field[3]).trim()
			cursor = attribute.lastIndex
			while (/\s/.test(source.charAt(cursor))) cursor++
		}
		const element: SvgElement = { tag: key, attrs, children: [] }
		stack[stack.length - 1].children.push(element)
		if (source[cursor] === '/') cursor++
		else stack.push(element)
		if (source[cursor++] !== '>') throw new Error('SVG 标签未闭合')
	}
	if (stack.length !== 1 || root.children.length !== 1 || root.children[0].tag !== 'svg') throw new Error('需要完整的 SVG 文件')
	return root.children[0]
}

/** 静态输出必须剔除全部时间轴节点，避免图片控件自行起播。 */
export function isAnimation(tag: string) {
	return /^(animate.*|set|discard)$/.test(tag)
}
