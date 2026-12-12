// 遮罩平台适配器·app/Web：页面内层 setProperty 直驱；原生条带几何与覆盖判定取宿主页。契约见 ../mask-platform.ts
import { computed } from 'vue'
import type { MaskHandles, MaskPlatform, MaskStyle } from '../mask-platform'
// @mio:standard
import type { MaskStrips, MaskStrip } from '../mask-platform'

// 不同运行时可能返回页面代理对象；优先比较页面引用，原生 ID 仅作为兼容回退。
type NativeMaskPage = UniPage & { $page ?: UniPage, __nativePageId ?: string | number }

const nativePageId = (page : UniPage | null) : string | null => {
	const id = (page as NativeMaskPage | null)?.__nativePageId
	return id == null || id === '' ? null : String(id)
}
// @mio:end

export const createPlatform = (h : MaskHandles) : MaskPlatform => {
	// @mio:standard
	// 悬浮 tabBar 占用的底部距离（页面底部避让减系统安全区）：0=没有悬浮 tabBar
	const floatingBarInset = () : number => {
		// #ifdef APP-IOS
		return (h.page?.safeAreaInsets.bottom ?? 0) - uni.getWindowInfo().safeAreaInsets.bottom
		// #endif
		// #ifndef APP-IOS
		return 0
		// #endif
	}
	// @mio:end
	return {
		// 写层：小程序走 :style 载体；App/Web 载体恒为空对象，运行期的值全部 setProperty 直驱
		carrierStyle : computed<MaskStyle>(() => {
			return {}
		}),
		write : (p : number) => {
			h.rootEl.value?.style.setProperty('opacity', String(p))
		},
		// @mio:standard
		// 悬浮 tabBar 盖在页面内容之上、压不到它下面的层：页面内层的底边抬到 tabBar 顶，该区域改由窗口条带压暗
		syncBottom : () => {
			// #ifdef APP-IOS
			const bottom = floatingBarInset() > 0 ? (h.page?.safeAreaInsets.bottom ?? 0) : 0
			h.rootEl.value?.style.setProperty('bottom', `${bottom}px`)
			// #endif
		},
		// 原生条带范围=页面内容区之外的区域：内容区顶边以上（状态栏+导航栏）归宿主页；
		// tabBar 区域归窗口（悬浮 tabBar：条带顶=内容区底减页面底部避让距离；占位 tabBar：条带顶=内容区底边）
		buildStrips : () : MaskStrips => {
			const window : MaskStrip[] = []
			let contentTop = 0
			// #ifdef APP
			const body = h.page?.pageBody
			if (body == null || !(body.bottom > body.top)) {
				return { contentTop, window, pending: true }
			}
			contentTop = Math.max(0, body.top)
			if (h.props.coverTabBar) {
				// 悬浮栏与页面同底；占位栏的实际窗口底边由宿主在 UI 线程裁定。
				const floating = floatingBarInset() > 0
				const bottom = floating ? body.bottom : uni.getWindowInfo().screenHeight
				const top = floating ? body.bottom - (h.page?.safeAreaInsets.bottom ?? 0) : body.bottom
				if (top >= 0 && top < bottom) window.push({ top, bottom })
			}
			// #endif
			return { contentTop, window }
		},
		// 宿主页是否已被别的页面盖住：不再是页面栈顶，或其上开了弹窗页
		isCovered : () : boolean => {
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
		// @mio:end
	}
}
