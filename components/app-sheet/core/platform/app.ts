// 抽屉平台适配器·app/Web：元素 setProperty 直驱；App 取模板 ref，Web 按 id 取 DOM。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPlatform } from '../sheet-platform'
import { composePanelStyle, formStyleOf, withStackScale } from '../sheet-platform'
import { domElementById } from '@/utils/dom'

export const createPlatform = (h : SheetHandles) : SheetPlatform => {
	// 面板与淡入层的元素引用（Web 不用，按 id 取）
	const panelEl = ref<any>(null)
	const fadeEl = ref<any>(null)
	// #ifdef APP-ANDROID
	// 载体里的位移落点：只收静止位，随几何一并写进载体；逐帧位移走 setProperty
	const landedY = ref<number>(0)
	// #endif
	let panelNode : any = null
	let fadeNode : any = null
	// 面板元素：App 每次取模板 ref 的当前值，Web 按 id 取 DOM、首次取到后缓存
	const panelNodeOf = () : any => {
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
	// 淡入层元素：随显示才创建，不显示后丢弃；取法同面板
	const fadeNodeOf = () : any => {
		// #ifdef APP
		fadeNode = fadeEl.value
		// #endif
		// #ifdef WEB
		if (fadeNode == null) {
			fadeNode = domElementById(h.fadeId)
		}
		// #endif
		return fadeNode
	}
	const panelStyle = computed<any>(() => {
		const style = composePanelStyle(h, {} as any)
		// #ifdef APP-ANDROID
		style.transform = withStackScale('translateY(' + (landedY.value + h.stackOffset.value) + 'px)', h.stackScale.value)
		// #endif
		return style
	})
	return {
		panelStyle,
		fadeStyle : computed<any>(() => {
			return {}
		}),
		panelEl,
		fadeEl,
		move : (y : number) => {
			const node : any = panelNodeOf()
			if (node != null) {
				// #ifdef APP-IOS
				node.style.setProperty('transform', withStackScale('translate3d(0, ' + (y + h.stackOffset.value) + 'px, 0)', h.stackScale.value))
				// #endif
				// #ifdef APP-ANDROID
				// 位移写 2D 形式
				node.style.setProperty('transform', withStackScale('translateY(' + (y + h.stackOffset.value) + 'px)', h.stackScale.value))
				// #endif
				// #ifdef WEB
				node.style.setProperty('transform', withStackScale('translate3d(0, ' + (y + h.stackOffset.value) + 'px, 0)', h.stackScale.value))
				// #endif
			}
		},
		fade : (opacity : number) => {
			if (h.fading.value) {
				const node : any = fadeNodeOf()
				if (node != null) {
					node.style.setProperty('opacity', String(opacity))
				}
			}
		},
		place : () => {
			const node : any = panelNodeOf()
			const win = h.win.value
			if (node == null || win == null) {
				return
			}
			const extra = formStyleOf(h)
			for (const key in extra) {
				node.style.setProperty(key, extra[key])
			}
		},
		dropFadeNode : () => {
			fadeNode = null
		},
		rest : (y : number) => {
			// #ifdef APP-ANDROID
			landedY.value = y
			// #endif
		},
		rewriteAfterMount : (rewrite : () => void) => {
			// 挂载时元素可能还没登记：按当前位移重写，延后取不到元素就稍后重试
			let tries = 0
			const run = () => {
				rewrite()
				if (panelNode == null && tries < 3) {
					tries++
					setTimeout(run, 32)
				}
			}
			setTimeout(run, 0)
		}
	}
}
