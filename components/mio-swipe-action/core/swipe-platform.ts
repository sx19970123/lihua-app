import { ref, shallowRef } from 'vue'
// #ifdef MP-WEIXIN
import { getCurrentInstance } from 'vue'
import { readRectDimension, weixinScope } from '@/utils/mio/components/measure'
// #endif
// #ifndef MP-WEIXIN
import { observeElementSize, readElementRect } from '@/utils/mio/components/measure'
// #endif
import type { SwipeButton } from './swipe-side'

type ButtonStyle = { width: string, transform: string, opacity: string }

/** App 和 Web 按稳定 ID 直写节点。微信和缺失节点共用响应式样式。 */
export function createSwipeSurface() {
	const clipEl = shallowRef<UniElement | null>(null)
	const contentEl = shallowRef<UniElement | null>(null)
	const btnEls = ref<UniElement[]>([])
	const contentStyle = ref<{ transform?: string }>({})
	const clipStyle = ref<{ width?: string }>({})
	const buttonStyles = ref<Partial<ButtonStyle>[]>([])
	// #ifdef MP-WEIXIN
	const owner = getCurrentInstance()?.proxy
	// #endif
	// #ifdef APP || WEB
	let nodes: (UniElement | undefined)[] = []
	let applied: ButtonStyle[] = []
	// #endif
	let lastX = 0

	/** 微信手势节点不挂模板引用，只在页面提交后按当前实例读取行宽。 */
	function observeWidth(resize: (width?: number) => void) {
		// #ifdef MP-WEIXIN
		let stopped = false
		owner?.$nextTick(() => {
			if (stopped || !uni.createSelectorQuery) return
			try {
				const query = uni.createSelectorQuery().in(weixinScope(owner))
				query?.select('.mio-swipe-content')?.boundingClientRect()
				query?.exec((results: unknown[]) => {
					if (!stopped) resize(readRectDimension(results?.[0], 'width') ?? undefined)
				})
			} catch {
				// 查询不可用时沿用文字和图标的自然宽度。
			}
		})
		return () => { stopped = true }
		// #endif
		// #ifndef MP-WEIXIN
		const el = contentEl.value
		if (!el) return null
		const disconnect = observeElementSize(el, entries => resize(entries?.[0]?.contentRect.width))
		if (!disconnect) readElementRect(el).then(rect => resize(rect?.width))
		return disconnect
		// #endif
	}

	/** 重排后重新对齐节点，避免按模板 ref 的收集顺序写入。 */
	function bind(items: SwipeButton[]) {
		// 首帧藏在样式表内，响应式载体只保留本身实际驱动的属性。
		buttonStyles.value = items.map(() => ({}))
		// #ifdef APP || WEB
		const byId = new Map<string, UniElement>()
		for (const node of btnEls.value) {
			const id = node.getAttribute?.('id') ?? node.id
			if (id) byId.set(id, node)
		}
		nodes = items.map(item => byId.get(item.id))
		applied = items.map(() => ({ width: '', transform: '', opacity: '' }))
		// #endif
	}

	/** 同一个可见距离裁切操作层，透底插槽也不会提前露出按钮。 */
	function move(x: number) {
		if (lastX === x) return
		lastX = x
		const transform = 'translateX(' + x + 'px)'
		const width = Math.abs(x) + 'px'
		// #ifdef APP || WEB
		if (contentEl.value?.style?.setProperty && clipEl.value?.style?.setProperty) {
			contentEl.value.style.setProperty('transform', transform)
			clipEl.value.style.setProperty('width', width)
			return
		}
		// #endif
		contentStyle.value.transform = transform
		clipStyle.value.width = width
	}

	/** 普通揭示只改变变换与透明度，延展和确认才改变宽度。 */
	function place(item: SwipeButton, size: number, transform: string, alpha: number) {
		const index = item.slot
		const width = size + 'px'
		const opacity = String(alpha)
		// #ifdef APP || WEB
		const el = nodes[index]
		if (el?.style?.setProperty) {
			const last = applied[index]
			if (last.width !== width) el.style.setProperty('width', last.width = width)
			if (last.transform !== transform) el.style.setProperty('transform', last.transform = transform)
			if (last.opacity !== opacity) el.style.setProperty('opacity', last.opacity = opacity)
			return
		}
		// #endif
		const style = buttonStyles.value[index]
		if (!style) return
		style.width = width
		style.transform = transform
		style.opacity = opacity
	}
	return { clipEl, contentEl, btnEls, contentStyle, clipStyle, buttonStyles, bind, observeWidth, move, place }
}
