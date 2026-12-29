// 窗口量测：页面内容区的位置与可用高度、窗口宽、屏幕宽高与方向。形态与几何都按这里量到的数
import type { SheetContext } from '../sheet-context'

export type SheetWindow = {
	// 窗口宽（px）：形态判定按它算
	// 读数时机：窗口拖动后 getWindowInfo 的读数会滞留。App 取页面内容区（pageBody）的宽高；之后来过事件、而量到的与事件对不上时，按事件自带的尺寸算
	width : number
	// 窗口高（px）
	height : number
	// 屏幕宽、高（px）：设备定了就不随窗口拖动变；居中形态按屏幕短边选尺寸档
	screenW : number
	screenH : number
	// 屏幕方向（portrait / landscape；取不到为空串）
	orientation : string
	// 页面内容区坐标系原点在窗口里的位置（px）：App 为页面内容区顶（原生导航栏下方），其余为 0
	origin : number
	// 内容区顶让出的高度（px，内容区坐标）：自绘导航页为状态栏高，原生导航页为 0
	areaTop : number
	// 内容区可用高度（px）：areaTop 以下到内容区底
	areaH : number
	// 页面底下被页内 tabBar 占去的高度（px）：Web 有，其余端为 0。页面根的高=areaTop+areaH+barBottom
	barBottom : number
	// 整个窗口的高（px）：页面根之上还有原生导航栏等（origin），居中按它算留白、判宽窗口
	fullH : number
}

export type SheetWindowReader = {
	// 读窗口，并按读到的数刷新形态感知
	read : () => SheetWindow
	// 两份窗口量测对布局是否有别：宽、屏幕高、方向任一不同才算。只变窗口高不算：软键盘弹收也会改窗口高
	same : (a : SheetWindow, b : SheetWindow) => boolean
}

const validSize = (value : number) => Number.isFinite(value) && value > 0

export const createSheetWindow = (ctx : SheetContext) : SheetWindowReader => {
	// 即使键盘弹出时没有更新布局，也不能在收起时把同一个尺寸事件再用一次。
	let seenEvent = 0
	// 原生读数仍停在这个尺寸时，延迟复核继续沿用事件尺寸。
	let staleW = -1
	let staleH = -1
	const read = () : SheetWindow => {
		const win = uni.getWindowInfo()
		// 切换窗口时可能短暂上报 0 或缺失尺寸。保留上次有效读数，避免写入无效的布局值。
		const last = ctx.win.value
		let width = validSize(win.windowWidth) ? win.windowWidth : last?.width ?? 1
		let height = validSize(win.windowHeight) ? win.windowHeight : last?.height ?? 1
		const screenW = validSize(win.screenWidth) ? win.screenWidth : last?.screenW ?? width
		const screenH = validSize(win.screenHeight) ? win.screenHeight : last?.screenH ?? height
		let origin = 0
		// #ifndef WEB || MP-WEIXIN
		// App：页面内容区（pageBody）比 getWindowInfo 的读数新——窗口拖动后读数会滞留（台前调度下实证），宽、高都以它为准；
		// 内容区顶在窗口里的位置（原生导航栏之下）也从它取
		const body = ctx.page?.pageBody
		origin = body == null ? 0 : body.top
		if (body != null) {
			if (validSize(body.width)) {
				width = body.width as number
			}
			if (validSize(body.height)) {
				height = body.height as number
			}
		}
		// #endif
		const ev = ctx.formFactor.eventSize
		const event = ctx.formFactor.events.value
		const pending = event !== ctx.keyboardResizeEvent && (event !== seenEvent || (width === staleW && height === staleH))
		seenEvent = event
		if (pending && ev != null && validSize(ev.width) && validSize(ev.height) &&
			(ev.width !== width || (ev.height !== height && ctx.formFactor.keyboardH.value <= 0))) {
			staleW = width
			staleH = height
			width = ev.width
			height = ev.height
		} else {
			staleW = -1
			staleH = -1
		}
		let areaTop = 0
		let areaH = height
		let barBottom = 0
		// #ifndef WEB || MP-WEIXIN
		// App：面板顶让出「状态栏高 − 内容区顶」
		areaTop = Math.max(0, (win.statusBarHeight ?? 0) - origin)
		areaH = Math.max(1, height - areaTop)
		// #endif
		// #ifdef WEB
		// Web 的导航栏与 tabBar 是页内元素：面板顶让出导航栏，可用高度直接取 windowHeight（已不含两者）
		areaTop = Math.max(win.windowTop ?? 0, win.statusBarHeight ?? 0)
		areaH = Math.max(1, height)
		barBottom = win.windowBottom ?? 0
		// #endif
		// #ifdef MP-WEIXIN
		// 小程序：内容区从导航栏下方起算，可用高度直接取 windowHeight
		areaH = Math.max(1, height)
		// #endif
		// 形态按这次量到的窗口重判，宽度用面板实际采用的那一个
		ctx.formFactor.refresh({ windowWidth : width, windowHeight : height })
		return {
			width,
			height,
			screenW,
			screenH,
			orientation : ctx.formFactor.orientation.value,
			origin,
			areaTop,
			areaH,
			barBottom,
			fullH : origin + areaTop + areaH + barBottom
		}
	}

	const same = (a : SheetWindow, b : SheetWindow) : boolean => {
		return a.width === b.width && a.screenW === b.screenW && a.screenH === b.screenH && a.orientation === b.orientation
	}

	return { read, same }
}
