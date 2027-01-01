import { length, numbers, scalar, type Attributes } from './model'

/** 用弦长和控制多边形的差决定是否继续二分。只在解析虚线时量一次路径。 */
function cubicLength(x: number, y: number, a: number, b: number, c: number, d: number, u: number, v: number, depth: number): number {
	const chord = Math.hypot(u - x, v - y)
	const polygon = Math.hypot(a - x, b - y) + Math.hypot(c - a, d - b) + Math.hypot(u - c, v - d)
	if (depth === 8 || polygon - chord < Math.max(.001, chord * .0001)) return (chord + polygon) / 2
	const ax = (x + a) / 2, ay = (y + b) / 2, dx = (c + u) / 2, dy = (d + v) / 2
	const bx = (ax + (a + c) / 2) / 2, by = (ay + (b + d) / 2) / 2
	const cx = (dx + (a + c) / 2) / 2, cy = (dy + (b + d) / 2) / 2
	const mx = (bx + cx) / 2, my = (by + cy) / 2
	return cubicLength(x, y, ax, ay, bx, by, mx, my, depth + 1) + cubicLength(mx, my, cx, cy, dx, dy, u, v, depth + 1)
}

/** 闭合命令还要计入到当前子路径起点的一段。 */
function pathLength(path: number[]) {
	let total = 0, x = 0, y = 0, startX = 0, startY = 0
	for (let i = 0; i < path.length;) {
		const op = path[i++]
		if (op === 0) {
			startX = x = path[i++]
			startY = y = path[i++]
		} else if (op === 2) {
			total += cubicLength(x, y, path[i], path[i + 1], path[i + 2], path[i + 3], path[i + 4], path[i + 5], 0)
			x = path[i + 4]
			y = path[i + 5]
			i += 6
		} else {
			const u = op === 3 ? startX : path[i++], v = op === 3 ? startY : path[i++]
			total += Math.hypot(u - x, v - y)
			x = u
			y = v
		}
	}
	return total
}

/** pathLength="1" 等归一化写法要同时换算虚线段与偏移，奇数段按 SVG 规则重复。 */
export function dashPattern(input: string | undefined, attrs: Attributes, path: number[], budget: { dashes: number }) {
	const dash = input && input !== 'none' ? numbers(input.replace(/px\b/g, '')) : []
	if (!dash.length || dash.every(v => v === 0)) return { dash: [], factor: 1, gapCovers: false }
	if (dash.length > 128 || dash.some(v => v < 0)) throw new Error('SVG 虚线数组无效')
	if (dash.length % 2) dash.push(...dash)
	const total = pathLength(path)
	const factor = attrs.pathLength && total > 0 ? scalar(total / length(attrs.pathLength)) : 1
	// 与时间轴的虚线偏移保持相同精度，避免不同的曲线测长误差留下一个圆点。
	const lengths = dash.map(v => Math.round(scalar(v * factor) * 1e6) / 1e6)
	// 按实际提交的精度检查周期，整帧共用展开上限，避免多条路径叠加到数百万段。
	const period = lengths.reduce((sum, v) => sum + v, 0)
	if (period < .00001) throw new Error('SVG 虚线过密')
	budget.dashes -= Math.ceil(total / period) * lengths.length
	if (budget.dashes < 0) throw new Error('SVG 虚线过密')
	const gapCovers = total > 0 && lengths[0] > 0 && lengths[1] >= total - 1e-6
	return { dash: lengths, factor, gapCovers }
}
