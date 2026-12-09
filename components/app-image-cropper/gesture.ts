import { clamp, cover, isEdge, orientedSize, resizeEdge, resizeFrame } from './geometry'
import type { CropEdit, CropRect, Grip, Point, Size } from './geometry'

type Contact = Point & { id: number }
export type CropGesture = { first: Contact; second: Contact | null; edit: CropEdit; grip: Grip | null }

/** 提取相对裁剪区域左上角的触点坐标。 */
function contact(touch: UniTouch, origin: Point): Contact {
	return { id: touch.identifier, x: touch.clientX - origin.x, y: touch.clientY - origin.y }
}

/** 以当前画面为基准重新开始拖动、捏合或拖动裁剪框。 */
export function startGesture(touches: UniTouch[], origin: Point, edit: CropEdit, grip: Grip | null): CropGesture | null {
	if (touches.length === 0) return null
	return { first: contact(touches[0], origin), second: touches.length > 1 ? contact(touches[1], origin) : null, edit, grip: touches.length === 1 ? grip : null }
}

/** 判断当前手势的触点组合是否仍有效。 */
export function matchesGesture(gesture: CropGesture, touches: UniTouch[]): boolean {
	return touches.length >= (gesture.second == null ? 1 : 2) &&
		(gesture.second != null || touches.length === 1) &&
		touches.some(touch => touch.identifier === gesture.first.id) &&
		(gesture.second == null || touches.some(touch => touch.identifier === gesture.second?.id))
}

/** 根据拖动、捏合、拖角或拖边更新裁剪状态。 */
export function moveGesture(gesture: CropGesture, touches: UniTouch[], origin: Point, area: CropRect, image: Size, ratio: number): CropEdit {
	const first = touches.find(touch => touch.identifier === gesture.first.id)
	const second = touches.find(touch => touch.identifier === gesture.second?.id)
	const edit = gesture.edit
	if (first == null) return edit
	const a = contact(first, origin)
	if (gesture.second == null || second == null) {
		const delta = { x: a.x - gesture.first.x, y: a.y - gesture.first.y }
		const grip = gesture.grip
		if (grip != null) {
			// 拖角两轴一起动，拖边只动一条轴。
			const frame = isEdge(grip) ? resizeEdge(edit.frame, area, grip, delta, ratio) : resizeFrame(edit.frame, area, grip, delta, ratio)
			return cover({ ...edit, frame }, image)
		}
		return cover({ ...edit, center: { x: edit.center.x + delta.x, y: edit.center.y + delta.y } }, image)
	}

	// 两指中点下面的照片位置随手势平移和缩放。
	const b = contact(second, origin)
	const start = gesture.second
	const currentDistance = Math.hypot(a.x - b.x, a.y - b.y)
	const startDistance = Math.max(1, Math.hypot(gesture.first.x - start.x, gesture.first.y - start.y))
	const size = orientedSize(image, edit.turns)
	const minScale = Math.max(edit.frame.width / size.width, edit.frame.height / size.height)
	const scale = clamp(edit.scale * currentDistance / startDistance, minScale, minScale * 12)
	const factor = scale / edit.scale
	return cover({
		...edit, scale,
		center: {
			x: (a.x + b.x) / 2 + (edit.center.x - (gesture.first.x + start.x) / 2) * factor,
			y: (a.y + b.y) / 2 + (edit.center.y - (gesture.first.y + start.y) / 2) * factor
		}
	}, image)
}
