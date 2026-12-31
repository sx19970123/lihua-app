/** 触发器、预览和菜单各自过滤触摸后的合成鼠标事件，只在左键按住期间监听窗口。 */
export function createPopoverMouse() {
	let lastTouch = -Infinity
	let detach: (() => void) | undefined

	/** 移出原节点后仍跟踪末点。先解绑，再让回调提交选择或结束手势。 */
	function track(move: (event: MouseEvent) => void, finish: (event: MouseEvent) => void, cancel: () => void) {
		detach?.()
		const view = window
		function up(event: MouseEvent) {
			if (event.button !== 0) return
			stop()
			finish(event)
		}
		function blur() {
			stop()
			cancel()
		}
		function stop() {
			view.removeEventListener('mousemove', move)
			view.removeEventListener('mouseup', up)
			view.removeEventListener('blur', blur)
			detach = undefined
		}
		detach = stop
		view.addEventListener('mousemove', move)
		view.addEventListener('mouseup', up)
		view.addEventListener('blur', blur)
	}

	return {
		touchEnd: () => { lastTouch = Date.now() },
		accepts: (event: MouseEvent) => event.button === 0 && Date.now() - lastTouch >= 700,
		track, stop: () => detach?.()
	}
}
