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
		let remaining = 8
		/** 重新读取占位高度。框架用首批实测行更新估值后，原来的总高不能再作上限。 */
		function align() {
			frame = null
			if (!root.isConnected || !root.clientHeight || !remaining--) return
			const y = root.getBoundingClientRect().top
			const target = root.querySelector('#' + prefix + index)
			if (target) {
				const top = root.scrollTop + target.getBoundingClientRect().top - y
				const clamped = Math.max(0, Math.min(top, root.scrollHeight - root.clientHeight))
				if (Math.abs(clamped - root.scrollTop) < 1) return
				root.scrollTop = clamped
			} else if (index === count - 1) {
				root.scrollTop = root.scrollHeight
			} else {
				const cells = root.querySelectorAll('.mio-list-cell')
				const first = cells[0]
				const start = first ? Number(first.id.slice(prefix.length)) : 0
				if (index < start) {
					const before = root.scrollTop + first.getBoundingClientRect().top - y
					root.scrollTop = before * index / start
				} else {
					const last = cells[cells.length - 1]
					const end = last ? Number(last.id.slice(prefix.length)) + 1 : 0
					const offset = last ? root.scrollTop + last.getBoundingClientRect().bottom - y : 0
					if (end < count) root.scrollTop = offset + (root.scrollHeight - offset) * (index - end) / (count - end)
				}
			}
			frame = requestAnimationFrame(align)
		}
		align()
	}
	return { jump, cancel }
}
