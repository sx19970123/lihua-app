import { shallowRef, type Ref, type ShallowRef } from 'vue'
import type { Motion, MotionExpression, MotionSceneBuilder } from './motion/types'

/** 只连接绘制，选中值仍由各组件的 v-model 确认。 */
export interface MioPagerLink {
	/** 拖动指示器时预览的序号，从 0 开始。其余时间为 null。 */
	readonly preview: number | null
}

export interface PagerBinding {
	bind(scene: MotionSceneBuilder, page: MotionExpression): void
	begin(target?: number): void
	settle(): void
}

export interface PagerSource {
	fx: Motion
	count: Readonly<Ref<number>>
	preview: Readonly<Ref<number | null>>
	/** 只在手动浏览交接或自定义插槽重挂时读取。 */
	position(): number
	attach(binding: PagerBinding): () => void
}

// 模板只传不可变的句柄。节点、运动值和场景不进入响应式代理或小程序视图数据。
const sources = new WeakMap<MioPagerLink, ShallowRef<PagerSource | undefined>>()

/** 每个轮播创建一个连接。标题先挂载或轮播重新挂载时也能接入。 */
export function usePagerLink(): MioPagerLink {
	const source = shallowRef<PagerSource>()
	const link = Object.freeze({
		get preview() { return source.value?.preview.value ?? null }
	})
	sources.set(link, source)
	return link
}

export function pagerSource(link?: MioPagerLink) {
	return link && sources.get(link)?.value
}

export function publishPager(link: MioPagerLink, source: PagerSource) {
	const slot = sources.get(link)
	if (!slot) return
	slot.value = source
	return () => { if (slot.value === source) slot.value = undefined }
}
