import { onBeforeUnmount, ref, shallowRef } from 'vue'
import type { Motion, Playback, Timeline } from '@/shared/mio/motion/index'
import { currentValues } from '@/shared/mio/motion/core/properties'
import type { TooltipProps } from '../types'
import type { TooltipLayout } from './layout'

const ENTER_MS = 240
const PEAK_MS = ENTER_MS * .68
const LEAVE_MS = 120
const SHOWN = { x: 0, y: 0, scale: 1, opacity: 1 }
const STATIC_STYLE = 'opacity:1;transform:scale(1)'
type Phase = 'enter' | 'resume' | 'leave'

/** 缩放和位移共用一条曲线，抵消缩放时尖端相对中心的移动。 */
function pose(layout: TooltipLayout, scale: number, opacity: number) {
	return { x: layout.pivotX * (1 - scale), y: layout.pivotY * (1 - scale), scale, opacity }
}

/** 全新气泡从尖端展开，打断时从当前画面接续，提前关闭不再放大。 */
function append(line: Timeline, node: UniElement, layout: TooltipLayout, phase: Phase) {
	if (phase === 'enter') {
		line.set(node, pose(layout, .25, 0))
	} else {
		const scale = currentValues(node).scaleX ?? 1
		if (phase === 'leave') {
			const end = pose(layout, Math.min(1, scale) * .72, 0)
			return line.to(node, { ...end, duration: LEAVE_MS, ease: [.4, 0, .85, .55] })
		}
		if (scale >= .96) return line.to(node, { ...SHOWN, duration: 100, ease: 'ease-out' })
	}
	return line.to(node, { ...pose(layout, 1.03, 1), duration: PEAK_MS, ease: [.18, .76, .32, 1] })
		.to(node, { ...SHOWN, duration: ENTER_MS - PEAK_MS, ease: 'ease-in-out' })
}

/** 外层只量测和定位，内层将文字、表面和箭头一次提交给 Motion。 */
export function useTooltipMotion(create: () => Motion, frameRate: () => TooltipProps['frameRate']) {
	const bubble = shallowRef<UniElement | null>(null)
	const fallbackStyle = ref('')
	let engine: Motion | undefined
	let playing: Playback | null = null
	let revision = 0
	let pivotX = 0, pivotY = 0

	/** 气泡整体平移时忽略小数像素相减产生的浮点尾差。 */
	function pivotChanged(layout: TooltipLayout) {
		return Math.abs(layout.pivotX - pivotX) > .001 || Math.abs(layout.pivotY - pivotY) > .001
	}

	/** 先作废本轮通知，反向时旧退场不能卸载刚打开的气泡。 */
	function stop() {
		revision++
		playing?.cancel()
		playing = null
	}

	/** 复用离屏或退场中的节点时清除旧变换，首次静态展示无需创建播放器。 */
	function showImmediately() {
		stop()
		const node = bubble.value
		if (!engine || !node || fallbackStyle.value) return
		if (!node.style?.setProperty || engine.set(node, SHOWN).state !== 'finished') {
			fallbackStyle.value = STATIC_STYLE
		}
	}

	/** 只在定位完成后调用。退场以播放器完成通知为准。 */
	function play(layout: TooltipLayout, phase: Phase, onLeave?: () => void) {
		stop()
		const id = revision
		const node = bubble.value
		if (phase === 'enter') fallbackStyle.value = ''

		/** 不可写节点直接落位，失效回调不再影响新一轮。 */
		function complete(failed = false) {
			if (id !== revision) return
			playing = null
			if (failed && !onLeave) fallbackStyle.value = STATIC_STYLE
			onLeave?.()
		}

		if (!node?.style?.setProperty || node.isConnected === false || fallbackStyle.value) return complete(true)
		try {
			const line = (engine ??= create()).timeline({
				frameRate: frameRate(),
				onComplete: () => complete(),
				onError: () => complete(true),
				onCancel: () => complete(true)
			})
			// 重开时可能已经换边，沿用当前大小和透明度，按新尖端重算位移。
			if (phase === 'resume' && pivotChanged(layout)) {
				const current = currentValues(node)
				line.set(node, pose(layout, current.scaleX ?? 1, current.opacity ?? 1))
			}
			pivotX = layout.pivotX
			pivotY = layout.pivotY
			const job = append(line, node, layout, phase).play()
			if (id === revision && job.state === 'running') playing = job
		} catch {
			complete(true)
		}
	}

	/** 锚点平移保留动画，换边或原点变化时按新布局直接落位。 */
	function align(layout: TooltipLayout) {
		if (playing && pivotChanged(layout)) playing.finish()
	}

	onBeforeUnmount(() => {
		stop()
		engine?.dispose()
	})
	return { bubble, fallbackStyle, play, stop, align, showImmediately, finish: () => playing?.finish() }
}
