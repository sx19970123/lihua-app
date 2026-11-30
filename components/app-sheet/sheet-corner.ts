// 曲率接入（App）：手机卡片四角的原生连续曲率（居中卡片圆角小，只用样式表圆角，不经过这里）。
// iOS 给面板的原生视图设连续曲率遮罩，底色、细线与内容一起被裁；
// 安卓把面板里的底色层（native-view）绑成自绘连续曲率底色的原生 View，垫在内容下面、面板自身背景透明。
// 其余端与形态没有原生曲率，各成员为空实现
import { computed, nextTick, watch } from 'vue'
import type { ComputedRef } from 'vue'
import type { SheetContext } from './sheet-context'
import type { SheetCornerShape } from './form/sheet-form'
// #ifdef APP-IOS || APP-ANDROID
import { applyCorner, clearCorner } from '@/uni_modules/lihua-corner'
import { ApplyCornerOptions } from '@/uni_modules/lihua-corner'
import { useThemeStore } from '@/stores/theme'
// #endif
// #ifdef APP-ANDROID
import { STD_EMPHASIS_BG, STD_EMPHASIS_BG_DARK } from '@/utils/tokens-std'
// #endif
// #ifdef APP-IOS || APP-ANDROID
import { onPageShow } from '@dcloudio/uni-app'
// #endif

export type SheetCorner = {
	// 是否渲染底色层（安卓）
	layer : ComputedRef<boolean>
	// 底色层的重建键（安卓）：半径或底色一变就换一个元素，让它重新走一遍 init 绑定
	layerKey : ComputedRef<string>
	// 底色层初始化（安卓）：随面板一起实例化，而不是等面板显示后才插进来
	onLayerInit : () => void
	// 标题行与内容区的样式（安卓）：面板自身不裁圆弧，两处按圆弧裁到圆弧，收掉探进角的少量内容
	headerStyle : ComputedRef<any>
	mainStyle : ComputedRef<any>
	// 按面板当前几何设曲率；元素还没就绪时稍后重试
	fit : () => void
	// 摘掉本组件设的曲率
	clear : () => void
}

export const createSheetCorner = (ctx : SheetContext) : SheetCorner => {
	// #ifdef APP-IOS || APP-ANDROID
	const themeStore = useThemeStore()
	// 当前形态的原生曲率形状；不用原生的形态为 null
	const shape = computed<SheetCornerShape | null>(() => {
		const win = ctx.layout.win.value
		return win == null ? null : ctx.form.value.corner(win, ctx.props)
	})
	const need = computed<boolean>(() => shape.value != null)
	// #ifdef APP-IOS
	// 设曲率的元素：面板自己
	const hostId = ctx.panelId
	// #endif
	// #ifdef APP-ANDROID
	// 设曲率的元素：底色层
	const hostId = ctx.layerId
	// #endif
	// 组参数并交给插件：高=可见高度+延长段
	const apply = () : boolean => {
		const s = shape.value
		if (s == null) {
			return false
		}
		const options : ApplyCornerOptions = {
			elementId : hostId,
			width : s.width,
			height : ctx.panelH.value + ctx.reserve.value,
			radii : { top: s.top, bottom: s.bottom }
		}
		// #ifdef APP-ANDROID
		// 底色层的填色随主题
		options.backgroundColor = themeStore.isDark ? STD_EMPHASIS_BG_DARK : STD_EMPHASIS_BG
		// #endif
		return applyCorner(options)
	}
	// 按面板当前几何设曲率；面板未显示或不适用时不设。元素还没就绪时稍后重试，最多三次
	const fit = (tries : number = 0) => {
		if (!need.value || !ctx.shown.value) {
			return
		}
		if (!apply() && tries < 3) {
			setTimeout(() => {
				fit(tries + 1)
			}, 32)
		}
	}
	// 几何、形状、显示状态或主题变化后重设
	watch([shape, ctx.panelTop, ctx.panelH, ctx.reserve, ctx.shown, () : boolean => themeStore.isDark], () => {
		nextTick(() => {
			fit()
		})
	})
	// 回到页面（含 App 切后台再回来）后重设曲率：当场设一次，下一拍再补一次
	onPageShow(() => {
		fit()
		nextTick(() => {
			fit()
		})
	})
	// #ifdef APP-ANDROID
	const clipStyle = (radius : string) : any => {
		return { borderRadius: radius, overflow: 'hidden' }
	}
	const headerStyle = computed<any>(() => {
		if (!need.value) {
			return {}
		}
		const t = shape.value!.top
		return clipStyle(t + 'px ' + t + 'px 0 0')
	})
	const mainStyle = computed<any>(() => {
		if (!need.value) {
			return {}
		}
		const b = shape.value!.bottom
		return clipStyle('0 0 ' + b + 'px ' + b + 'px')
	})
	const layerKey = computed<string>(() => {
		const s = shape.value
		const t = s == null ? 0 : s.top
		const b = s == null ? 0 : s.bottom
		return t + '-' + b + '-' + (themeStore.isDark ? 'd' : 'l')
	})
	return {
		layer : need,
		layerKey,
		onLayerInit : () => {
			apply()
		},
		headerStyle,
		mainStyle,
		fit,
		clear : () => {
			if (need.value) {
				clearCorner(ctx.panelId)
			}
		}
	}
	// #endif
	// #ifdef APP-IOS
	return {
		layer : computed<boolean>(() => false),
		layerKey : computed<string>(() => ''),
		onLayerInit : () => {},
		// 标题行与内容区不额外裁切：四角由遮罩整体裁
		headerStyle : computed<any>(() => ({})),
		mainStyle : computed<any>(() => ({})),
		fit,
		clear : () => {
			if (need.value) {
				clearCorner(ctx.panelId)
			}
		}
	}
	// #endif
	// #endif
	// #ifndef APP-IOS || APP-ANDROID
	return {
		layer : computed<boolean>(() => false),
		layerKey : computed<string>(() => ''),
		onLayerInit : () => {},
		headerStyle : computed<any>(() => ({})),
		mainStyle : computed<any>(() => ({})),
		fit : () => {},
		clear : () => {}
	}
	// #endif
}
