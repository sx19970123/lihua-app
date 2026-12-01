// 抽屉平台适配器·小程序：位移、拉伸与透明度都走 :style 载体。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPlatform } from '../sheet-platform'
import { composePanelStyle } from '../sheet-platform'

export const createPlatform = (h : SheetHandles) : SheetPlatform => {
	// 逐帧位移载体；淡入层透明度载体
	const carrierY = ref<number>(0)
	const fadeOpacity = ref<number>(1)
	return {
		panelStyle : computed<any>(() => {
			const y = carrierY.value
			// 拉伸态（形态为拉伸且上提越界）：顶边上移、底边钉住，不位移
			const stretch = h.form.value.lift === 'stretch' && y < 0
			const style = composePanelStyle(h, { transform: `translate3d(0, ${stretch ? 0 : y}px, 0)` } as any)
			if (stretch) {
				style.top = (h.panelTop.value + y) + 'px'
				style.height = (h.panelH.value - y) + 'px'
			}
			return style
		}),
		fadeStyle : computed<any>(() => {
			return { opacity: fadeOpacity.value }
		}),
		panelEl : null,
		fadeEl : null,
		move : (y : number) => {
			carrierY.value = y
		},
		fade : (opacity : number) => {
			fadeOpacity.value = opacity
		},
		place : () => {},
		dropFadeNode : () => {},
		rest : (_y : number) => {},
		rewriteAfterMount : (_rewrite : () => void) => {}
	}
}
