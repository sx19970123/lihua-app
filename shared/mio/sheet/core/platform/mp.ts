// 抽屉平台适配器·小程序：位移走 :style 载体。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPanelStyle, SheetPlatform } from '../sheet-platform'
import { composePanelStyle, panelTransformOf } from '../sheet-platform'

export const createPlatform = (h : SheetHandles) : SheetPlatform => {
	// 逐帧位移载体
	const carrierY = ref<number>(0)
	return {
		panelStyle : computed<SheetPanelStyle>(() => composePanelStyle(h, {
			transform: panelTransformOf(h, carrierY.value)
		})),
		panelEl : null,
		move : (y : number) => {
			carrierY.value = y
		},
		place : () => {},
		rest : (_y : number) => {},
		rewriteAfterMount : (_rewrite : () => void) => null
	}
}
