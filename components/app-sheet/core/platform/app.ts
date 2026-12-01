// 抽屉平台适配器·app/Web：元素 setProperty 直驱；App 取模板 ref，Web 按 id 取 DOM。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPlatform } from '../sheet-platform'
import { composePanelStyle, formStyleOf } from '../sheet-platform'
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
		style.transform = 'translateY(' + landedY.value + 'px)'
		// #endif
		return style
	})
	// 位移的写法按平台分
	const writeTransform = (node : any, y : number) : void => {
		// #ifdef APP-IOS
		node.style.setProperty('transform', 'translate3d(0, ' + y + 'px, 0)')
		// #endif
		// #ifdef APP-ANDROID
		// 位移写 2D 形式
		node.style.setProperty('transform', 'translateY(' + y + 'px)')
		// #endif
		// #ifdef WEB
		node.style.setProperty('transform', 'translate3d(0, ' + y + 'px, 0)')
		// #endif
	}
	// 是否处于拉伸态（上提越界中）：离开时要把 top/height 写回布局值
	let stretched = false
	return {
		panelStyle,
		fadeStyle : computed<any>(() => {
			return {}
		}),
		panelEl,
		fadeEl,
		move : (y : number) => {
			const node : any = panelNodeOf()
			if (node == null) {
				return
			}
			// 拉伸态：顶边上移、底边钉住——逐帧改几何而不位移，贴底的底角因此不动。
			// 每帧多一次布局（位移不触发布局），换来窗口圆角在拖动全程保持
			if (h.form.value.lift === 'stretch' && y < 0) {
				stretched = true
				writeTransform(node, 0)
				node.style.setProperty('top', (h.panelTop.value + y) + 'px')
				node.style.setProperty('height', (h.panelH.value - y) + 'px')
				return
			}
			if (stretched) {
				stretched = false
				node.style.setProperty('top', h.panelTop.value + 'px')
				node.style.setProperty('height', h.panelH.value + 'px')
			}
			writeTransform(node, y)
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
			// 挂载时元素可能还没登记：按当前位移重写，取不到元素就稍后重试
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
