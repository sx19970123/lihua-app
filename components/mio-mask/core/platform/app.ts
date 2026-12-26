import { computed } from 'vue'
// #ifdef APP-IOS
import { ref } from 'vue'
// #endif
import type { MaskHandles, MaskPlatform, MaskStrip, MaskStrips, MaskStyle } from '../mask-platform'
// #ifdef APP-HARMONY
import { getMaskBarInset } from '@/uni_modules/mio-native-mask'
// #endif

// 不同运行时可能返回页面代理对象；优先比较页面引用，原生 ID 仅作为兼容回退。
type NativeMaskPage = UniPage & { $page ?: UniPage, __nativePageId ?: string | number }

// 兼容运行时返回的数字和字符串页面 ID。
const nativePageId = (page : UniPage | null) : string | null => {
	const id = (page as NativeMaskPage | null)?.__nativePageId
	return id == null || id === '' ? null : String(id)
}

/** 透明度写到绘制节点，底部避让作用于整个触摸区域。 */
export const createPlatform = (h : MaskHandles) : MaskPlatform => {
	// #ifdef APP-IOS
	const bottom = ref(0)
	// #endif
	// 悬浮栏不缩短 pageBody，需要按它的实际高度划分两层。
	const floatingBarInset = () : number => {
		// #ifdef APP-IOS
		const inset = h.page?.safeAreaInsets?.bottom ?? 0
		return inset > (uni.getWindowInfo().safeAreaInsets?.bottom ?? 0) ? inset : 0
		// #endif
		// #ifdef APP-HARMONY
		// 鸿蒙悬浮栏不计入页面安全区。旧基座缺少插件时保持页面原本的覆盖范围。
		try { return getMaskBarInset(nativePageId(h.page)) } catch { return 0 }
		// #endif
		// #ifndef APP-IOS || APP-HARMONY
		return 0
		// #endif
	}
	return {
		carrierStyle : computed<MaskStyle>(() => {
			// #ifdef APP-IOS
			return { bottom: bottom.value + 'px' }
			// #endif
			// #ifndef APP-IOS
			return {}
			// #endif
		}),
		write : (p : number) => {
			h.rootEl.value?.style.setProperty('opacity', String(p))
		},
		syncBottom : (inset) => {
			// #ifdef APP-IOS
			bottom.value = inset
			// #endif
			// #ifdef APP-HARMONY
			h.rootEl.value?.style.setProperty('bottom', inset + 'px')
			// #endif
		},
		// 页顶条带截至内容区，底栏从内容区底边扣除重叠高度后开始。
		buildStrips : () : MaskStrips => {
			const window : MaskStrip[] = []
			let contentTop = 0
			const inset = floatingBarInset()
			// #ifdef APP
			const body = h.page?.pageBody
			if (body == null || !(body.bottom > body.top)) {
				return { contentTop, window, inset: Math.max(0, inset), pending: true }
			}
			contentTop = Math.max(0, body.top)
			if (inset < 0) return { contentTop, window, inset: 0, pending: true }
			if (h.props.coverTabBar) {
				// 悬浮栏与页面同底；占位栏的实际窗口底边由宿主在 UI 线程裁定。
				const bottom = inset > 0 ? body.bottom : uni.getWindowInfo().screenHeight
				const top = body.bottom - inset
				if (top >= 0 && top < bottom) window.push({ top, bottom })
			}
			// #endif
			return { contentTop, window, inset }
		},
		// 普通页面和弹窗页都只允许最上层持有原生条带。
		isCovered : () : boolean => {
			// #ifdef APP-HARMONY
			// 窗口条带必须立即让出新页，此时页面栈可能还指向旧页。
			if (h.hidden.value) return true
			// #endif
			// #ifdef APP
			const pages = getCurrentPages()
			const last = pages[pages.length - 1] as NativeMaskPage | undefined
			const base = last?.$page ?? last
			const dialogs = base?.getDialogPages?.()
			const front = dialogs?.length ? dialogs[dialogs.length - 1] : base
			if (front === h.page) return false
			const id = nativePageId(h.page)
			return id == null || nativePageId(front ?? null) !== id
			// #endif
			// #ifndef APP
			return false
			// #endif
		},
		pageId : () => nativePageId(h.page)
	}
}
