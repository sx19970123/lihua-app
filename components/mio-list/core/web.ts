/** Web 的屏外列表项没有 DOM，先按总高度接近目标，再用当前已渲染的行修正。 */
export function createWebJump() {
	let frame: number | null = null

	/** 用户接管滚动、换源和离页时停止修正。 */
	function cancel() {
		if (frame != null) cancelAnimationFrame(frame)
		frame = null
	}

	/** 仅在主动定位时读布局。最多修正八帧，接近末尾时依靠容器自身的滚动上限。 */
	function jump(root: HTMLElement, prefix: string, index: number, count: number) {
		cancel()
		const selector = '#' + prefix + index
		let remaining = 8
		let settled = true
		/** 把当前行的上下边界换算到滚动内容坐标。 */
		function offsetOf(element: Element, scroll: number, edge: 'top' | 'bottom' = 'top') {
			return scroll + element.getBoundingClientRect()[edge] - root.getBoundingClientRect().top
		}

		/** 重新读取占位高度。框架用首批实测行更新估值后，原来的总高不能再作上限。 */
		function align() {
			frame = null
			if (!root.isConnected) return
			const height = root.clientHeight
			if (!height) return
			const target = root.querySelector(selector)
			if (target) {
				const scroll = root.scrollTop
				const top = offsetOf(target, scroll)
				const clamped = Math.max(0, Math.min(top, root.scrollHeight - height))
				if (Math.abs(clamped - scroll) < 1) {
					// 跨窗口定位后，首批实测高度还可能再替换一次占位。
					if (settled) return
					settled = true
				} else {
					root.scrollTop = clamped
					settled = false
				}
			} else if (index === count - 1) {
				root.scrollTop = root.scrollHeight
			} else {
				settled = false
				const cells = root.querySelectorAll('.mio-list-cell')
				const first = cells[0]
				const start = first ? Number(first.id.slice(prefix.length)) : 0
				if (index < start) {
					const before = offsetOf(first, root.scrollTop)
					root.scrollTop = before * index / start
				} else {
					const last = cells[cells.length - 1]
					const end = last ? Number(last.id.slice(prefix.length)) + 1 : 0
					if (end < count) {
						const offset = last ? offsetOf(last, root.scrollTop, 'bottom') : 0
						root.scrollTop = offset + (root.scrollHeight - offset) * (index - end) / (count - end)
					}
				}
			}
			if (--remaining > 0) frame = requestAnimationFrame(align)
		}
		align()
	}
	return { jump, cancel }
}
