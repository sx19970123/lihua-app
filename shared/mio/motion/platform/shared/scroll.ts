type Offset = { scrollLeft?: number, scrollTop?: number }

// #ifdef MP-WEIXIN
// 微信使用对象参数，通用 UniElement 声明只列出 App 的双参数重载。
type ScrollOptions = { left?: number, top?: number, animated: boolean }
type WeixinScrollView = UniElement & { scrollTo(options: ScrollOptions): void }
// #endif

/** 微信的滚动属性是异步量测的快照，首次量测完成之前也能提交定位。 */
export function supportsScroll(target: UniElement, key: 'scrollLeft' | 'scrollTop') {
	// #ifdef MP-WEIXIN
	return target.tagName === 'SCROLL-VIEW' && !!target.getAttribute?.('id') && typeof target.scrollTo === 'function'
	// #endif
	// #ifndef MP-WEIXIN
	// #ifdef APP
	// 普通 view 的读数也是 0，写入却不会滚动。
	const tag = target.tagName?.toUpperCase()
	if (tag && tag !== 'SCROLL-VIEW' && tag !== 'LIST-VIEW' && !(tag === 'WATERFLOW' && key === 'scrollTop')) return false
	// #endif
	return Number.isFinite(target[key])
	// #endif
}

/** 只提交变化的轴。比较的是指令，避免另一条轨道刷新时把手动滚动或惯性拉回旧位置。 */
export function writeScroll(target: UniElement, frame: Offset, previous?: Offset) {
	const x = frame.scrollLeft !== previous?.scrollLeft ? frame.scrollLeft : undefined
	const y = frame.scrollTop !== previous?.scrollTop ? frame.scrollTop : undefined
	if (x === undefined && y === undefined) return
	// #ifdef MP-WEIXIN
	const view = target as WeixinScrollView
	const options: ScrollOptions = { animated: false }
	if (x !== undefined) options.left = x
	if (y !== undefined) options.top = y
	view.scrollTo(options)
	// #endif
	// #ifndef MP-WEIXIN
	if (x !== undefined) target.scrollLeft = x
	if (y !== undefined) target.scrollTop = y
	// #endif
}
