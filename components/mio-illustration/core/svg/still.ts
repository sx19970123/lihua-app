import { length, MAX_SOURCE, numbers, type Attributes, type SvgElement } from './model'
import { parsePath } from './path'
import { defaults, property } from './style'

// 只输出绘制所需的属性。禁止把动画的 attributeName 直接拼进 XML。
const geometryKeys = new Set(['d', 'points', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
	'width', 'height', 'pathLength'])
const paintKeys = new Set([...Object.keys(defaults), 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
	'stroke-miterlimit', 'fill-rule', 'visibility'])

/** values 优先于 to，允许导出工具在最后一个值后多写一个分号。 */
function endpoint(p: Attributes) {
	if (!p.values) return p.to
	const list = p.values.replace(/;\s*$/, '')
	return list.slice(list.lastIndexOf(';') + 1).trim()
}

/** 只写回可以独立确定的终值。路径形变只需读取目标轮廓，无需对齐起止路径的控制点。 */
export function applyEndpoint(attrs: Attributes, child: SvgElement) {
	const p = child.attrs
	if (p.href || p['xlink:href'] || !['animate', 'animateTransform', 'animateColor', 'set'].includes(child.tag)) return
	const name = p.attributeName
	if (!geometryKeys.has(name) && !paintKeys.has(name)) return
	let value = endpoint(p)
	if (!value) return
	if (child.tag === 'animateTransform') {
		if (name !== 'transform' || !/^[a-zA-Z]+$/.test(p.type)) return
		value = p.type + '(' + value + ')'
	} else if (p.additive === 'sum') return
	// 单个终值无效时保留这个属性的原值，其他图层仍能显示完成态。
	try {
		if (name === 'd') {
			if (!parsePath(value).length) return
		} else if (name === 'points') {
			const points = numbers(value)
			if (!points.length || points.length % 2) return
		} else if (geometryKeys.has(name)) length(value)
		else if (Object.prototype.hasOwnProperty.call(defaults, name)) property(name, value)
		else if (name === 'stroke-dasharray' && value !== 'none') numbers(value.replace(/px\b/g, ''))
		else if (name === 'stroke-miterlimit') length(value)
	} catch { return }
	attrs[name] = p.additive === 'sum' && attrs[name] ? attrs[name] + ' ' + value : value
}

/** 从已校验的图形生成独立静态图。内联样式已展开，不保留脚本、外部资源和时间轴。 */
export function stillSvg(root: SvgElement) {
	const parts: string[] = []
	/** 仅保留分组和基本图形，连同动画子树一起移除描述和样式节点。 */
	function append(node: SvgElement) {
		const { tag, attrs } = node
		if (attrs.display === 'none' || !/^(svg|g|path|line|polyline|polygon|circle|ellipse|rect)$/.test(tag)) return
		parts.push('<' + tag)
		if (node === root) parts.push(' xmlns="http://www.w3.org/2000/svg"')
		for (const key of Object.keys(attrs)) {
			if (!geometryKeys.has(key) && !paintKeys.has(key) && key !== 'viewBox' && key !== 'preserveAspectRatio') continue
			const value = attrs[key].replace(/&/g, '&amp;').replace(/"/g, '&quot;')
			parts.push(' ' + key + '="' + value + '"')
		}
		if (node === root || tag === 'g') {
			parts.push('>')
			for (const child of node.children) append(child)
			parts.push('</' + tag + '>')
		} else parts.push('/>')
	}
	append(root)
	const source = parts.join('')
	if (source.length > MAX_SOURCE) throw new Error('静态 SVG 超出大小上限')
	return source
}
