import type { Motion, MotionFrameRate, Playback } from '@/shared/mio/motion/index'

/** 外层只动画真实占位高度。收起完成前保持全文，避免下方内容提前跳动。 */
export function createExpandMotion(factory: () => Motion) {
	let fx: Motion | undefined
	let playback: Playback | undefined
	let host: UniElement | null = null
	let revision = 0

	/** 解除像素限制，交回自然排版。 */
	function reset() {
		revision++
		playback?.cancel()
		playback = undefined
		host?.style?.setProperty('height', '')
		host = null
	}

	/** 折返沿用 Motion 已写入的当前高度，首帧显式给出实际起点。 */
	function play(node: UniElement, start: number, end: number, done: () => void, frameRate?: MotionFrameRate) {
		const reversing = host === node && playback?.state === 'running'
		const request = ++revision
		playback?.cancel()
		host = node

		/** 同步完成、失败和正常结束共用同一个收尾入口。 */
		function settle() {
			if (request !== revision) return
			revision++
			playback = undefined
			done()
			node.style.setProperty('height', '')
			host = null
		}

		try {
			fx ??= factory()
			const duration = Math.round(Math.min(360, Math.max(140, 24 * Math.sqrt(Math.abs(end - start)))))
			const options = {
				height: end, duration, frameRate, ease: [1 / 3, 2 / 3, 2 / 3, 1] as const,
				onComplete: settle, onCancel: settle, onError: settle
			}
			const job = reversing ? fx.to(node, options) : fx.fromTo(node, { height: start }, options)
			if (request !== revision) return
			if (job.state === 'running') playback = job
			else settle()
		} catch {
			settle()
		}
	}

	/** 卸载后不再向宿主节点写入。 */
	function dispose() {
		revision++
		host = null
		playback = undefined
		fx?.dispose()
	}
	return { play, reset, dispose }
}
