import { computed, ref, watch, type InjectionKey, type Ref } from 'vue'
import { useRenderTick } from '@/utils/mio/components/render-tick'
import { followAxis, type AxisContact } from '@/shared/mio/motion/gesture/axis-follow'
import { EDGE_RELEASE_SPRING } from '@/shared/mio/motion/gesture/elastic'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import { createAxisInput } from '@/shared/mio/motion/gesture/axis-input'
// #ifdef APP
import { listenAxisTouches } from '@/shared/mio/motion/gesture/axis-input'
// #endif
import type { Motion, MotionFrameRate, MotionScene } from '@/shared/mio/motion/types'
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import { damp } from '@/utils/mio/damping'
import { EDGE_RESISTANCE, edgePull } from './effects'
import type { IndicatorLayout } from './indicator-layout'
import { bindIndicatorPull } from './indicator-motion'
import type { PageRange } from './window'

type Read<T> = Readonly<Ref<T>>

interface ScrubTarget {
	fx: Motion
	range: Read<PageRange>
	selected: Read<number>
	enabled: Read<boolean>
	essential: Read<boolean>
	bounce: Read<boolean>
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
	chip: Read<UniElement | null>, content: Read<UniElement | null>, guide: Read<UniElement | null>, ticks: Read<UniElement[]>) {
	const nextTick = useRenderTick()
	const { fx } = host
	const instant = ref(false)
	const axis = computed(() => host.enabled.value ? layout.value.vertical ? 'y' : 'x' : '')
	const failed = ref(false)
	const revision = ref(0)
	// 按住后等待方向锁定，进入拖动才有从零开始的起始页序。
	let start: 'held' | number | null = null
	let scene: MotionScene | undefined
	let driver: ReturnType<typeof followAxis> = null
	const source = fx.value(0)
	const origin = fx.value(0)
	const press = fx.value(0)
	const recoil = fx.value(0)

	/** 按压反馈只作用于指示器外壳。 */
	function enlarge(on: boolean) {
		if (!scene?.active || host.essential.value) return
		if (on) press.to(1, { duration: 110, ease: 'outCubic' })
		else press.spring(0, { duration: 240, stiffness: 550, damping: 37 })
	}

	/** 短按只暂停播放并放大刻度。 */
	function hold() {
		if (!host.enabled.value || !host.hold(cancel)) return false
		start = 'held'
		batchValues(fx, () => {
			if (layout.value.windowed) origin.set(host.selected.value - host.range.value.min)
			enlarge(true)
		})
		return true
	}

	/** 跨过起拖距离后才让轮播交出当前页。 */
	function begin() {
		if (start !== 'held') return
		const index = host.start()
		if (index == null) return
		origin.set(index)
		start = index
		instant.value = true
		// 原生方向锁定会接管当前场景的时钟，续上尚未完成的按压反馈。
		if (driver && press.target != null) enlarge(true)
	}

	/** 只补采真正拖动的末点。先退出拖动，再复位轨道，避免回传起始页。 */
	function finish(cancelled: boolean, delta: number, position?: number) {
		const { count, pitch, windowed, pullLimit } = layout.value
		const raw = typeof start === 'number' ? start + delta / pitch : 0
		const index = Math.max(0, Math.min(count - 1, raw))
		const target = typeof start === 'number' && !cancelled ? Math.round(index) : null
		if (target != null) host.select(target)
		const held = start != null
		start = null
		batchValues(fx, () => {
			if (target != null && windowed) origin.set(target)
			if (driver && position != null) driver.commit(position, source, 0)
			else source.set(0)
			// 重抓后从两次拉伸合成的实际位移回弹，余量不参与页码取整。
			if (raw !== index && host.bounce.value && scene?.active) {
				const pull = recoil.value + damp((raw - index) * pitch, EDGE_RESISTANCE, pullLimit)
				recoil.set(Math.max(-pullLimit, Math.min(pullLimit, pull)))
				recoil.spring(0, EDGE_RELEASE_SPRING)
			}
			if (held) enlarge(false)
		})
		if (!held) return
		host.end(cancelled)
		nextTick(() => { if (typeof start !== 'number') instant.value = false })
	}

	/** 取消触点接管，避免后续原生位移或松手继续改写指示器。 */
	function cancel() {
		start = null
		input.reset()
		instant.value = false
		if (driver) revision.value++
		else {
			source.set(0)
			enlarge(false)
		}
	}

	/** 原生跟手失效后由脚本继续处理后续输入。 */
	function contact(event: AxisContact) {
		if (event.phase === 'unavailable') {
			failed.value = true
			return
		}
		if (event.phase === 'hold') {
			// 画面已持有首指时，副指的原生跟手也要撤销。
			if (!hold()) cancel()
		} else if (event.phase === 'start') begin()
		else finish(event.phase !== 'release', event.delta, event.position)
	}

	const input = createAxisInput({
		vertical: () => layout.value.vertical,
		slop: DRAG_SLOP, windowMs: 90, start: hold,
		sample({ along, delta, released }) {
			if (along) begin()
			if (along && typeof start === 'number' && !released) {
				const offset = delta / layout.value.pitch
				source.set(offset)
				if (!scene?.active) host.select(Math.round(start + offset))
			}
			if (released) finish(false, delta)
			return along
		},
		cancel: () => finish(true, source.value * layout.value.pitch)
	})

	/** 高亮跟随触点，只把跨档后的页序交给轮播。 */
	function connect(shell: UniElement, inner: UniElement, handle: UniElement | null, box: IndicatorLayout, items: UniElement[]) {
		const { count, pitch, cells, step, vertical, windowed, pullLimit } = box
		const offset = driver ? driver.relative(source, 1 / pitch) : source
		const raw = origin.add(offset)
		const index = raw.clamp(0, count - 1)
		return fx.scene(s => {
			const scale = press.mul(box.pressGrowth).add(1)
			if (host.bounce.value) {
				const pull = edgePull(raw.sub(index), pitch, pullLimit).add(recoil).clamp(-pullLimit, pullLimit)
				bindIndicatorPull(s, box, scale, pull, shell, inner, items, handle)
			} else s.bind(shell, { scale })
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
			s.onStep(index, page => { if (typeof start === 'number') host.select(page) })
		}, { frameRate: host.frameRate.value, onError: () => { failed.value = true } })
	}

	watch([area, chip, content, guide, layout, host.enabled, host.frameRate, () => ticks.value.slice(),
		host.essential, host.bounce, failed, revision],
		([element, shell, inner, handle, box, enabled, rate, items], _, cleanup) => {
			if (!enabled || !element || !shell || !inner || !box.visible || !!box.cells !== !!handle) return
			// 在视图换型前先释放场景对原生节点的引用。
			const close = () => {
				scene?.dispose()
				scene = undefined
				driver?.dispose()
				driver = null
			}
			if (!failed.value) {
				try {
					driver = followAxis(fx, element, box.vertical, DRAG_SLOP, rate, contact)
					scene = connect(shell, inner, handle, box, items)
					if (driver && (!scene.active || driver.path !== scene.path)) close()
				} catch { close() }
			}
			if (!scene) {
				try { scene = connect(shell, inner, handle, box, items) } catch { /* 仍可按页预览 */ }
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
				origin.set(0)
				recoil.set(0)
				if (start != null) finish(true, 0)
				if (shell.isConnected !== false) fx.set(shell, { x: 0, y: 0, scale: 1 })
				if (inner.isConnected !== false) fx.set(inner, { scale: 1 })
				if (handle && handle.isConnected !== false) fx.set(handle, { x: 0, y: 0, scale: 1 })
				for (const item of items) if (item.isConnected !== false) fx.set(item, { scale: 1 })
			})
		}, { flush: 'pre' })
	return { input, axis, instant }
}
