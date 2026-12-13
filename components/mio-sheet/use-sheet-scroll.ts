import { onUnmounted } from 'vue'
import { createScrollEdges } from '../shared/mio/scroll-edges'

// 裸 scroll-view 的手动接入方式。微信懒挂载插槽的 scrollEl 应绑在等高的外层 view 上。
export const useSheetScroll = () => {
	const {
		atTop, atBottom, scrollElement: scrollEl, contentElement: contentEl, measureBottom: measure,
		onScroll, markBottom: onReachBottom, disposeBottom
	} = createScrollEdges()
	onUnmounted(disposeBottom)
	return { atTop, atBottom, scrollEl, contentEl, measure, onScroll, onReachBottom }
}
