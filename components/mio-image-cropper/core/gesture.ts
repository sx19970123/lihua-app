import { findTouch } from '@/utils/mio/components/touch'
import { limitScale, cover, isEdge, orientedSize, resizeEdge, resizeFrame } from './geometry'
import type { CropEdit, CropRect, Grip, Point, Size } from './geometry'

type Contact = Point & { id: number }
export type CropGesture = { first: Contact; second: Contact | null; origin: Point; edit: CropEdit; grip: Grip | null }

/** 提取相对裁剪区域左上角的触点坐标。 */
function contact(touch: UniTouch, origin: Point): Contact {
	return { id: touch.identifier, x: touch.clientX - origin.x, y: touch.clientY - origin.y }
}

/** 以当前画面为基准重新开始拖动、捏合或拖动裁剪框。 */
export function startGesture(touches: UniTouch[], origin: Point, edit: CropEdit, grip: Grip | null): CropGesture | null {
	if (touches.length === 0) return null
	// 滑入结束会重新量测舞台，按下和移动必须使用同一坐标原点。
	return {
		first: contact(touches[0], origin), second: touches.length > 1 ? contact(touches[1], origin) : null,
		origin, edit, grip: touches.length === 1 ? grip : null
	}
}

/** Web 的 TouchList 只保证按下标取点，按编号匹配以允许两指换序。 */
export function matchesGesture(gesture: CropGesture, touches: UniTouch[]): boolean {
	if (gesture.second == null) return touches.length === 1 && touches[0].identifier === gesture.first.id
	return touches.length >= 2 && findTouch(touches, gesture.first.id) != null && findTouch(touches, gesture.second.id) != null
}

/** 根据拖动、捏合、拖角或拖边更新裁剪状态。 */
export function moveGesture(gesture: CropGesture, touches: UniTouch[], area: CropRect, image: Size, ratio: number): CropEdit {
	const first = findTouch(touches, gesture.first.id)
	const second = gesture.second == null ? null : findTouch(touches, gesture.second.id)
	const { edit, origin } = gesture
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
	const scale = limitScale(edit.scale * currentDistance / startDistance, edit.frame, size)
	const factor = scale / edit.scale
	return cover({
		...edit, scale,
		center: {
			x: (a.x + b.x) / 2 + (edit.center.x - (gesture.first.x + start.x) / 2) * factor,
			y: (a.y + b.y) / 2 + (edit.center.y - (gesture.first.y + start.y) / 2) * factor
		}
	}, image)
}
