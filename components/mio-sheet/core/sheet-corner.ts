// 第 3 级适配。安卓使用连续曲率底色层，iOS 通过宿主视图配置圆角。
import { computed, nextTick, watch } from 'vue'
import type { ComputedRef } from 'vue'
// #ifdef APP-IOS
import { ref } from 'vue'
import type { Ref } from 'vue'
import { positiveRadius } from '@/shared/mio/sheet/form/sheet-form'
import { MIO_RADIUS } from '@/utils/mio/tokens'
// #endif
import type { SheetContext } from '@/shared/mio/sheet/sheet-context'
import type { SheetCornerShape } from '@/shared/mio/sheet/form/sheet-form'
// #ifdef APP-IOS || APP-ANDROID
import { hasNativeCorner, applyCorner, clearCorner } from '@/uni_modules/mio-native-corner'
import type { ApplyCornerOptions } from '@/uni_modules/mio-native-corner'
// #endif
// #ifdef APP-ANDROID
import { useMioTheme } from '@/utils/mio/theme'
import { MIO_EMPHASIS_BG, MIO_EMPHASIS_BG_DARK } from '@/utils/mio/tokens'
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
	// 面板允许溢出时，标题栏和正文分别控制裁剪。
	headerStyle : ComputedRef<SheetClipStyle>
	mainStyle : ComputedRef<SheetClipStyle>
	// #ifdef APP-IOS
	mainId : string
	mainEl : Ref<UniElement | null>
	// #endif
	// 摘掉本组件设的曲率
	clear : () => void
}

// 没有原生插件或当前系统不支持时使用样式表圆角。
export function supportsSheetCorner() : boolean {
	// #ifdef APP-IOS || APP-ANDROID
	try {
		return hasNativeCorner()
	} catch {
		return false
	}
	// #endif
	// #ifndef APP-IOS || APP-ANDROID
	return false
	// #endif
}

// 维护面板的原生底色和内容裁剪。
export const createSheetCorner = (ctx : SheetContext, allowGlassOverflow : () => boolean) : SheetCorner => {
	// 标题栏允许溢出时，面板本身不裁剪。没有原生底角时让正文沿用卡片的样式表半径。
	const bottomClip = computed<SheetClipStyle>(() => {
		const win = ctx.win.value
		if (win == null || !allowGlassOverflow() || ctx.form.value.centered) return {}
		const radii = ctx.form.value.radii(win, ctx.formProps)
		if (radii == null || radii.bottom <= 0) return {}
		const bottom = radii.bottom + 'px'
		return { overflow : 'hidden', borderBottomLeftRadius : bottom, borderBottomRightRadius : bottom }
	})
	// #ifdef APP-ANDROID
	const themeStore = useMioTheme()
	// 当前形态的原生曲率形状；不用原生的形态为 null
	const shape = computed<SheetCornerShape | null>(() => {
		if (!ctx.customCorners.value) return null
		const win = ctx.win.value
		return win == null ? null : ctx.form.value.corner(win, ctx.formProps)
	})
	const need = computed<boolean>(() => shape.value != null)
	const hostId = ctx.layerId
	let applied = false
	let disposed = false
	let retryTimer : number | null = null

	// 旧的重试不跨越隐藏、形态切换或卸载。
	const cancelRetry = () => {
		if (retryTimer != null) clearTimeout(retryTimer)
		retryTimer = null
	}
	// 原生底色跟随当前几何与主题。
	const apply = (s : SheetCornerShape) : boolean => {
		const options : ApplyCornerOptions = {
			elementId : hostId,
			width : s.width,
			height : ctx.panelH.value,
			radii : { top: s.top, bottom: s.bottom },
			backgroundColor : themeStore.isDark ? MIO_EMPHASIS_BG_DARK : MIO_EMPHASIS_BG
		}
		try {
			return applyCorner(options)
		} catch {
			return false
		}
	}
	// 元素登记晚于挂载时短暂重试，失败后整轮显示改用普通底色。
	const fit = (tries : number = 0) => {
		cancelRetry()
		const current = shape.value
		if (disposed || current == null || !ctx.shown.value || ctx.pageHidden.value) return
		if (apply(current)) {
			applied = true
		} else if (tries < 3) {
			retryTimer = setTimeout(() => fit(tries + 1), 32)
		} else {
			ctx.cornerFailed.value = true
		}
	}
	// 撤销已设置的原生底色。
	const release = () => {
		cancelRetry()
		if (!applied) return
		applied = false
		clearCorner(hostId)
	}
	// 卸载时禁止待执行的回调重新绑定视图。
	const clear = () => {
		disposed = true
		release()
	}
	watch(need, (enabled) => {
		if (!enabled) release()
	})
	watch(ctx.shown, (shown) => {
		if (!shown) {
			cancelRetry()
			ctx.cornerFailed.value = false
		}
	})
	watch([shape, ctx.panelTop, ctx.panelH, ctx.shown, ctx.pageHidden, () => themeStore.isDark], () => {
		if (ctx.pageHidden.value || !ctx.shown.value || !need.value) cancelRetry()
		else nextTick(() => fit())
	})
	// 内容沿原生底色的上下圆角裁剪。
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
		if (!need.value) return bottomClip.value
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
		onLayerInit : () => fit(),
		headerStyle,
		mainStyle,
		clear
	}
	// #endif
	// #ifndef APP-ANDROID
	// 摘掉本组件设的圆角：面板卸载时原生视图随之销毁，没有要摘的；iOS 尤其不能写空
	const clear = () => {}
	// #ifdef APP-IOS
	// 顶角半径：传了 radius 用传的，否则主圆角
	const topRadius = computed<number>(() => positiveRadius(ctx.formProps.radius, MIO_RADIUS))
	// 给面板写过原生圆角：之后离开原生形态时要把样式表圆角写回
	let applied = false
	watch([ctx.shown, ctx.customCorners, topRadius, ctx.platform.panelEl!, allowGlassOverflow], () => {
		// 隐藏着不动：面板不显示，下次显示时再按当时的形态定
		if (!ctx.shown.value) {
			return
		}
		if (ctx.customCorners.value) {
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
			const radii = win == null ? null : ctx.form.value.radii(win, ctx.formProps)
			applyCorner({
				elementId : ctx.panelId,
				radii : radii ?? { top : MIO_RADIUS, bottom : 0 },
				clipsToBounds : ctx.form.value.centered || !allowGlassOverflow()
			})
		}
	}, { flush : 'post' })

	// 标题栏允许溢出时，正文与背景共用同心底角。正文上沿紧贴标题栏，保持直角。
	const mainId = ctx.panelId + '-main'
	const mainEl = ref<UniElement | null>(null)
	const clipMain = computed(() => ctx.customCorners.value && allowGlassOverflow())
	const mainFallback = ref(false)
	let mainApplied = false
	watch([mainEl, ctx.shown, clipMain], (_, __, onCleanup) => {
		mainFallback.value = false
		if (mainEl.value == null || !ctx.shown.value) return
		if (!clipMain.value) {
			// 正文常驻，切回普通抽屉或由面板统一裁剪时要撤掉之前的底角。
			if (mainApplied) clearCorner(mainId)
			mainApplied = false
			return
		}
		const fitMain = () => {
			mainApplied = applyCorner({
				elementId : mainId,
				radii : { top : 0, bottom : 0 },
				curve : { fit : true },
				clipsToBounds : true
			})
		}
		fitMain()
		if (!mainApplied) {
			// 首次挂载时原生视图可能晚于模板 ref 就绪，再试一次才回退到样式表。
			const timer = setTimeout(() => {
				fitMain()
				mainFallback.value = !mainApplied
			}, 32)
			onCleanup(() => clearTimeout(timer))
		}
	}, { flush : 'post' })

	const mainStyle = computed<SheetClipStyle>(() => {
		// 样式表圆角和 UIKit 共用 cornerConfiguration，原生生效时不能再写固定半径。
		if (clipMain.value && !mainFallback.value) return { overflow : 'hidden' }
		return bottomClip.value
	})
	// #endif
	return {
		layer : computed<boolean>(() => false),
		layerKey : computed<string>(() => ''),
		onLayerInit : () => {},
		headerStyle : computed<SheetClipStyle>(() => ({})),
		// #ifdef APP-IOS
		mainId,
		mainEl,
		mainStyle,
		// #endif
		// #ifndef APP-IOS
		mainStyle : bottomClip,
		// #endif
		clear
	}
	// #endif
}
