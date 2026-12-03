// 抽屉平台适配器·app/Web：元素 setProperty 直驱；App 取模板 ref，Web 按 id 取 DOM。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPanelStyle, SheetPlatform } from '../sheet-platform'
import { composePanelStyle, formStyleOf, withStackScale } from '../sheet-platform'
import { domElementById } from '@/utils/dom'

export const createPlatform = (h : SheetHandles) : SheetPlatform => {
	// 面板元素引用（Web 不用，按 id 取）
	const panelEl = ref<UniElement | null>(null)
	// #ifdef APP-ANDROID
	// 载体里的位移落点：只收静止位，随几何一并写进载体；逐帧位移走 setProperty
	const landedY = ref<number>(0)
	let currentY = 0
	// #endif
	type PanelNode = { style : { setProperty : (key : string, value : string) => void } }
	let panelNode : PanelNode | null = null
	// 面板元素：App 每次取模板 ref 的当前值，Web 按 id 取 DOM、首次取到后缓存
	const panelNodeOf = () : PanelNode | null => {
		// #ifdef APP
		panelNode = panelEl.value
		// #endif
		// #ifdef WEB
		if (panelNode == null) {
			panelNode = domElementById(h.panelId)
		}
		// #endif
		return panelNode
	}
	const panelStyle = computed<SheetPanelStyle>(() => {
		const style = composePanelStyle(h, {})
		// #ifdef APP-ANDROID
		// 叠层缩放会重算载体；面板已挂载时用当前位移，避免重刷成动画开始前的位置。
		const restingY = landedY.value
		const y = panelEl.value == null ? restingY : currentY
		style.transform = withStackScale('translateY(' + (y + h.stackOffset.value) + 'px)', h.stackScale.value)
		// #endif
		return style
	})
	return {
		panelStyle,
		panelEl,
		move : (y : number) => {
			// #ifdef APP-ANDROID
			currentY = y
			// #endif
			const node = panelNodeOf()
			if (node != null) {
				// #ifdef APP-IOS
				node.style.setProperty('transform', withStackScale('translate3d(0, ' + (y + h.stackOffset.value) + 'px, 0)', h.stackScale.value))
				// #endif
				// #ifdef APP-ANDROID || APP-HARMONY
				// 位移写 2D 形式
				node.style.setProperty('transform', withStackScale('translateY(' + (y + h.stackOffset.value) + 'px)', h.stackScale.value))
				// #endif
				// #ifdef WEB
				node.style.setProperty('transform', withStackScale('translate3d(0, ' + (y + h.stackOffset.value) + 'px, 0)', h.stackScale.value))
				// #endif
			}
		},
		place : () => {
			const node = panelNodeOf()
			const win = h.win.value
			if (node == null || win == null) {
				return
			}
			const extra = formStyleOf(h)
			const set = (property : string, value : string | undefined) => {
				if (value != null) node.style.setProperty(property, value)
			}
			set('left', extra.left)
			set('right', extra.right)
			set('border-top-left-radius', extra.borderTopLeftRadius)
			set('border-top-right-radius', extra.borderTopRightRadius)
			set('border-bottom-left-radius', extra.borderBottomLeftRadius)
			set('border-bottom-right-radius', extra.borderBottomRightRadius)
		},
		rest : (y : number) => {
			// #ifdef APP-ANDROID
			currentY = y
			landedY.value = y
			// #endif
		},
		rewriteAfterMount : (rewrite : () => void) => {
			// 挂载时元素可能还没登记：按当前位移重写，延后取不到元素就稍后重试
			let tries = 0
			let timer : number | null = null
			const run = () => {
				timer = null
				rewrite()
				if (panelNode == null && tries < 3) {
					tries++
					timer = setTimeout(run, 32)
				}
			}
			timer = setTimeout(run, 0)
			return () => {
				if (timer != null) clearTimeout(timer)
			}
		}
	}
}
