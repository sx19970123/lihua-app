// 抽屉平台适配器·小程序：位移与透明度都走 :style 载体。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPlatform } from '../sheet-platform'
import { composePanelStyle } from '../sheet-platform'

export const createPlatform = (h : SheetHandles) : SheetPlatform => {
	// 逐帧位移载体；淡入层透明度载体
	const carrierY = ref<number>(0)
	const fadeOpacity = ref<number>(1)
	return {
		panelStyle : computed<any>(() => {
			const style = composePanelStyle(h, { transform: `translate3d(0, ${carrierY.value}px, 0)` } as any)
			return style
		}),
		// 内容主体：底部让出延长段
		bodyStyle : computed<any>(() => {
			return { bottom: h.reserve.value + 'px' }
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
