import { nextTick } from 'vue'
// #ifdef MP-WEIXIN
import { getCurrentInstance } from 'vue'
// #endif

/** 微信的全局 nextTick 会等待其他页面的 setData，旧页卸载后回调可能不再返回。 */
export function useRenderTick() {
	// #ifdef MP-WEIXIN
	const owner = getCurrentInstance()?.proxy
	return async (task?: () => void) => {
		// 先让本次属性变化加入队列，再只等当前组件。
		await Promise.resolve()
		await (owner?.$nextTick?.() ?? nextTick())
		task?.()
	}
	// #endif
	// #ifndef MP-WEIXIN
	return nextTick
	// #endif
}
