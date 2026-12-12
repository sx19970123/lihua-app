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
	// 内容区的底部安全区高度（px），与样式变量 --uni-safe-area-inset-bottom 同值
	safeBottom : number
	// 整个窗口的高（px）：页面根之上还有原生导航栏等（origin），居中按它算留白、判宽窗口
	fullH : number
}

export type SheetWindowReader = {
	// 读窗口，并按读到的数刷新形态感知
	read : () => SheetWindow
	// 两份窗口量测对布局是否有别：宽、屏幕高、方向任一不同才算。只变窗口高不算：软键盘弹收也会改窗口高
	same : (a : SheetWindow, b : SheetWindow) => boolean
	// 读到的窗口已被采用：此后再拿事件自带的尺寸兜底，只认比这一刻更新的事件
	accept : () => void
}

export const createSheetWindow = (ctx : SheetContext) : SheetWindowReader => {
	// 上次采用窗口时的事件计数：之后又来过事件、而量到的尺寸与事件对不上，说明 getWindowInfo 与 pageBody 都还没更新
	let seenEvent = 0
	// 采用事件尺寸那一刻数据源的值：数据源还停在这个值上，就继续按事件算，不能被滞留的读数改回去；数据源一动就以数据源为准
	let staleW = -1
	let staleH = -1
	const read = () : SheetWindow => {
		const win = uni.getWindowInfo()
		const screenW = win.screenWidth ?? win.windowWidth
		const screenH = win.screenHeight ?? win.windowHeight
		let width = win.windowWidth
		let height = win.windowHeight
		let origin = 0
		let safeBottom = win.safeAreaInsets.bottom ?? 0
		// #ifndef WEB || MP-WEIXIN
		// App：页面内容区（pageBody）比 getWindowInfo 的读数新——窗口拖动后读数会滞留（台前调度下实证），宽、高都以它为准；
		// 内容区顶在窗口里的位置（原生导航栏之下）也从它取
		const body = ctx.page?.pageBody
		origin = body == null ? 0 : body.top
		safeBottom = ctx.page?.safeAreaInsets.bottom ?? safeBottom
		if (body != null) {
			if (body.width > 0) {
				width = body.width as number
			}
			if (body.height > 0) {
				height = body.height as number
			}
		}
		// #endif
		const srcW = width
		const srcH = height
		// 事件比上次采用的结果新、而与量到的对不上：读数还没更新，按事件自带的尺寸算，记下此刻数据源的值
		const ev = ctx.formFactor.eventSize
		if (ev != null && ctx.formFactor.events.value != seenEvent && (ev.width != width || ev.height != height)) {
			width = ev.width
			height = ev.height
			staleW = srcW
			staleH = srcH
		} else if (ev != null && srcW == staleW && srcH == staleH && (ev.width != srcW || ev.height != srcH)) {
			// 没有新事件、数据源也没动：还在采用上次的事件尺寸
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
			safeBottom,
			fullH : origin + areaTop + areaH + barBottom
		}
	}

	const same = (a : SheetWindow, b : SheetWindow) : boolean => {
		return a.width == b.width && a.screenH == b.screenH && a.orientation == b.orientation
	}

	const accept = () => {
		seenEvent = ctx.formFactor.events.value
	}

	return { read, same, accept }
}
