export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type CropRect = Point & Size
export type CropEdit = { frame: CropRect; center: Point; scale: number; turns: number; flipped: boolean; ratio: string }
/** 拖动点相对裁剪框的方向：角是两轴各 ±1，边是单轴 ±1、另一轴为 0。 */
export type Grip = { x: number; y: number }

// 拖动角和边时遵循相同的裁剪框最短边限制，舞台不足时以可用空间为准。
const MIN_FRAME_EDGE = 44

/** 将有效区间内的数值限制在边界之间。 */
export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value))
}

/** 返回旋转后显示在屏幕上的图片尺寸。 */
export function orientedSize(image: Size, turns: number): Size {
	return turns % 2 === 0 ? image : { width: image.height, height: image.width }
}

/** 计算矩形中心。 */
export function midpoint(rect: CropRect): Point {
	return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

/** 在可用区域内居中放入指定比例的最大裁剪框。 */
export function fitFrame(area: CropRect, ratio: number): CropRect {
	const width = Math.min(area.width, area.height * ratio)
	const height = Math.min(area.height, area.width / ratio)
	return { x: area.x + (area.width - width) / 2, y: area.y + (area.height - height) / 2, width, height }
}

/** 以铺满裁剪框为缩放下限，允许在此基础上放大到 12 倍。size 为旋转后的尺寸。 */
export function limitScale(value: number, frame: Size, size: Size): number {
	const minimum = Math.max(frame.width / size.width, frame.height / size.height)
	return clamp(value, minimum, minimum * 12)
}

/** 保证照片覆盖整个裁剪框，同时限制放大倍数。 */
export function cover(edit: CropEdit, image: Size): CropEdit {
	const size = orientedSize(image, edit.turns)
	const frame = edit.frame
	const scale = limitScale(edit.scale, frame, size)
	const center = midpoint(frame)
	const rangeX = Math.max(0, (size.width * scale - frame.width) / 2)
	const rangeY = Math.max(0, (size.height * scale - frame.height) / 2)
	return {
		...edit, scale,
		center: {
			x: clamp(edit.center.x, center.x - rangeX, center.x + rangeX),
			y: clamp(edit.center.y, center.y - rangeY, center.y + rangeY)
		}
	}
}

/** 判断拖动点是否在边上：边上只有一个方向。 */
export function isEdge(grip: Grip): boolean {
	return grip.x === 0 || grip.y === 0
}

/** 拖动一个角时，以对角为锚点，同时约束最小尺寸和舞台边界。 */
export function resizeFrame(frame: CropRect, area: CropRect, corner: Grip, delta: Point, ratio: number): CropRect {
	const anchorX = corner.x < 0 ? frame.x + frame.width : frame.x
	const anchorY = corner.y < 0 ? frame.y + frame.height : frame.y
	const maxWidth = corner.x < 0 ? anchorX - area.x : area.x + area.width - anchorX
	const maxHeight = corner.y < 0 ? anchorY - area.y : area.y + area.height - anchorY
	const proposedWidth = frame.width + delta.x * corner.x
	const proposedHeight = frame.height + delta.y * corner.y
	let width = clamp(proposedWidth, Math.min(MIN_FRAME_EDGE, maxWidth), maxWidth)
	let height = clamp(proposedHeight, Math.min(MIN_FRAME_EDGE, maxHeight), maxHeight)
	if (ratio > 0) {
		// 将拖动位移投影到锁定比例的对角线上。
		const maximum = Math.min(maxWidth, maxHeight * ratio)
		const minimum = Math.min(maximum, MIN_FRAME_EDGE * Math.max(1, ratio))
		const inverse = 1 / ratio
		width = clamp((proposedWidth + proposedHeight * inverse) / (1 + inverse * inverse), minimum, maximum)
		height = width / ratio
	}
	return { x: corner.x < 0 ? anchorX - width : anchorX, y: corner.y < 0 ? anchorY - height : anchorY, width, height }
}

/** 拖动一条边时调整裁剪框：对边不动；自由格式下另一轴不动，锁定比例下另一轴随动并对齐拖动前的中心。 */
export function resizeEdge(frame: CropRect, area: CropRect, edge: Grip, delta: Point, ratio: number): CropRect {
	// 左右边沿 x 轴拖动，上下边沿 y 轴拖动；sign 指向框外。
	const horizontal = edge.x !== 0
	const sign = horizontal ? edge.x : edge.y
	const start = horizontal ? frame.x : frame.y
	const size = horizontal ? frame.width : frame.height
	const bound = horizontal ? area.x : area.y
	const boundSize = horizontal ? area.width : area.height
	const crossBound = horizontal ? area.y : area.x
	const crossSize = horizontal ? area.height : area.width
	// 锚点是对边，拖动轴上的尺寸最大只能长到舞台边界。
	const anchor = sign < 0 ? start + size : start
	let maximum = sign < 0 ? anchor - bound : bound + boundSize - anchor
	let minimum = MIN_FRAME_EDGE
	if (ratio > 0) {
		// 另一轴要放得下，且两轴都保住最小尺寸。
		maximum = Math.min(maximum, horizontal ? crossSize * ratio : crossSize / ratio)
		minimum *= Math.max(1, horizontal ? ratio : 1 / ratio)
	}
	const next = clamp(size + (horizontal ? delta.x : delta.y) * sign, Math.min(minimum, maximum), maximum)
	let cross = horizontal ? frame.height : frame.width
	let crossStart = horizontal ? frame.y : frame.x
	if (ratio > 0) {
		cross = horizontal ? next / ratio : next * ratio
		const center = midpoint(frame)
		crossStart = clamp((horizontal ? center.y : center.x) - cross / 2, crossBound, crossBound + crossSize - cross)
	}
	if (horizontal) return { x: sign < 0 ? anchor - next : anchor, y: crossStart, width: next, height: cross }
	return { x: crossStart, y: sign < 0 ? anchor - next : anchor, width: cross, height: next }
}

/** 比较编辑结果，忽略浮点运算造成的微小误差。 */
export function sameEdit(a: CropEdit, b: CropEdit): boolean {
	return a.ratio === b.ratio && a.turns === b.turns && a.flipped === b.flipped &&
		Math.abs(a.scale / b.scale - 1) < 0.0001 &&
		Math.abs(a.center.x - b.center.x) < 0.01 && Math.abs(a.center.y - b.center.y) < 0.01 &&
		Math.abs(a.frame.x - b.frame.x) < 0.01 && Math.abs(a.frame.y - b.frame.y) < 0.01 &&
		Math.abs(a.frame.width - b.frame.width) < 0.01 && Math.abs(a.frame.height - b.frame.height) < 0.01
}
