export interface TouchInput {
	down(id: number, x: number, y: number): void
	move(x: number, y: number): boolean
	up(x?: number, y?: number): void
	cancel(): void
}

/** 只追踪首个触点。外部接管后立即释放，旧的抬手不能结束下一轮拖动。 */
export function listenTouches(area: UniElement, input: TouchInput, space: 'client' | 'screen' = 'client') {
	const screen = space === 'screen'
	const remove: (() => void)[] = []
	let finger: number | null = null
	function find(list: UniTouchEvent['touches']) {
		for (let i = 0; i < list.length; i++) if (list[i].identifier === finger) return list[i]
	}
	function listen(name: string, callback: (event: UniTouchEvent) => void) {
		const listener = area.addEventListener(name, callback)
		remove.push(() => area.removeEventListener(name, listener ?? callback))
	}
	function reset() { finger = null }
	function dispose() { reset(); remove.splice(0).forEach(off => off()) }
	try {
		listen('touchstart', e => {
			if (finger !== null || e.touches.length !== 1) return
			const p = e.touches[0]
			finger = p.identifier
			input.down(finger, screen ? p.screenX : p.clientX, screen ? p.screenY : p.clientY)
		})
		listen('touchmove', e => {
			const p = find(e.touches)
			// Vapor 的原生方法不能使用可选调用。
			if (p && input.move(screen ? p.screenX : p.clientX, screen ? p.screenY : p.clientY)) e.preventDefault()
		})
		listen('touchend', e => {
			if (finger === null) return
			const p = find(e.changedTouches)
			if (!p && (e.changedTouches.length || e.touches?.length)) return
			finger = null
			input.up(screen ? p?.screenX : p?.clientX, screen ? p?.screenY : p?.clientY)
		})
		listen('touchcancel', e => {
			if (finger !== null && (e?.changedTouches?.length ? find(e.changedTouches) : !e?.touches?.length || !find(e.touches))) {
				finger = null
				input.cancel()
			}
		})
	} catch (error) { dispose(); throw error }
	return { reset, dispose }
}
