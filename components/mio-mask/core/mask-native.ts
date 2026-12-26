import { hasNativeMask } from '@/uni_modules/mio-native-mask'

/** 基座没有原生插件时，只渲染页面内层。 */
export function supportsMaskStrips(): boolean {
	try {
		return hasNativeMask()
	} catch {
		return false
	}
}
