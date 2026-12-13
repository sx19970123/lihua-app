// 沿任一方向移动超过此距离后，侧滑和分段器才确定手势方向（px）。
export const DRAG_SLOP = 5

export function findTouch(touches : UniTouch[], id : number) : UniTouch | null {
	for (let i = 0; i < touches.length; i++) {
		if (touches[i].identifier === id) return touches[i]
	}
	return null
}

export function touchHasEnded(event : UniTouchEvent, id : number) : boolean {
	if (event.changedTouches.length > 0) return findTouch(event.changedTouches, id) != null
	return findTouch(event.touches, id) == null
}

/** 平滑手指沿滑道的速度（px/ms），时间窗不随触摸事件频率变化。 */
export function smoothDragVelocity(previous: number, current: number, elapsedMs: number): number {
	const keep = Math.pow(0.7, elapsedMs / 16)
	return previous * keep + current * (1 - keep)
}
