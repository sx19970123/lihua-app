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
type ButtonSample = { width?: number, x?: number, y?: number, scale?: number, opacity?: number }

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
	// #endif
	let applied: ButtonSample[] = []
	let lastX = 0

	/** 微信手势节点不挂模板引用，只在页面提交后按当前实例读取行宽。 */
	function observeWidth(resize: (width?: number) => void) {
		let stopped = false
		// #ifdef MP-WEIXIN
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
		const disconnect = el && observeElementSize(el, entries => {
			if (!stopped) resize(entries?.[0]?.contentRect.width)
		})
		if (el && !disconnect) readElementRect(el).then(rect => {
			if (!stopped) resize(rect?.width)
		})
		return () => {
			stopped = true
			disconnect?.()
		}
		// #endif
	}

	/** 重排后重新对齐节点，避免按模板 ref 的收集顺序写入。 */
	function bind(items: SwipeButton[]) {
		applied = []
		// #ifdef MP-WEIXIN
		buttonStyles.value = items.map(() => ({}))
		// #endif
		// #ifdef APP || WEB
		const byId = new Map<string, UniElement>()
		for (const node of btnEls.value) {
			const id = node.getAttribute?.('id') ?? node.id
			if (id) byId.set(id, node)
		}
		// 正常直写节点时不创建响应式占位，避免挂载后让整行再渲染一次。
		const fallback: Partial<ButtonStyle>[] = []
		nodes = items.map(item => {
			const node = byId.get(item.id)
			if (!node?.style?.setProperty) fallback[item.slot] = {}
			return node
		})
		if (fallback.length || buttonStyles.value.length) buttonStyles.value = fallback
		// #endif
	}

	/** 同一个可见距离裁切操作层，透底插槽也不会提前露出按钮。 */
	function move(x: number) {
		if (lastX === x) return
		lastX = x
		const transform = 'translateX(' + x + 'px)'
		const width = Math.abs(x) + 'px'
		// #ifdef APP || WEB
		const content = contentEl.value?.style
		const clip = clipEl.value?.style
		if (content?.setProperty && clip?.setProperty) {
			content.setProperty('transform', transform)
			clip.setProperty('width', width)
			return
		}
		// #endif
		contentStyle.value.transform = transform
		clipStyle.value.width = width
	}

	/** 直写和响应式回退共用同一份采样结果。 */
	function write(index: number, key: keyof ButtonStyle, value: string) {
		// #ifdef APP || WEB
		const target = nodes[index]?.style
		if (target?.setProperty) {
			target.setProperty(key, value)
			return
		}
		// #endif
		const style = buttonStyles.value[index]
		if (style) style[key] = value
	}

	/** 先比较数值，只有发生变化的属性才拼接样式并交给视图。 */
	function place(index: number, width: number, x: number, y: number, scale: number, opacity: number) {
		const last = applied[index] ??= {}
		if (last.width !== width) {
			last.width = width
			write(index, 'width', width + 'px')
		}
		if (last.x !== x || last.y !== y || last.scale !== scale) {
			last.x = x
			last.y = y
			last.scale = scale
			const move = 'translateX(' + x + 'px)'
			write(index, 'transform', scale === 1 ? move : move + ' translateY(' + y + 'px) scale(' + scale + ')')
		}
		if (last.opacity !== opacity) {
			last.opacity = opacity
			write(index, 'opacity', String(opacity))
		}
	}
	return { clipEl, contentEl, btnEls, contentStyle, clipStyle, buttonStyles, bind, observeWidth, move, place }
}
