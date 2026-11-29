// 抽屉平台适配器·小程序：位移与透明度都走 :style 载体。契约见 ../sheet-platform.ts
import { computed, ref } from 'vue'
import type { SheetHandles, SheetPlatform } from '../sheet-platform'
import { STD_RADIUS } from '@/utils/tokens-std'

export const createPlatform = (h : SheetHandles) : SheetPlatform => {
	// 逐帧位移载体；淡入层透明度载体
	const carrierY = ref<number>(0)
	const fadeOpacity = ref<number>(1)
	return {
		panelStyle : computed<any>(() => {
			const style : any = { top: h.panelTop.value + 'px', height: (h.panelH.value + h.reserve.value) + 'px', transform: `translate3d(0, ${carrierY.value}px, 0)` }
			if (h.isCard.value) {
				// 卡片模式：左右边界距与圆角进载体，底边距已折进 panelTop；顶部没给取主圆角，底部是贴合屏幕圆角后的值
				style.left = h.cardInset.value + 'px'
				style.right = h.cardInset.value + 'px'
				// 只要有圆角要写就整体写出，底部圆角才生效
				if (h.cardRadius.value > 0 || h.cardRadiusBottom.value > 0) {
					const t = h.cardRadius.value > 0 ? h.cardRadius.value : STD_RADIUS
					const b = h.cardRadiusBottom.value
					style.borderRadius = t + 'px ' + t + 'px ' + b + 'px ' + b + 'px'
				}
			}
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
		dropFadeNode : () => {},
		rest : (_y : number) => {},
		rewriteAfterMount : (_rewrite : () => void) => {}
	}
}
