import { computed, ref, watch, type InjectionKey, type Ref } from 'vue'
import { useRenderTick } from '@/utils/mio/components/render-tick'
import { followAxis, type AxisContact } from '@/shared/mio/motion/gesture/axis-follow'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import { createAxisInput } from '@/shared/mio/motion/gesture/axis-input'
// #ifdef APP
import { listenAxisTouches } from '@/shared/mio/motion/gesture/axis-input'
// #endif
import type { Motion, MotionFrameRate, MotionScene } from '@/shared/mio/motion/types'
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import type { IndicatorLayout } from './indicator-layout'
import type { PageRange } from './window'

type Read<T> = Readonly<Ref<T>>

interface ScrubTarget {
	fx: Motion
	range: Read<PageRange>
	selected: Read<number>
	enabled: Read<boolean>
	essential: Read<boolean>
	hidden: Read<boolean>
	frameRate: Read<MotionFrameRate | undefined>
	hold(cancel: () => void): boolean
	start(): number | null
	select(ordinal: number): void
	end(cancelled: boolean): void
}

export const SWIPER_SCRUB: InjectionKey<ScrubTarget> = Symbol('mio-swiper-scrub')

/** 独立触摸区只认指示器方向。相对按下点选页，手指不必精确命中每个小圆点。 */
export function useIndicatorInput(host: ScrubTarget, layout: Read<IndicatorLayout>, area: Read<UniElement | null>,
	chip: Read<UniElement | null>, guide: Read<UniElement | null>) {
	const nextTick = useRenderTick()
	const { fx } = host
	const dragging = ref(false)
	const instant = ref(false)
	const axis = computed(() => host.enabled.value ? layout.value.vertical ? 'y' : 'x' : '')
	const failed = ref(false)
	const revision = ref(0)
	let held = false
	let start = 0
	let scene: MotionScene | undefined
	let driver: ReturnType<typeof followAxis> = null
	const source = fx.value(0)
	const origin = fx.value(0)
	const press = fx.value(0)

	function enlarge(on: boolean) {
		if (!scene?.active || host.essential.value) return
		if (on) press.to(1, { duration: 110, ease: 'outCubic' })
		else press.spring(0, { duration: 240, stiffness: 550, damping: 37 })
	}

	function hold() {
		if (held || !host.enabled.value || !host.hold(cancel)) return false
		held = true
		batchValues(fx, () => {
			if (layout.value.windowed) origin.set(host.selected.value - host.range.value.min)
			enlarge(true)
		})
		return true
	}

	function begin() {
		if (!held || dragging.value) return
		const index = host.start()
		if (index == null) return
		start = index
		origin.set(index)
		dragging.value = true
		instant.value = true
		// 原生方向锁定会接管当前场景的时钟，续上尚未完成的按压反馈。
		if (driver && press.target != null) enlarge(true)
	}

	function preview(index: number) {
		if (dragging.value) host.select(index)
	}

	function finish(cancelled: boolean, delta: number, position?: number) {
		const { count, pitch, windowed } = layout.value
		const accept = held && dragging.value && !cancelled
		const target = Math.max(0, Math.min(count - 1, Math.round(start + delta / pitch)))
		if (accept) preview(target)
		dragging.value = false
		batchValues(fx, () => {
			if (accept && windowed) origin.set(target)
			if (driver && position != null) driver.commit(position, source, 0)
			else source.set(0)
			if (held) enlarge(false)
		})
		if (!held) return
		held = false
		host.end(cancelled)
		nextTick(() => { if (!dragging.value) instant.value = false })
	}

	/** 父级强制定位时，已被接管的手势不能在抬手时二次提交。 */
	function cancel() {
		held = false
		dragging.value = false
		input.reset()
		instant.value = false
		if (driver) revision.value++
		else {
			source.set(0)
			enlarge(false)
		}
	}

	function contact(event: AxisContact) {
		if (event.phase === 'unavailable') {
			failed.value = true
			return
		}
		if (event.phase === 'hold') hold()
		else if (event.phase === 'start') begin()
		else finish(event.phase !== 'release', event.delta, event.position)
	}

	const input = createAxisInput({
		vertical: () => layout.value.vertical,
		slop: DRAG_SLOP, windowMs: 90, start: hold,
		sample({ along, delta, released }) {
			if (along && held) {
				begin()
				if (dragging.value && !released) {
					source.set(delta / layout.value.pitch)
					if (!scene?.active) preview(Math.round(start + delta / layout.value.pitch))
				}
			}
			if (released) finish(false, delta)
			return along
		},
		cancel: () => finish(true, 0)
	})

	function connect(shell: UniElement, handle: UniElement | null, box: IndicatorLayout) {
		const { count, pitch, cells, step, vertical, windowed } = box
		const offset = driver ? driver.relative(source, 1 / pitch) : source
		const index = origin.add(offset).clamp(0, count - 1)
		return fx.scene(s => {
			s.bind(shell, { scale: host.essential.value ? 1 : press.mul(.07).add(1) })
			if (handle) {
				const half = Math.floor(cells / 2)
				// 静止时高亮随局部窗口移动。按住时映射到全程，松手沿按压曲线回到局部刻度。
				const mark = (value: typeof index) => windowed ? value.sub(value.sub(half).clamp(0, count - cells)) : value
				const local = mark(index)
				const pointer = windowed && !host.essential.value
					? index.mul((cells - 1) / (count - 1)).sub(local).mul(press).add(local) : local
				const shift = pointer.sub(mark(origin)).mul(step)
				s.bind(handle, { x: vertical ? 0 : shift, y: vertical ? shift : 0 })
			}
			// 连续位移在端上更新。只跨整数档时回传，快速划过多页也只预览最新一页。
			s.onStep(index, preview)
		}, { frameRate: host.frameRate.value, onError: () => { failed.value = true } })
	}

	watch([area, chip, guide, layout, host.enabled, host.frameRate, host.essential, failed, revision],
		([element, shell, handle, box, enabled, rate], _, cleanup) => {
			if (!enabled || !element || !shell || !box.visible || !!box.cells !== !!handle) return
			const close = () => {
				scene?.dispose()
				scene = undefined
				driver?.dispose()
				driver = null
			}
			if (!failed.value) {
				try {
					driver = followAxis(fx, element, box.vertical, DRAG_SLOP, rate, contact)
					scene = connect(shell, handle, box)
					if (driver && (!scene.active || driver.path !== scene.path)) close()
				} catch { close() }
			}
			if (!scene) {
				try { scene = connect(shell, handle, box) } catch { /* 仍可按页预览 */ }
			}
			let unlisten: (() => void) | undefined
			// #ifdef APP
			if (!driver) unlisten = listenAxisTouches(element, input)
			// #endif
			cleanup(() => {
				input.reset()
				unlisten?.()
				close()
				press.set(0)
				source.set(0)
				if (held) finish(true, 0)
				if (shell.isConnected !== false) fx.set(shell, { scale: 1 })
				if (handle && handle.isConnected !== false) fx.set(handle, { x: 0, y: 0 })
			})
		}, { flush: 'pre' })
	return { input, axis, instant }
}
