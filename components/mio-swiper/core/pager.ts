import { computed, watch, type Ref } from 'vue'
import { publishPager, type MioPagerLink, type PagerBinding, type PagerSource } from '@/shared/mio/pager-link'
import type { Motion, MotionExpression, MotionSceneBuilder } from '@/shared/mio/motion/types'
import { pageProgress, type PageRange, type PageWindow } from './window'

type Read<T> = Readonly<Ref<T>>
export interface PagerOptions {
	pager: Read<MioPagerLink | undefined>
	range: Read<PageRange>
	preview: Read<number | null>
	hidden: Read<boolean>
}

/** 从三页复用窗口还原线性页序。翻页只换原点和两侧跨度，不重新声明场景。 */
export function useSwiperPager(fx: Motion, options: PagerOptions, ready: Read<boolean>, invalidate: () => void, read: () => number) {
	const { range, preview } = options
	const bindings = new Set<PagerBinding>()
	const ordinal = computed(() => preview.value == null ? null : preview.value - range.value.min)
	const source: PagerSource = {
		fx, count: computed(() => range.value.count), preview: ordinal,
		position: () => ordinal.value ?? read(),
		attach(binding) {
			bindings.add(binding)
			invalidate()
			return () => { if (bindings.delete(binding)) invalidate() }
		}
	}
	watch([options.pager, ready, options.hidden], ([link, mounted, hidden], _, cleanup) => {
		if (!link || !mounted || hidden) return
		const release = publishPager(link, source)
		if (release) cleanup(release)
	}, { flush: 'post' })

	function inputs() {
		return { origin: fx.value(0), before: fx.value(0), after: fx.value(0), pivot: fx.value(.5), bias: fx.value(0) }
	}
	let values: ReturnType<typeof inputs> | undefined
	function sync(frame: PageWindow) {
		if (!bindings.size) return
		const { origin, before, after, pivot, bias } = values ??= inputs()
		const limits = range.value
		const page = frame.index - limits.min
		origin.set(ordinal.value ?? page)
		before.set(pageProgress(frame, limits, -1) - page)
		after.set(pageProgress(frame, limits, 1) - page)
		if (frame.pivot) pivot.set(frame.pivot.offset)
		bias.set(frame.pivot?.bias ?? 0)
	}

	function bind(scene: MotionSceneBuilder, progress: MotionExpression) {
		if (!bindings.size || !values) return
		const { origin, before, after, pivot, bias } = values
		const linear = origin.sub(before.mul(progress.clamp(-1, 0))).add(after.mul(progress.clamp(0, 1)))
		// 与 pageProgress 一致。只有跨页改选打断了同侧过渡，才经过打断帧分两段插值。
		const rise = progress.div(pivot)
		const fall = progress.abs().mul(-1).add(1).div(pivot.abs().mul(-1).add(1))
		const weight = scene.when(rise.lt(1), rise.clamp(0, 1), fall)
		const page = scene.when(bias.eq(0), linear, linear.add(bias.mul(weight)))
		for (const binding of bindings) binding.bind(scene, page)
	}

	function begin(target?: number) {
		for (const binding of bindings) binding.begin(target == null ? undefined : target - range.value.min)
	}

	function settle() {
		for (const binding of bindings) binding.settle()
	}
	return { sync, bind, begin, settle, get attached() { return bindings.size > 0 } }
}
