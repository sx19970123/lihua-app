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
