// 遮罩平台适配器·小程序：没有 element.style，透明度走 :style 载体；原生条带与覆盖判定都没有。契约见 ../mask-platform.ts
import { computed, ref } from 'vue'
import type { MaskHandles, MaskPlatform, MaskStyle } from '../mask-platform'
// @mio:standard
import type { MaskStrips } from '../mask-platform'
// @mio:end

export const createPlatform = (h : MaskHandles) : MaskPlatform => {
	// 写层：小程序走 :style 载体；App/Web 载体恒为空对象，运行期的值全部 setProperty 直驱
	const carrierOpacity = ref<number>(h.progress)
	return {
		carrierStyle : computed<MaskStyle>(() => {
			return { opacity: carrierOpacity.value }
		}),
		write : (p : number) => {
			carrierOpacity.value = p
		},
		// @mio:standard
		syncBottom : () => {},
		buildStrips : () : MaskStrips => {
			return { contentTop: 0, window: [] }
		},
		isCovered : () : boolean => {
			return false
		},
		pageId : () => null
		// @mio:end
	}
}
