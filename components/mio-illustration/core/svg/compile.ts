import { animation, timelineKind } from './animation'
import { dashPattern } from './dash'
import { frames, type Layer } from './frames'
import { length, numbers, type Attributes, type Movie, type SvgElement } from './model'
import { geometry } from './path'
import { applyEndpoint, stillSvg } from './still'
import { defaults, presentation, property } from './style'
import { isAnimation, readSvg } from './xml'

/** 动画视口使用等比居中。仅有 width、height 的 SVG 以原点作为左上角。 */
function viewBox(p: Attributes) {
	const box = p.viewBox ? numbers(p.viewBox) : [0, 0, length(p.width), length(p.height)]
	if (box.length !== 4 || box[2] < .0001 || box[3] < .0001) throw new Error('动态 SVG 需要有效的 viewBox 或宽高')
	if (p.preserveAspectRatio && !/^xMidYMid(?:\s+meet)?$/.test(p.preserveAspectRatio)) throw new Error('仅支持等比居中的 SVG')
	return box
}

/** 返回可直接交给图片控件的静态 SVG，或共用的矢量播放数据。 */
export function compileSvg(source: string): Movie | string {
	const root = readSvg(source)
	const css = /@(?:-\w+-)?keyframes\b|(?:^|[;"'\s{])(?:-\w+-)?animation(?:-name)?\s*:/i.test(source)
	const kind = css ? 'still' : timelineKind(root)
	if (kind === 'none') return source
	const still = kind === 'still'
	// 静态图可由系统图片控件确定固有尺寸，只有时间轴绘制需要明确的坐标系。
	const box = still && !root.attrs.viewBox ? [] : viewBox(root.attrs)
	const movie: Movie = { box, duration: 0, loop: false, figures: [] }
	const timeline: { layers: Layer[], factor: number }[] = []
	const budget = { frames: 16384, work: 500000, dashes: 32768 }
	let coordinates = 0, figures = 0

	/** 每个元素只解析一次，子元素继承组样式，但不继承几何属性。 */
	function visit(node: SvgElement, parents: Layer[], brushes: Attributes) {
		const p = presentation(node.attrs)
		if (still) {
			for (const child of node.children) if (isAnimation(child.tag)) applyEndpoint(p, child)
		}
		if (p.display === 'none') return
		const layer: Layer = { style: {}, tracks: [] }
		for (const key of Object.keys(defaults)) {
			if (p[key] != null && p[key] !== 'inherit') layer.style[key] = property(key, p[key])
		}
		const brush = { ...brushes }
		for (const key of ['stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'fill-rule']) {
			if (p[key] != null && p[key] !== 'inherit') brush[key] = p[key]
		}
		const layers = parents.concat(layer)
		const group = node === root || node.tag === 'g'
		const children: SvgElement[] = []
		for (const child of node.children) {
			if (['title', 'desc', 'metadata'].includes(child.tag)) continue
			if (still && (child.tag === 'style' || isAnimation(child.tag))) continue
			if (child.tag === 'animate' || child.tag === 'animateTransform') {
				const track = animation(child)
				movie.duration = Math.max(movie.duration, track.end)
				movie.loop ||= track.infinite
				layer.tracks.push(track)
			} else if (group && child.tag !== 'svg') children.push(child)
			else throw new Error('不支持的 SVG 子元素 ' + child.tag)
		}
		if (group) {
			for (const child of children) visit(child, layers, brush)
			return
		}

		const path = geometry(node.tag, p)
		if (!path.length) return
		coordinates += path.length
		if (coordinates > 131072 || ++figures > 1024) throw new Error('SVG 图形过多')
		const { dash, factor, gapCovers } = dashPattern(brush['stroke-dasharray'], p, path, budget)
		// 静态图遵守同样的图形和虚线预算，无需缓存坐标和时间轴。
		if (still) return
		const cap = brush['stroke-linecap'], join = brush['stroke-linejoin']
		movie.figures.push({
			path, dash, gapCovers, cap: cap === 'round' || cap === 'square' ? cap : 'butt',
			join: join === 'round' || join === 'bevel' ? join : 'miter',
			miter: Math.max(1, length(brush['stroke-miterlimit'], 4)), evenOdd: brush['fill-rule'] === 'evenodd',
			frames: []
		})
		timeline.push({ layers, factor })
	}
	visit(root, [], {})
	if (!figures) throw new Error('SVG 没有可显示的图形')
	if (still) return stillSvg(root)
	if (!movie.duration) throw new Error('SVG 没有可播放的动画')
	// 所有轨道就绪后再确定一轮的终点，消除图形排列顺序对重复动画的影响。
	timeline.forEach(({ layers, factor }, i) => {
		movie.figures[i].frames = frames(layers, factor, movie.duration, budget)
	})
	return movie
}
