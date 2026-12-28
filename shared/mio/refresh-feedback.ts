import { computed } from 'vue'
import { haptic } from '@/utils/mio/haptic'
import { useMioComponentConfig } from './config/use-config'
import type { MioRefreshScrollProps } from '@/components/mio-refresh-scroll/types'
import type { createRefreshRequest } from './refresh-request'

export const REFRESH_HEADER_HEIGHT = 56
export const REFRESH_THRESHOLD = 80

/** 普通滚动区和虚拟列表共用刷新提示。下拉进度由提示自身订阅，避免逐帧更新列表。 */
export function useRefreshFeedback(request: () => ReturnType<typeof createRefreshRequest> | null,
	props?: Pick<MioRefreshScrollProps, 'motion' | 'haptic'>) {
	const config = useMioComponentConfig('refreshScroll')
	const essential = computed(() => (props?.motion ?? config.get('motion')) === 'essential')
	const arrowStyle = computed(() => {
		const state = request()
		const angle = state?.phase.value === 'ready' ? 180 : essential.value ? 0 : (state?.progress.value ?? 0) * 180
		return { transform: 'rotate(' + angle + 'deg)' }
	})

	/** 只在手势首次越过阈值时读取轻震偏好。 */
	function onReady() {
		if (props?.haptic ?? config.get('haptic') ?? true) haptic('light')
	}

	/** 保持传给刷新头的函数引用稳定。 */
	function readHeader() {
		const state = request()
		return { phase: state?.phase.value, result: state?.result.value, arrowStyle: arrowStyle.value }
	}

	return { config, essential, arrowStyle, onReady, readHeader }
}

export type ReadRefreshHeader = ReturnType<typeof useRefreshFeedback>['readHeader']
