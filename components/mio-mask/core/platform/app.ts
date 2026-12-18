// 遮罩平台适配器·app/Web：页面内层 setProperty 直驱；原生条带几何与覆盖判定取宿主页。契约见 ../mask-platform.ts
import { computed } from 'vue'
import type { MaskHandles, MaskPlatform, MaskStyle } from '../mask-platform'
// @mio:standard
import type { MaskStrips, MaskStrip } from '../mask-platform'
// #ifdef APP-HARMONY
import { getMaskBarInset } from '@/uni_modules/mio-native-mask'
// #endif

// 不同运行时可能返回页面代理对象；优先比较页面引用，原生 ID 仅作为兼容回退。
type NativeMaskPage = UniPage & { $page ?: UniPage, __nativePageId ?: string | number }

const nativePageId = (page : UniPage | null) : string | null => {
	const id = (page as NativeMaskPage | null)?.__nativePageId
	return id == null || id === '' ? null : String(id)
}
// @mio:end

export const createPlatform = (h : MaskHandles) : MaskPlatform => {
	// @mio:standard
	// 挂载和重试都先 syncBottom，再 buildStrips。两层共用同一次量测，避免交界重复压暗。
	let inset = 0
	const floatingBarInset = () : number => {
		// #ifdef APP-IOS
		const bottom = h.page?.safeAreaInsets.bottom ?? 0
		return bottom > uni.getWindowInfo().safeAreaInsets.bottom ? bottom : 0
		// #endif
		// #ifdef APP-HARMONY
		// 鸿蒙悬浮栏不计入页面安全区。旧基座缺少插件时保持页面原本的覆盖范围。
		try { return getMaskBarInset(nativePageId(h.page)) } catch { return 0 }
		// #endif
		// #ifndef APP-IOS || APP-HARMONY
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
			inset = floatingBarInset()
			// #ifdef APP-IOS || APP-HARMONY
			h.rootEl.value?.style.setProperty('bottom', `${Math.max(0, inset)}px`)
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
			if (inset < 0) return { contentTop, window, pending: true }
			if (h.props.coverTabBar) {
				// 悬浮栏与页面同底；占位栏的实际窗口底边由宿主在 UI 线程裁定。
				const bottom = inset > 0 ? body.bottom : uni.getWindowInfo().screenHeight
				const top = body.bottom - inset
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
