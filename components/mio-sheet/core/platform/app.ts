// 抽屉平台适配器·app/Web：元素 setProperty 直驱；App 取模板 ref，Web 按 id 取 DOM。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPanelStyle, SheetPlatform } from '../sheet-platform'
import { composePanelStyle, formStyleOf, panelTransformOf } from '../sheet-platform'
import { domElementById } from '@/utils/mio/dom'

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
	const panelStyle = computed<SheetPanelStyle>(() => composePanelStyle(h, {
		// #ifdef APP-ANDROID
		// 后层缩放和前层上提通过同一轮模板更新提交，避免回弹时后层停在上提位置。
		// 普通位移仍由 move 直写，合并样式时取当前值，避免把动画刷回起点。
		get transform() {
			const restingY = landedY.value
			return panelTransformOf(h, panelEl.value == null ? restingY : currentY, true)
		}
		// #endif
	}))
	return {
		panelStyle,
		panelEl,
		move : (y : number) => {
			const node = panelNodeOf()
			// #ifdef APP-ANDROID
			currentY = y
			// #endif
			// #ifdef APP-ANDROID || APP-HARMONY
			node?.style.setProperty('transform', panelTransformOf(h, y, true))
			// #endif
			// #ifndef APP-ANDROID || APP-HARMONY
			node?.style.setProperty('transform', panelTransformOf(h, y))
			// #endif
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
