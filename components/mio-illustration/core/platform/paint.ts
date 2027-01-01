import type { Figure, Movie } from '../svg/model'

/** 二分取得不晚于当前时间的最后一行。相同时间的两行代表跳变，精确命中时取右值。 */
export function sampleFrame(frames: number[][], seconds: number, row: number[]) {
	let lo = 0, hi = frames.length
	while (hi - lo > 1) {
		const i = (hi + lo) >> 1
		if (frames[i][0] <= seconds) lo = i
		else hi = i
	}
	const a = frames[lo], b = frames[hi]
	if (!b || seconds <= a[0]) return a
	const k = (seconds - a[0]) / (b[0] - a[0])
	for (let i = 1; i < a.length; i++) row[i] = a[i] + (b[i] - a[i]) * k
	return row
}

/** 各端只需四种标准路径操作。坐标已在解析时转为绝对值。 */
function trace(ctx: CanvasRenderingContext2D, data: number[]) {
	ctx.beginPath()
	for (let i = 0; i < data.length;) {
		switch (data[i++]) {
			case 0: ctx.moveTo(data[i++], data[i++]); break
			case 1: ctx.lineTo(data[i++], data[i++]); break
			case 2: ctx.bezierCurveTo(data[i++], data[i++], data[i++], data[i++], data[i++], data[i++]); break
			case 3: ctx.closePath(); break
		}
	}
}

/** 颜色和透明度已经包含父组样式。 */
function rgba(row: number[], at: number) {
	return 'rgba(' + Math.round(row[at]) + ',' + Math.round(row[at + 1]) + ',' +
		Math.round(row[at + 2]) + ',' + row[at + 3] + ')'
}

// #ifdef APP-IOS || APP-ANDROID
/** 直线按自身方向缩放。多段路径共用一种线型，取较长轴，避免压扁一轴时另一轴的虚线无限变密。 */
function dashScale(path: number[], frame: number[]) {
	const a = frame[1], b = frame[2], c = frame[3], d = frame[4]
	if (path.length === 6 && path[3] === 1) {
		const x = path[4] - path[1], y = path[5] - path[2]
		if (x || y) return Math.hypot(a * x + c * y, b * x + d * y) / Math.hypot(x, y)
	}
	return Math.max(Math.hypot(a, b), Math.hypot(c, d))
}
// #endif

/** 以物理像素居中绘制。每个画布复用一个插值缓冲区，不向 Vue 提交逐帧样式。 */
export function painter(ctx: CanvasRenderingContext2D, movie: Movie) {
	const [x, y, w, h] = movie.box
	const row: number[] = []
	// #ifdef APP-IOS || APP-ANDROID
	const patterns = new Map<Figure, { scale: number, lengths: number[] }>()
	// #endif
	// #ifdef APP-HARMONY
	// 鸿蒙 setLineDash 会原地换算长度。每次从原稿填充同一份画布缓冲区。
	const dashBuffer: number[] = []
	// #endif

	/** App 5.41 的 Canvas 以画布像素解释虚线和偏移，未随 setTransform 缩放。 */
	function dash(shape: Figure, frame: number[], scale: number) {
		let lengths = shape.dash, phase = frame[16]
		// #ifdef APP-IOS || APP-ANDROID
		if (lengths.length) {
			const ratio = scale * dashScale(shape.path, frame)
			let pattern = patterns.get(shape)
			if (!pattern) {
				pattern = { scale: ratio, lengths: lengths.map(v => v * ratio) }
				patterns.set(shape, pattern)
			} else if (pattern.scale !== ratio) {
				pattern.scale = ratio
				for (let i = 0; i < lengths.length; i++) pattern.lengths[i] = lengths[i] * ratio
			}
			lengths = pattern.lengths
			phase *= ratio
		}
		// #endif
		// #ifdef APP-HARMONY
		dashBuffer.length = lengths.length
		for (let i = 0; i < lengths.length; i++) dashBuffer[i] = lengths[i]
		lengths = dashBuffer
		// #endif
		ctx.setLineDash(lengths)
		ctx.lineDashOffset = phase
	}
	return (time: number, width: number, height: number) => {
		const scale = Math.min(width / w, height / h)
		const dx = (width - w * scale) / 2 - x * scale, dy = (height - h * scale) / 2 - y * scale
		ctx.setTransform(1, 0, 0, 1, 0, 0)
		ctx.clearRect(0, 0, width, height)
		for (const shape of movie.figures) {
			const f = sampleFrame(shape.frames, time, row)
			const stroke = f[14] > 0 && f[15] > 0 && !(shape.gapCovers && f[16] === shape.dash[0])
			if ((!stroke && !f[10]) || f[1] * f[4] === f[2] * f[3]) continue
			ctx.setTransform(scale * f[1], scale * f[2], scale * f[3], scale * f[4], dx + scale * f[5], dy + scale * f[6])
			trace(ctx, shape.path)
			if (f[10] > 0) {
				ctx.fillStyle = rgba(f, 7)
				if (shape.evenOdd) ctx.fill('evenodd')
				else ctx.fill()
			}
			if (stroke) {
				ctx.strokeStyle = rgba(f, 11)
				ctx.lineWidth = f[15]
				ctx.lineCap = shape.cap
				ctx.lineJoin = shape.join
				ctx.miterLimit = shape.miter
				dash(shape, f, scale)
				ctx.stroke()
			}
		}
	}
}
