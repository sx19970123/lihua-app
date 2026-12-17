import { midpoint, type CropEdit, type Point, type Size } from './geometry'

export function still(edit: CropEdit) {
	return { ...edit, angle: edit.turns * 90, mirror: edit.flipped ? -1 : 1, opacity: 1 }
}

export type CropPreview = ReturnType<typeof still>
type Clip = Size & { center: Point }

/** 把本轮开始时的选区中心映射到目标构图，角度保留完整圈数。 */
export function cropPose(image: CropPreview, anchor: CropEdit | null, visible?: Clip | null) {
	const { frame, center, scale, angle, mirror, opacity } = image
	const pose = {
		...frame, centerX: center.x, centerY: center.y, scale, angle, mirror, opacity,
		selectionX: visible?.center.x ?? 0, selectionY: visible?.center.y ?? 0,
		clipWidth: visible?.width ?? 0, clipHeight: visible?.height ?? 0
	}
	// 复原途中重抓时沿用当帧选区。只为整次编辑的目标计算旋转后的边界。
	if (!anchor || visible) return pose
	const pivot = midpoint(anchor.frame)
	const factor = scale / anchor.scale
	const direction = anchor.flipped ? -1 : 1
	const turns = (direction * (image.turns - anchor.turns) + 4) % 4
	let dx = pivot.x - anchor.center.x, dy = pivot.y - anchor.center.y
	for (let turn = 0; turn < turns; turn++) [dx, dy] = [-dy, dx]
	pose.selectionX = center.x + dx * factor * mirror * direction
	pose.selectionY = center.y + dy * factor

	// 锁定比例或贴边修正可能露出原选区以外的照片，提前将裁切边界扩到能覆盖目标窗口。
	const target = midpoint(frame)
	const width = (frame.width + 2 * Math.abs(target.x - pose.selectionX)) / factor
	const height = (frame.height + 2 * Math.abs(target.y - pose.selectionY)) / factor
	pose.clipWidth = Math.max(anchor.frame.width, turns % 2 ? height : width)
	pose.clipHeight = Math.max(anchor.frame.height, turns % 2 ? width : height)
	return pose
}

export type CropPose = ReturnType<typeof cropPose>

/** 照片和选区共用缩放和角度。相对初始选区先旋转再水平镜像，镜像经过零点也能连续合成。 */
export function cropFrame(to: CropEdit, anchor: CropEdit | null, pose: CropPose) {
	const { x, y, width, height, centerX, centerY, scale, angle, mirror, opacity } = pose
	const image: CropPreview = {
		...to, frame: { x, y, width, height }, center: { x: centerX, y: centerY }, scale, angle, mirror, opacity
	}
	const direction = anchor?.flipped ? -1 : 1
	const factor = anchor ? scale / anchor.scale : 1
	const selection = anchor && {
		from: anchor,
		center: { x: pose.selectionX, y: pose.selectionY },
		width: pose.clipWidth, height: pose.clipHeight,
		scaleX: factor * mirror * direction, scaleY: factor,
		angle: (angle - anchor.turns * 90) * direction
	}
	return { to, image, selection }
}
