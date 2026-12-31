import { length, numbers, scalar, type Attributes } from './model'

/** SVG 2 附录 B：把端点弧线分成不超过 90° 的三次贝塞尔段。 */
function appendArc(data: number[], x: number, y: number, rx: number, ry: number, angle: number,
	large: boolean, sweep: boolean, endX: number, endY: number) {
	if (x === endX && y === endY) return
	if (!rx || !ry) {
		data.push(1, endX, endY)
		return
	}
	const rad = angle * Math.PI / 180
	const c = Math.cos(rad), s = Math.sin(rad)
	const dx = (x - endX) / 2, dy = (y - endY) / 2
	const u = c * dx + s * dy, v = c * dy - s * dx
	const k = Math.max(1, Math.hypot(u / rx, v / ry))
	rx *= k
	ry *= k
	const a = u / rx, b = v / ry
	const ratio = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, 1 / (a * a + b * b) - 1))
	const cx = b * ratio, cy = -a * ratio
	let t = Math.atan2(b - cy, a - cx)
	let span = Math.atan2(-b - cy, -a - cx) - t
	if (sweep && span < 0) span += 2 * Math.PI
	if (!sweep && span > 0) span -= 2 * Math.PI
	const count = Math.ceil(Math.abs(span) / (Math.PI / 2))
	const step = span / count, multiplier = 4 / 3 * Math.tan(step / 4)
	for (let index = 1; index <= count; index++) {
		const vx = -rx * Math.sin(t), vy = ry * Math.cos(t)
		t += step
		const nx = rx * (cx + Math.cos(t)), ny = ry * (cy + Math.sin(t))
		const px = index === count ? endX : endX + dx + c * nx - s * ny
		const py = index === count ? endY : endY + dy + s * nx + c * ny
		const wx = -rx * Math.sin(t), wy = ry * Math.cos(t)
		data.push(2, x + multiplier * (c * vx - s * vy), y + multiplier * (s * vx + c * vy),
			px - multiplier * (c * wx - s * wy), py - multiplier * (s * wx + c * wy), px, py)
		x = px
		y = py
	}
}

/** 同时兼容相对坐标、省略重复命令、紧邻的弧线标志和省略整数位的坐标。 */
export function parsePath(input: string): number[] {
	const numeric = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
	let cursor = 0
	/** 消费坐标分隔符。 */
	function space() {
		while (/[\s,]/.test(input.charAt(cursor))) cursor++
	}
	/** 任一缺失的参数都会中止整条路径，避免停在原位置重复解析。 */
	function read() {
		space()
		numeric.lastIndex = cursor
		const match = numeric.exec(input)
		if (!match) throw new Error('SVG 路径参数缺失')
		cursor = numeric.lastIndex
		return scalar(Number(match[0]))
	}
	/** 弧线标志始终只有一个字符。 */
	function flag() {
		space()
		const value = input[cursor++]
		if (value !== '0' && value !== '1') throw new Error('无效的 SVG 圆弧标志')
		return value === '1'
	}

	const data: number[] = []
	let x = 0, y = 0, originX = 0, originY = 0
	let ctrlX = 0, ctrlY = 0, last = '', command = ''
	space()
	while (cursor < input.length) {
		if (/[a-zA-Z]/.test(input[cursor])) command = input[cursor++]
		const op = command.toUpperCase()
		if (!command || (!last && op !== 'M')) throw new Error('无效的 SVG 路径起点')
		const ox = op === command ? 0 : x, oy = op === command ? 0 : y
		if (op === 'Z') {
			data.push(3)
			x = originX
			y = originY
			command = ''
		} else if (op === 'A') {
			const rx = Math.abs(read()), ry = Math.abs(read()), angle = read()
			const large = flag(), sweep = flag()
			const px = ox + read(), py = oy + read()
			appendArc(data, x, y, rx, ry, angle, large, sweep, px, py)
			x = px
			y = py
		} else if (op === 'C' || op === 'S') {
			const reflect = op === 'S' && (last === 'C' || last === 'S')
			const x1 = op === 'C' ? ox + read() : reflect ? x * 2 - ctrlX : x
			const y1 = op === 'C' ? oy + read() : reflect ? y * 2 - ctrlY : y
			ctrlX = ox + read()
			ctrlY = oy + read()
			x = ox + read()
			y = oy + read()
			data.push(2, x1, y1, ctrlX, ctrlY, x, y)
		} else if (op === 'Q' || op === 'T') {
			const reflect = op === 'T' && (last === 'Q' || last === 'T')
			ctrlX = op === 'Q' ? ox + read() : reflect ? x * 2 - ctrlX : x
			ctrlY = op === 'Q' ? oy + read() : reflect ? y * 2 - ctrlY : y
			const px = ox + read(), py = oy + read()
			data.push(2, (x + 2 * ctrlX) / 3, (y + 2 * ctrlY) / 3, (px + 2 * ctrlX) / 3, (py + 2 * ctrlY) / 3, px, py)
			x = px
			y = py
		} else if (op === 'M' || op === 'L' || op === 'H' || op === 'V') {
			if (op !== 'V') x = ox + read()
			if (op !== 'H') y = oy + read()
			data.push(op === 'M' ? 0 : 1, x, y)
			if (op === 'M') {
				originX = x
				originY = y
				command = command === 'm' ? 'l' : 'L'
			}
		} else throw new Error('不支持的 SVG 路径命令 ' + op)
		last = op
		space()
		if (data.length > 65536) throw new Error('SVG 路径过长')
	}
	data.forEach(scalar)
	return data
}

/** 基础图形只在加载时展开，保留 SVG 规定的描边起点和方向。 */
export function geometry(tag: string, p: Attributes): number[] {
	switch (tag) {
		case 'path': return parsePath(p.d ?? '')
		case 'line': return [0, length(p.x1), length(p.y1), 1, length(p.x2), length(p.y2)]
		case 'polyline':
		case 'polygon': {
			const points = numbers(p.points ?? '')
			if (points.length % 2) throw new Error('SVG 坐标应成对出现')
			const data: number[] = []
			for (let i = 0; i < points.length; i += 2) data.push(i === 0 ? 0 : 1, points[i], points[i + 1])
			if (points.length && tag === 'polygon') data.push(3)
			return data
		}
		case 'ellipse':
		case 'circle': {
			const cx = length(p.cx), cy = length(p.cy)
			const rx = length(tag === 'circle' ? p.r : p.rx)
			const ry = length(tag === 'circle' ? p.r : p.ry)
			if (rx <= 0 || ry <= 0) return []
			const data = [0, cx + rx, cy]
			appendArc(data, cx + rx, cy, rx, ry, 0, false, true, cx - rx, cy)
			appendArc(data, cx - rx, cy, rx, ry, 0, false, true, cx + rx, cy)
			data.push(3)
			return data
		}
		case 'rect': {
			const x = length(p.x), y = length(p.y), w = length(p.width), h = length(p.height)
			if (w <= 0 || h <= 0) return []
			const rx = Math.min(w / 2, length(p.rx ?? p.ry)), ry = Math.min(h / 2, length(p.ry ?? p.rx))
			if (rx <= 0 || ry <= 0) return [0, x, y, 1, x + w, y, 1, x + w, y + h, 1, x, y + h, 3]
			const arc = 'a' + rx + ' ' + ry + ' 0 0 1 '
			return parsePath('M' + (x + rx) + ' ' + y + 'H' + (x + w - rx) + arc + rx + ' ' + ry
				+ 'V' + (y + h - ry) + arc + -rx + ' ' + ry + 'H' + (x + rx) + arc + -rx + ' ' + -ry
				+ 'V' + (y + ry) + arc + rx + ' ' + -ry + 'Z')
		}
		default: throw new Error('动态 SVG 不支持元素 ' + tag)
	}
}
