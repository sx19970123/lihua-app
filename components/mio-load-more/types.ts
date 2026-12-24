import type { StyleValue } from 'vue'

export type LoadMoreStatus = 'idle' | 'loading' | 'complete' | 'error'

export interface MioLoadMoreProps {
	/** 应用到所有状态和插槽共用的提示行外壳。 */
	rootClass?: string
	/** 提示行外壳的内联样式。 */
	rootStyle?: StyleValue
	/** 当前状态，默认 idle。 */
	status?: LoadMoreStatus
	/** 空闲时的加载入口，空白时隐藏。 */
	idleText?: string
	/** 加载中的文案，空白时只显示指示器。 */
	loadingText?: string
	/** 列表结束提示，空白时隐藏。 */
	completeText?: string
	/** 加载失败时的重试入口，空白时隐藏。 */
	errorText?: string
}
