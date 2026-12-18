// 遮罩各职责模块共用的上下文：属性与事件、宿主页、响应式状态、元素引用，以及跨模块读写的普通状态。
// 实例按依赖顺序组装，职责模块共享上下文。
import { ref } from 'vue'
import type { Ref } from 'vue'
import { createMaskMotion } from './core/mask-motion'
// @mio:standard
import type { MaskNative } from './core/mask-native'
import { createMaskNative, supportsMaskStrips } from './core/mask-native'
// @mio:end
import type { MaskMotion } from './core/mask-motion'
import type { MaskPlatform } from './core/mask-platform'

export type MaskProps = {
	visible?: boolean
	transparent?: boolean
	contained?: boolean
	duration?: number
	easing?: 'linear' | 'ease-out'
	coverTabBar?: boolean
}

export type MaskEmit = {
	(e : 'click') : void
}

export type MaskContext = {
	props : MaskProps
	emit : MaskEmit
	// @mio:standard
	// 宿主页：原生条带的几何与 tabBar 避让取自其内容区位置
	page : UniPage | null
	// 当前平台是否有原生遮罩层（创建时取定，之后只读）
	nativeReady : boolean
	// @mio:end
	// ---- 响应式状态 ----
	// 进入动画可在零进度预挂载，结束后销毁并释放触摸
	shown : Ref<boolean>
	// 页面内层的元素引用
	rootEl : Ref<UniElement | null>
	// ---- 跨模块读写的普通状态：只能经 ctx.xxx 读写，不能解构出来 ----
	// 当前进度（0~1）与原生层挂载态：非响应式，逐帧只经写层下发
	progress : number
	// @mio:standard
	nativeOn : boolean
	// 鸿蒙的窗口条带在页面栈更新前先按生命周期避让。
	pageHidden ?: boolean
	// 宿主页隐藏后延后一拍再判是否被盖住的定时器；null=没有
	hideTimer : number | null
	// @mio:end
	// ---- 组装时挂上的模块 ----
	platform : MaskPlatform
	// @mio:standard
	native : MaskNative
	// @mio:end
	motion : MaskMotion
}

export const createMaskContext = (props : MaskProps, emit : MaskEmit, page : UniPage | null, createPlatform : (ctx : MaskContext) => MaskPlatform) : MaskContext => {
	const ctx : MaskContext = {
		props,
		emit,
		// @mio:standard
		page,
		nativeReady: supportsMaskStrips(),
		// @mio:end
		// 进入动画可在零进度预挂载，结束后销毁并释放触摸
		shown : ref<boolean>(props.visible === true),
		rootEl : ref<UniElement | null>(null),
		// 当前进度（0~1）与原生层挂载态：非响应式，逐帧只经写层下发
		progress : props.visible === true ? 1 : 0,
		// @mio:standard
		nativeOn : false,
		hideTimer : null,
		// @mio:end

		get platform() : MaskPlatform { return platform },

		// @mio:standard
		get native() : MaskNative { return native },
		// @mio:end

		get motion() : MaskMotion { return motion }
	}
	const platform = createPlatform(ctx)
	// @mio:standard
	const native = createMaskNative(ctx)
	// @mio:end
	const motion = createMaskMotion(ctx)
	return ctx
}
