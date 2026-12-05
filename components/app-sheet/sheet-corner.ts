// 圆角接入（App）：只有贴底卡片的原生形态经过这里，其余形态与端都只用样式表圆角。
// iOS 26+ 给面板自己的视图配 UIKit 圆角：顶角固定，两个底角与容器（窗口）同心、随窗口贴边独立变化；
// 安卓把面板里的底色层（native-view）绑成自绘连续曲率底色的原生 View，垫在内容下面、面板自身背景透明。
// iOS 有一条纪律：原生圆角不能「摘」成空——引擎也是经 cornerConfiguration 实现样式表圆角的，它缓存的值没变就不会重写，
// 写空等于把样式表圆角冲成直角（模拟器实证）；离开原生形态时按当前形态的样式表圆角原样写回
import { computed, nextTick, watch } from 'vue'
import type { ComputedRef } from 'vue'
// #ifdef APP-IOS
import { positiveRadius } from './form/sheet-form'
import { STD_RADIUS } from '@/utils/tokens-std'
// #endif
import type { SheetContext } from './sheet-context'
import type { SheetCornerShape } from './form/sheet-form'
// #ifdef APP-IOS || APP-ANDROID
import { applyCorner, clearCorner } from '@/uni_modules/lihua-corner'
import { ApplyCornerOptions } from '@/uni_modules/lihua-corner'
// #endif
// #ifdef APP-ANDROID
import { useThemeStore } from '@/stores/theme'
import { STD_EMPHASIS_BG, STD_EMPHASIS_BG_DARK } from '@/utils/tokens-std'
// #endif
// #ifdef APP-ANDROID
import { onPageShow } from '@dcloudio/uni-app'
// #endif

type SheetClipStyle = {
	borderRadius ?: string
	borderBottomLeftRadius ?: string
	borderBottomRightRadius ?: string
	overflow ?: string
}

export type SheetCorner = {
	// 是否渲染底色层（安卓）
	layer : ComputedRef<boolean>
	// 底色层的重建键（安卓）：半径或底色一变就换一个元素，让它重新走一遍 init 绑定
	layerKey : ComputedRef<string>
	// 底色层初始化（安卓）：随面板一起实例化，而不是等面板显示后才插进来
	onLayerInit : () => void
	// 标题行与内容区的样式（安卓）：面板自身不裁圆弧，两处按圆弧裁到圆弧，收掉探进角的少量内容
	headerStyle : ComputedRef<SheetClipStyle>
	mainStyle : ComputedRef<SheetClipStyle>
	// 按面板当前几何设曲率；元素还没就绪时稍后重试
	fit : () => void
	// 摘掉本组件设的曲率
	clear : () => void
}

export const createSheetCorner = (ctx : SheetContext, allowGlassOverflow : () => boolean) : SheetCorner => {
	// #ifdef APP-ANDROID
	const themeStore = useThemeStore()
	// 当前形态的原生曲率形状；不用原生的形态为 null
	const shape = computed<SheetCornerShape | null>(() => {
		if (!ctx.usesNative.value) return null
		const win = ctx.layout.win.value
		return win == null ? null : ctx.form.value.corner(win, ctx.props)
	})
	const need = computed<boolean>(() => shape.value != null)
	const hostId = ctx.layerId
	let applied = false
	// 组参数并交给插件：高=面板高度
	const apply = () : boolean => {
		const s = shape.value
		if (s == null) {
			return false
		}
		const options : ApplyCornerOptions = {
			elementId : hostId,
			width : s.width,
			height : ctx.panelH.value,
			radii : { top: s.top, bottom: s.bottom }
		}
		// #ifdef APP-ANDROID
		// 底色层的填色随主题
		options.backgroundColor = themeStore.isDark ? STD_EMPHASIS_BG_DARK : STD_EMPHASIS_BG
		// #endif
		const ok = applyCorner(options)
		if (ok) {
			applied = true
		}
		return ok
	}
	// 摘掉本组件设的曲率
	const clear = () => {
		if (applied) {
			applied = false
			clearCorner(hostId)
		}
	}
	// 形态不再用原生曲率：当场摘掉；设过的话下一拍再补摘一次（元素可能还没就绪；补的时候形态仍不用原生才摘）
	watch(need, (v : boolean, old : boolean) => {
		if (!v && old) {
			const had = applied
			clear()
			if (had) {
				nextTick(() => {
					if (!need.value) {
						clearCorner(hostId)
					}
				})
			}
		}
	})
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
	watch([shape, ctx.panelTop, ctx.panelH, ctx.shown, () : boolean => themeStore.isDark], () => {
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
	const clipStyle = (radius : string) : SheetClipStyle => {
		return { borderRadius: radius, overflow: 'hidden' }
	}
	const headerStyle = computed<SheetClipStyle>(() => {
		if (!need.value) {
			return {}
		}
		const t = shape.value!.top
		return allowGlassOverflow() ? {} : clipStyle(t + 'px ' + t + 'px 0 0')
	})
	const mainStyle = computed<SheetClipStyle>(() => {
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
		clear
	}
	// #endif
	// #ifndef APP-ANDROID
	// 摘掉本组件设的圆角：面板卸载时原生视图随之销毁，没有要摘的；iOS 尤其不能写空（见文件头）
	const clear = () => {}
	// #ifdef APP-IOS
	// 顶角半径：传了 radius 用传的，否则主圆角
	const topRadius = computed<number>(() => positiveRadius(ctx.props.radius, STD_RADIUS))
	// 给面板写过原生圆角：之后离开原生形态时要把样式表圆角写回
	let applied = false
	watch([ctx.shown, ctx.usesNative, topRadius, ctx.platform.panelEl!, allowGlassOverflow], () => {
		// 隐藏着不动：面板不显示，下次显示时再按当时的形态定
		if (!ctx.shown.value) {
			return
		}
		if (ctx.usesNative.value) {
			// 贴底卡片：顶角固定，两个底角各自与容器同心
			applied = applyCorner({
				elementId : ctx.panelId,
				radii : { top : topRadius.value, bottom : 0 },
				curve : { fit : true },
				clipsToBounds : !allowGlassOverflow()
			})
		} else if (applied) {
			// 从原生形态切到样式表形态（如窗口拖宽变居中）：按当前形态的样式表圆角把四角原样写回。
			// 满宽贴底形态没有自己的圆角，样式表给的是主圆角 + 直底角
			applied = false
			const win = ctx.win.value
			const radii = win == null ? null : ctx.form.value.radii(win, ctx.props)
			applyCorner({
				elementId : ctx.panelId,
				radii : radii ?? { top : STD_RADIUS, bottom : 0 },
				clipsToBounds : ctx.form.value.centered || !allowGlassOverflow()
			})
		}
	}, { flush : 'post' })

	// 标题栏允许溢出时，正文仍沿底角裁剪。
	const mainStyle = computed<SheetClipStyle>(() => {
		const win = ctx.win.value
		if (!ctx.usesNative.value || !allowGlassOverflow() || win == null) return {}
		const radii = ctx.form.value.radii(win, ctx.props)
		const bottom = (radii?.bottom ?? 0) + 'px'
		return { overflow : 'hidden', borderBottomLeftRadius : bottom, borderBottomRightRadius : bottom }
	})
	// #endif
	return {
		layer : computed<boolean>(() => false),
		layerKey : computed<string>(() => ''),
		onLayerInit : () => {},
		headerStyle : computed<SheetClipStyle>(() => ({})),
		// #ifdef APP-IOS
		mainStyle,
		// #endif
		// #ifndef APP-IOS
		mainStyle : computed<SheetClipStyle>(() => ({})),
		// #endif
		fit : () => {},
		clear
	}
	// #endif
}
