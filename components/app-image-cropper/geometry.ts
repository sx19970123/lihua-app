export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type CropRect = Point & Size
export type CropEdit = { frame: CropRect; center: Point; scale: number; turns: number; flipped: boolean; ratio: string }
export type Corner = { x: number; y: number }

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

/** 保证照片覆盖整个裁剪框，同时限制放大倍数。 */
export function cover(edit: CropEdit, image: Size): CropEdit {
	const size = orientedSize(image, edit.turns)
	const frame = edit.frame
	const minimum = Math.max(frame.width / size.width, frame.height / size.height)
	const scale = clamp(edit.scale, minimum, minimum * 12)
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

/** 拖动一个角时，以对角为锚点，同时约束最小尺寸和舞台边界。 */
export function resizeFrame(frame: CropRect, area: CropRect, corner: Corner, delta: Point, ratio: number): CropRect {
	const anchorX = corner.x < 0 ? frame.x + frame.width : frame.x
	const anchorY = corner.y < 0 ? frame.y + frame.height : frame.y
	const maxWidth = corner.x < 0 ? anchorX - area.x : area.x + area.width - anchorX
	const maxHeight = corner.y < 0 ? anchorY - area.y : area.y + area.height - anchorY
	const proposedWidth = frame.width + delta.x * corner.x
	const proposedHeight = frame.height + delta.y * corner.y
	let width = clamp(proposedWidth, Math.min(44, maxWidth), maxWidth)
	let height = clamp(proposedHeight, Math.min(44, maxHeight), maxHeight)
	if (ratio > 0) {
		// 将拖动位移投影到锁定比例的对角线上。
		const maximum = Math.min(maxWidth, maxHeight * ratio)
		const minimum = Math.min(maximum, 44 * Math.max(1, ratio))
		const inverse = 1 / ratio
		width = clamp((proposedWidth + proposedHeight * inverse) / (1 + inverse * inverse), minimum, maximum)
		height = width / ratio
	}
	return { x: corner.x < 0 ? anchorX - width : anchorX, y: corner.y < 0 ? anchorY - height : anchorY, width, height }
}

/** 比较编辑结果，忽略浮点运算造成的微小误差。 */
export function sameEdit(a: CropEdit, b: CropEdit): boolean {
	return a.ratio === b.ratio && a.turns === b.turns && a.flipped === b.flipped &&
		Math.abs(a.scale / b.scale - 1) < 0.0001 &&
		Math.abs(a.center.x - b.center.x) < 0.01 && Math.abs(a.center.y - b.center.y) < 0.01 &&
		Math.abs(a.frame.x - b.frame.x) < 0.01 && Math.abs(a.frame.y - b.frame.y) < 0.01 &&
		Math.abs(a.frame.width - b.frame.width) < 0.01 && Math.abs(a.frame.height - b.frame.height) < 0.01
}
