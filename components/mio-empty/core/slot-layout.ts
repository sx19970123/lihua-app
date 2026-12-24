import { onBeforeUpdate, onUpdated, shallowReactive, shallowRef, watch } from 'vue'
import { readElementRect } from '@/utils/mio/components/measure'

const names = ['image', 'text', 'description', 'default'] as const
type SlotName = typeof names[number]

/** 插槽可以一直存在而内容临时隐藏。只量自定义区域，内置图文无需读取布局。 */
export function useEmptySlots(slots: Partial<Record<SlotName, unknown>>) {
	const imageEl = shallowRef<UniElement | null>(null)
	const textEl = shallowRef<UniElement | null>(null)
	const descriptionEl = shallowRef<UniElement | null>(null)
	const actionsEl = shallowRef<UniElement | null>(null)
	const elements = [imageEl, textEl, descriptionEl, actionsEl]
	const filled = shallowReactive({ image: true, text: true, description: true, default: true })
	// slots 的增删本身不响应。自定义区域存在时，即使内容为空也不显示属性的兜底值。
	const custom = shallowReactive({ image: !!slots.image, text: !!slots.text, description: !!slots.description })
	onBeforeUpdate(() => {
		custom.image = !!slots.image
		custom.text = !!slots.text
		custom.description = !!slots.description
	})

	// 整块容器离开布局时宽度也为零，不能据此判断插槽为空。
	function update(index: number, width: number, height: number) {
		if (width > 0 && height >= 0) filled[names[index]] = height > 0
	}

	// 仅微信或缺少尺寸监听时随渲染更新读取，不轮询。
	let measure: (() => void) | undefined
	onUpdated(() => measure?.())
	watch(elements, (nodes, previous, cleanup) => {
		nodes.forEach((node, index) => {
			if (node !== previous[index]) filled[names[index]] = true
		})
		if (!nodes.some(Boolean)) return
		let revision = 0
		// #ifdef APP || WEB
		let observer: UniResizeObserver | undefined
		// #endif
		cleanup(() => {
			revision++
			measure = undefined
			// #ifdef APP || WEB
			observer?.disconnect()
			// #endif
		})
		// #ifdef APP || WEB
		try {
			observer = new UniResizeObserver(entries => {
				if (revision !== 0) return
				for (const entry of entries) {
					const index = nodes.indexOf(entry.target)
					if (index >= 0) update(index, entry.contentRect.width, entry.contentRect.height)
				}
			})
			for (const node of nodes) if (node) observer.observe(node)
			return
		} catch {
			observer?.disconnect()
		}
		// #endif
		// 换节点和卸载会使未返回的读数失效，同一节点也只接受最后一次结果。
		measure = () => {
			const version = ++revision
			nodes.forEach((node, index) => {
				if (!node) return
				readElementRect(node).then(rect => {
					if (rect && version === revision) update(index, rect.width, rect.height)
				})
			})
		}
		measure()
	}, { flush: 'post' })
	return { imageEl, textEl, descriptionEl, actionsEl, custom, filled }
}
