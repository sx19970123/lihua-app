import { onBeforeUnmount, ref, watch, type InjectionKey, type Ref } from 'vue'
import type { Motion, MotionScene, MotionFrameRate } from '@/shared/mio/motion/types'
import { batchValues } from '@/shared/mio/motion/scene/value-batch'
import type { IndicatorBinding } from './indicator-motion'
import { followAxis, type AxisContact } from '@/shared/mio/motion/gesture/axis-follow'
import { DRAG_SLOP } from '@/utils/mio/components/touch'
import type { SwiperLayer } from '@/shared/mio/swiper'
import { bindLayer, bindPage, edgePull, movesIndependently, type Geometry, type PageNodes } from './effects'
import { pageProgress, type PageWindow } from './window'
import { useSwiperPager, type PagerOptions } from './pager'

interface StageRegistry {
	indicator(binding: IndicatorBinding): () => void
	page(position: number, nodes: PageNodes): () => void
	layer(position: number, layer: SwiperLayer): () => void
}

export const SWIPER_STAGE: InjectionKey<StageRegistry> = Symbol('mio-swiper-stage')

interface StageOptions extends PagerOptions {
	track: Readonly<Ref<UniElement | null>>
	enabled: Readonly<Ref<boolean>>
	pressed: Readonly<Ref<boolean>>
	contact(frame: AxisContact): void
	frame: Readonly<Ref<PageWindow>>
	box: Readonly<Ref<Geometry>>
	twoWay: Readonly<Ref<boolean>>
	frameRate: Readonly<Ref<MotionFrameRate | undefined>>
	listening: Readonly<Ref<boolean>>
	report(offset: number): void
}

/** 所有页和图层只持有一条轨道。只在节点、布局或策略变化时编译，不用 Vue 逐帧分发位移。 */
export function useStage(fx: Motion, options: StageOptions) {
	const pages = new Map<number, PageNodes>()
	const layers = new Map<SwiperLayer, number>()
	const animated = new WeakSet<UniElement>()
	const value = fx.value(0)
	const slots = [fx.value(0), fx.value(0), fx.value(0)]
	const edge = fx.value(0)
	let marks: IndicatorBinding | undefined
	let heldMarks: PageWindow | null = null
	let installed = 0
	let shifting = false
	const ready = ref(false)
	const native = ref(false)
	const revision = ref(0)
	let scene: MotionScene | undefined
	let axis: ReturnType<typeof followAxis> = null
	let token = 0
	// 旧基座可能支持单独翻页，但不支持联动中的滚动或颜色。按失败的能力记忆探测结果。
	const declined = new WeakMap<UniElement, 'axis' | 'pager'>()
	let disposed = false

	/** 先释放场景，再读取触点末次位移或移除节点。 */
	function releaseScene() {
		scene?.dispose()
		scene = undefined
	}

	/** 节点被替换后等下一轮布局再编译。 */
	function disconnect() {
		releaseScene()
		revision.value++
	}

	const pager = useSwiperPager(fx, options, ready, disconnect, () => {
		// 先释放旧场景，触点和吸附轨道都已校准到最近的呈现帧。
		const delta = axis ? axis.displacement() / options.box.value.stride : 0
		return pageProgress(options.frame.value, options.range.value, value.value - delta)
	})

	const registry: StageRegistry = {
		indicator(binding) {
			marks = binding
			revision.value++
			return () => {
				if (marks !== binding) return
				marks = undefined
				disconnect()
			}
		},
		page(position, nodes) {
			pages.set(position, nodes)
			revision.value++
			return () => {
				if (pages.get(position) === nodes) {
					pages.delete(position)
					disconnect()
				}
			}
		},
		layer(position, layer) {
			layers.set(layer, position)
			revision.value++
			return () => { if (layers.delete(layer)) disconnect() }
		}
	}

	/** 整页位移、边界和指示器同时换原点，避免重建场景或短暂上报上一页的位置。 */
	function position(frame: PageWindow, offset?: number) {
		const { offsets } = frame
		if (options.box.value.effect === 'slide') offsets.forEach((side, i) => slots[i].set(side))
		edge.set(options.twoWay.value ? 0 : !offsets.includes(-1) ? -1 : !offsets.includes(1) ? 1 : 0)
		if (!heldMarks) marks?.sync(frame)
		pager.sync(frame)
		if (offset != null) value.set(offset)
	}

	function shift(frame: PageWindow, offset?: number) {
		if (scene?.active && installed === frame.pages.length && options.box.value.effect === 'slide') {
			shifting = true
			try { batchValues(fx, () => position(frame, offset)) } finally { shifting = false }
			return
		}
		disconnect()
		if (offset != null) value.set(offset)
	}

	/** 指示器直接跟随另一条触摸轨道。拖动期间允许内容换页，但保留高亮的起点。 */
	function holdMarks(frame: PageWindow | null) {
		heldMarks = frame
		if (!frame && marks) batchValues(fx, () => marks?.sync(options.frame.value))
	}

	/** 必须先卸载场景，再解除触点来源。旧桥接消息不能进入下一轮手势。 */
	function detachAxis() {
		token++
		native.value = false
		axis?.dispose()
		axis = null
	}

	/** 只在外部值接管、禁用或平台失效时撤销识别器，普通翻页复用原识别器。 */
	function abortAxis() {
		if (!axis) return
		releaseScene()
		const delta = axis.displacement()
		detachAxis()
		revision.value++
		return delta
	}

	/** 运行中丢失跟手来源时改回脚本采样，静态页和受控值继续可用。 */
	function unavailable() {
		if (disposed || !axis) return
		declined.set(axis.area, 'axis')
		abortAxis()
		options.contact({ phase: 'unavailable' })
	}

	/** 触摸区及方向不变时保留首指，避免复用窗口换页时打断刚按下的手势。 */
	function prepareAxis(box: Geometry) {
		const area = options.track.value
		const rate = options.frameRate.value
		if (axis && (!options.enabled.value || axis.area !== area || axis.vertical !== box.vertical ||
			(axis.rate !== rate && !options.pressed.value))) detachAxis()
		if (axis || !options.enabled.value || !area) return
		const reason = declined.get(area)
		if (reason === 'axis' || (reason === 'pager' && pager.attached)) return
		const id = ++token
		try {
			axis = followAxis(fx, area, box.vertical, DRAG_SLOP, rate, event => {
				if (disposed || !native.value || id !== token) return
				if (event.phase === 'unavailable') unavailable()
				else options.contact(event)
			})
		} catch { /* 原生基座不可用，保留兼容输入。 */ }
		if (!axis) declined.set(area, 'axis')
	}

	/** 以最终原生样本为锚点，在同一帧交给吸附轨道。 */
	function handoff(position: number, offset: number) {
		axis?.commit(position, value, offset)
	}

	/** 只在节点退出某项特效时写一次原位，后续平移无需每帧计算静止节点。 */
	function track(node: UniElement, moving: boolean) {
		if (moving) animated.add(node)
		else if (animated.delete(node)) fx.set(node, { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 })
		return moving
	}

	/** 不可写节点退回静态选中页，仍允许直接定位。 */
	function fallback() {
		if (disposed) return
		detachAxis()
		ready.value = false
		for (const { clip, body } of pages.values()) {
			fx.set(clip, { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 })
			track(body, false)
		}
		for (const layer of layers.keys()) track(layer.node, false)
	}

	/** 普通平移和视差共用同一个位置表达式。缺少邻页的一侧在求值时直接限位。 */
	function bind(offsets: number[], box: Geometry) {
		const twoWay = options.twoWay.value
		const raw = axis ? axis.relative(value, -1 / box.stride) : value
		return fx.scene(s => {
			const outward = raw.mul(edge)
			const over = outward.add(outward.abs()).mul(.5).mul(edge)
			const progress = raw.sub(over).clamp(-1, 1)
			const pull = box.limit ? edgePull(over, -box.stride, box.limit) : undefined
			const signed = offsets.map((offset, i) => bindPage(s, pages.get(i)!, offset, twoWay, progress,
				box, box.effect === 'slide' ? slots[i] : undefined, pull))
			for (const [layer, position] of layers) {
				if (signed[position] && track(layer.node, movesIndependently(layer, box))) bindLayer(s, layer, signed[position], box)
			}
			marks?.bind(s, progress)
			pager.bind(s, progress)
			if (options.listening.value) s.onStep(progress.mul(10000), step => {
				if (!shifting) options.report(step / 10000)
			})
		}, { frameRate: options.frameRate.value, onError: axis ? unavailable : fallback })
	}

	/** 触点与场景必须同时在同一端可用，否则整组恢复为原来的单值输入。 */
	function connect() {
		releaseScene()
		const { offsets, current } = options.frame.value
		const box = options.box.value
		if (offsets.length < 2 || !box.length || !pages.has(current) || pages.size !== offsets.length) {
			if (ready.value) fallback()
			return
		}
		try {
			for (const [position, nodes] of pages) track(nodes.body, box.effect === 'wipe' && offsets[position] !== 0)
			position(options.frame.value)
			if (heldMarks) marks?.sync(heldMarks)
			installed = offsets.length
			prepareAxis(box)
			if (axis) {
				try { scene = bind(offsets, box) } catch { /* 继续使用普通轨道。 */ }
				if (!axis || !scene?.active || scene.path !== axis.path) {
					releaseScene()
					if (axis) declined.set(axis.area, pager.attached ? 'pager' : 'axis')
					detachAxis()
					if (options.pressed.value) options.contact({ phase: 'unavailable' })
				}
			}
			scene ??= bind(offsets, box)
			native.value = !!axis
			ready.value = scene.active
		} catch { fallback() }
	}

	watch([revision, options.track, options.enabled, options.box, options.twoWay, options.frameRate, options.listening],
		connect, { flush: 'post' })
	watch(options.pressed, held => {
		if (!held && axis && axis.rate !== options.frameRate.value) revision.value++
	})
	onBeforeUnmount(() => {
		disposed = true
		releaseScene()
		detachAxis()
		fx.dispose()
		pages.clear()
		layers.clear()
	})
	return { ready, native, registry, value, shift, holdMarks, handoff, abortAxis, pager }
}
