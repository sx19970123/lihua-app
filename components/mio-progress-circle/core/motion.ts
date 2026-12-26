import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import type { Motion, Playback } from '@/shared/mio/motion/types'
import type { ElementBox } from '@/utils/mio/components/measure'
// #ifdef APP
import { progressInWindow } from '@/shared/mio/progress/visibility'
// #endif
import type { MioProgressPhase } from '../types'

type Read<T> = Readonly<Ref<T>>

interface CircleMotion {
	phase: Read<MioProgressPhase>
	ring: Read<boolean>
	attached: Read<boolean>
	leaving: Ref<boolean>
	active: Read<boolean>
	full: Read<boolean>
	reduced: Read<boolean>
	expansion: Read<number>
	measure: () => Promise<ElementBox | null>
}

/** 按阶段接管节点。进度层独立追值，准备和收尾每次只保留一个循环。 */
export function useCircleMotion(input: CircleMotion, create: () => Motion) {
	const { phase, ring, attached, leaving, active, full, reduced, expansion } = input
	const layer = shallowRef<UniElement | null>(null)
	const face = shallowRef<UniElement | null>(null)
	const piece = shallowRef<UniElement | null>(null)
	const arc = shallowRef<UniElement | null>(null)
	const spinning = computed(() => phase.value === 'preparing' || (ring.value && phase.value === 'finishing' && !reduced.value))
	let engine: Motion | undefined
	// 静态展示不创建播放器。
	const motion = () => engine ??= create()

	let exitJob: Playback | undefined
	// 保留已经显示的上传层直到淡出。初始已完成、离屏完成和后台完成直接显示原图。
	watch([phase, active, attached, full, ring, expansion], ([state, enabled, wrapped], [previous, wasActive, wasWrapped]) => {
		// 重试必须先结束退场并归位，再启动新一轮入场，避免旧清理取消新动画。
		if (leaving.value) {
			leaving.value = false
			exitJob?.cancel()
			exitJob = undefined
			if (!wrapped || state !== 'completed') {
				if (layer.value) motion().set(layer.value, { opacity: 1 })
				if (face.value) motion().set(face.value, { scale: 1, opacity: 1 })
				if (piece.value) motion().set(piece.value, { scale: 1 })
			}
		}
		leaving.value = wrapped && wasWrapped && enabled && wasActive && state === 'completed' && previous !== state && !!layer.value
	})

	const loopTarget = computed(() => {
		if (reduced.value) return null
		if (spinning.value) return arc.value
		return full.value && phase.value === 'finishing' ? piece.value : null
	})
	let loop: Playback | undefined
	watch([loopTarget, active], ([node, enabled], [previous]) => {
		if (previous !== node) {
			loop?.cancel()
			// 退场接着当前呼吸比例向内收缩。回到上传则恢复原尺寸。
			if (loop && previous && previous === piece.value && !leaving.value) motion().set(previous, { scale: 1 })
			if (loop && previous && previous === arc.value) motion().set(previous, { rotate: 0 })
			loop = undefined
		}
		if (!enabled) {
			loop?.pause()
			return
		}
		if (!node?.style?.setProperty) return
		if (loop?.state === 'paused') loop.resume()
		else if (loop?.state !== 'running') {
			loop = spinning.value
				? motion().fromTo(node, { rotate: 0 }, { rotate: 360, duration: 800, ease: 'linear', repeat: -1 })
				: motion().fromTo(node, { scale: 1 }, { scale: .915, duration: 530, ease: 'ease-in-out', yoyo: true, repeat: -1 })
		}
	}, { flush: 'post' })

	// 节点第一次就绪或重试才从点展开，页面恢复不重播。
	watch([face, phase, active, full], ([node, state, enabled, expand], [last, previous], cleanup) => {
		if (!node?.style?.setProperty || !enabled || !expand) return
		const preparing = state === 'preparing' && (last !== node || previous !== state)
		const retry = previous === 'completed' && state === 'running'
		if (!preparing && !retry) return
		const enter = motion().fromTo(node, { scale: .07, opacity: 0 }, {
			scale: 1, opacity: 1, duration: 300, ease: 'outCubic'
		})
		cleanup(() => {
			if (enter.state === 'running') enter.finish()
		})
	}, { flush: 'post' })

	watch(leaving, async (exit, _, cleanup) => {
		if (!exit) return
		const root = layer.value, outer = face.value, disk = ring.value ? null : piece.value
		if (!root?.style?.setProperty || !outer?.style?.setProperty) {
			leaving.value = false
			return
		}
		// #ifdef APP
		// 停报后视口轮询已经释放。单次复测超时则直接显示原图，晚到结果不能干扰重试。
		let stale = false
		const timeout = setTimeout(() => { leaving.value = false }, 100)
		cleanup(() => {
			stale = true
			clearTimeout(timeout)
		})
		const box = await input.measure()
		clearTimeout(timeout)
		if (stale || !leaving.value) return
		if (!progressInWindow(box)) {
			leaving.value = false
			return
		}
		// #endif
		const fx = motion()
		// 退场结束或被取消后立即释放覆盖层。
		const done = () => {
			leaving.value = false
			exitJob = undefined
		}
		const line = fx.timeline({ onComplete: done, onError: done, onCancel: done })
		line.fromTo(root, { opacity: 1 }, { opacity: 0, duration: full.value ? 380 : 160, ease: 'ease-in-out' }, 0)
		if (full.value) {
			line.fromTo(outer, { scale: 1 }, { scale: expansion.value, duration: 320, ease: 'outCubic' }, 60)
			if (disk?.style?.setProperty) line.to(disk, { scale: 0, duration: 140, ease: 'outCubic' }, 0)
		}
		exitJob = line.play()
	}, { flush: 'post' })

	onBeforeUnmount(() => engine?.dispose())
	return { layer, face, piece, arc, spinning }
}
