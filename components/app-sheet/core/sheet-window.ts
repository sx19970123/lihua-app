// 窗口量测：页面内容区的位置与可用高度、窗口宽、屏幕高与方向、面板可居中的范围。形态与几何都按这里量到的数
import type { SheetContext } from '../sheet-context'

export type SheetWindow = {
	// 窗口宽（px）：卡片与居中形态的宽度按它算。App 取页面内容区宽
	// 读数时机：窗口变化的当下读到的还是变化前的值，调用方须等布局落定后再读
	width : number
	// 窗口高（px）
	height : number
	// 屏幕高（px）
	screenH : number
	// 屏幕方向（portrait / landscape；取不到为空串）
	orientation : string
	// 页面内容区坐标系原点在窗口里的位置（px）：App 为页面内容区顶（原生导航栏下方），其余为 0
	origin : number
	// 内容区顶让出的高度（px，内容区坐标）：自绘导航页为状态栏高，原生导航页为 0
	areaTop : number
	// 内容区可用高度（px）：areaTop 以下到内容区底
	areaH : number
	// 面板可居中的范围（窗口坐标，px）：App 的页面内层盖不住原生导航栏与 tabBar，范围取页面内容区；其余取整个窗口
	centerLo : number
	centerHi : number
	// 居中基准的窗口高（px）：App 取屏幕高，其余取整个窗口高
	centerH : number
	// 内容区的底部安全区高度（px），与样式变量 --uni-safe-area-inset-bottom 同值
	safeBottom : number
}

export type SheetWindowReader = {
	// 读窗口，并按读到的数刷新形态感知
	read : () => SheetWindow
	// 两份窗口量测对布局是否有别：宽、屏幕高、方向任一不同才算。只变窗口高不算：软键盘弹收也会改窗口高
	same : (a : SheetWindow, b : SheetWindow) => boolean
}

export const createSheetWindow = (ctx : SheetContext) : SheetWindowReader => {
	const read = () : SheetWindow => {
		const win = uni.getWindowInfo()
		let width = win.windowWidth
		const height = win.windowHeight
		const screenH = win.screenHeight ?? win.windowHeight
		let origin = 0
		let areaTop = 0
		let areaH = height
		let centerLo = 0
		let centerHi = 0
		let centerH = screenH
		let safeBottom = win.safeAreaInsets.bottom ?? 0
		// #ifndef WEB || MP-WEIXIN
		// App：面板顶让出「状态栏高 − 内容区顶」；窗口宽取页面内容区宽
		const body = ctx.page?.pageBody
		origin = body == null ? 0 : body.top
		areaTop = Math.max(0, (win.statusBarHeight ?? 0) - origin)
		areaH = Math.max(1, height - areaTop)
		safeBottom = ctx.page?.safeAreaInsets.bottom ?? safeBottom
		const bodyW = body?.width
		if (bodyW != null && bodyW > 0) {
			width = bodyW as number
		}
		centerLo = origin + areaTop
		centerHi = origin + areaTop + areaH
		// #endif
		// #ifdef WEB
		// Web 的导航栏与 tabBar 是页内元素：面板顶让出导航栏，可用高度直接取 windowHeight（已不含两者）；居中按整个窗口
		areaTop = Math.max(win.windowTop ?? 0, win.statusBarHeight ?? 0)
		areaH = Math.max(1, height)
		centerHi = (win.windowTop ?? 0) + height + (win.windowBottom ?? 0)
		centerH = centerHi
		// #endif
		// #ifdef MP-WEIXIN
		// 小程序：内容区从导航栏下方起算，可用高度直接取 windowHeight
		areaH = Math.max(1, height)
		centerHi = height
		// #endif
		// 形态按这次量到的窗口重判，宽度用面板实际采用的那一个
		ctx.formFactor.refresh({ windowWidth : width, windowHeight : height })
		return {
			width,
			height,
			screenH,
			orientation : ctx.formFactor.orientation.value,
			origin,
			areaTop,
			areaH,
			centerLo,
			centerHi,
			centerH,
			safeBottom
		}
	}

	const same = (a : SheetWindow, b : SheetWindow) : boolean => {
		return a.width == b.width && a.screenH == b.screenH && a.orientation == b.orientation
	}

	return { read, same }
}
