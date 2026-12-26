import { computed, ref } from 'vue'
import type { MaskHandles, MaskPlatform } from '../mask-platform'

/** 小程序没有可直接写入的元素样式，初始值和后续进度都走模板。 */
export const createPlatform = (h: MaskHandles): MaskPlatform => {
	const carrierOpacity = ref(h.props.visible ? 1 : 0)
	return {
		carrierStyle: computed(() => ({ opacity: carrierOpacity.value })),
		write: opacity => { carrierOpacity.value = opacity },
		syncBottom: () => {},
		buildStrips: () => ({ contentTop: 0, window: [], inset: 0 }),
		isCovered: () => false,
		pageId: () => null
	}
}
