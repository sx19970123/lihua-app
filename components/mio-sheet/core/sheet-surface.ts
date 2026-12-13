import type { SheetContext } from '../sheet-context'
import { computed } from 'vue'
import type { Slots } from 'vue'
import { normalizeStyleObject } from '@/utils/mio/components/style'
// @mio:standard
import { ref, watch } from 'vue'
import { resolveGlassOptions } from '@/utils/mio/components/glass'
import type { GlassOptions } from '@/utils/mio/components/glass'
import type { MioSheetProps } from '../types'
// #ifdef APP-IOS
import { useMioTheme } from '@/utils/mio/theme'
import { MIO_RADIUS, MIO_SHEET_GLASS_TINT, MIO_SHEET_GLASS_TINT_DARK } from '@/utils/mio/tokens'
import { positiveRadius } from '../form/sheet-form'
import { applyCorner } from '@/uni_modules/mio-native-corner'
// #endif

// root-style 可以是对象，也可以是 CSS 字符串。
const backdropKeys = ['background', 'backgroundColor', 'background-color', 'backgroundImage', 'background-image',
	'backdropFilter', 'backdrop-filter']

// #ifdef APP-ANDROID
export function hasSheetBackdrop(props : MioSheetProps) {
	if (props.rootStyle == null) return false
	const style = normalizeStyleObject(props.rootStyle)
	return backdropKeys.some(key => style[key] != null && style[key] !== '')
}
// #endif

// 默认关闭按钮和自定义右槽共用裁剪策略。
export function createSheetControls(props : MioSheetProps, slots : Slots) {
	const closeButtonGlass : GlassOptions = { enabled: true, interactive: true }
	const closeButtonGlassInteractive = resolveGlassOptions(closeButtonGlass).interactive
	// 右侧插槽可按内容显式选择是否放开裁剪。
	const canOverflow = (hasTitleBar : boolean) => props.allowGlassOverflow
		?? (hasTitleBar && closeButtonGlassInteractive && props.closable === true && !slots.right)
	return { closeButtonGlass, canOverflow }
}
// @mio:end

// 合并面板外观与位移，原生背景独立负责裁剪。
export function createSheetSurface(ctx : SheetContext, slots : Slots, canOverflow : (hasTitleBar : boolean) => boolean) {
	const { props, panelCls, panelId } = ctx
	const { panelStyle } = ctx.platform
	const overflowClass = computed(() => canOverflow(ctx.showHeader.value) ? 'mio-overflow-visible' : '')
	const titleClass = computed(() => slots.title && overflowClass.value
		? overflowClass.value : 'mio-sheet-title-clip')
	const panelOverflowClass = computed(() => {
		if (ctx.form.value.centered) return 'mio-sheet-panel-clip'
		return overflowClass.value || 'mio-sheet-panel-clip'
	})
	const panelVisibilityClass = computed(() => ctx.preparingPeek.value ? ' mio-sheet-panel-preparing' : '')
	// @mio:standard
	// #ifdef APP-IOS
	const glassSurface = computed(() => resolveGlassOptions(props.glass))
	const useNativeBackdrop = computed(() => ctx.customCorners.value && overflowClass.value !== '')
	// #endif
	// @mio:end
	const panelAppearance = computed(() => {
		const style = { ...normalizeStyleObject(props.rootStyle) }
		// App/Web 的逐帧位移直接写入元素，不经过 panelStyle。
		delete style.transform
		// @mio:standard
		// #ifdef APP-IOS
		// 同心圆角卡片把背景放进裁剪层。原生玻璃生效时由系统绘制，不叠加第二层模糊。
		if (props.rootStyle != null && (glassSurface.value.enabled || useNativeBackdrop.value)) {
			const backdrop : Record<string, string | number> = {}
			for (const key of backdropKeys) {
				if (style[key] == null) continue
				if (!glassSurface.value.enabled) backdrop[key] = style[key]
				delete style[key]
			}
			return { style, backdrop }
		}
		// #endif
		// @mio:end
		return { style, backdrop: undefined }
	})
	const resolvedPanelStyle = computed(() => ({
		...panelAppearance.value.style,
		...panelStyle.value,
		...(ctx.preparingPeek.value ? { opacity: 0 } : {})
	}))
	// @mio:standard
	// #ifdef APP-IOS
	const themeStore = useMioTheme()
	const nativeBackdropStyle = computed(() => panelAppearance.value.backdrop)
	const glassPeek = computed(() => ctx.peek.value && glassSurface.value.enabled)
	const glassBackgroundRadii = computed(() => {
		const win = ctx.win.value
		const radii = win == null ? null : ctx.form.value.radii(win, props)
		const top = ctx.customCorners.value ? positiveRadius(props.radius, MIO_RADIUS) : radii?.top ?? MIO_RADIUS
		return { top, bottom: radii?.bottom ?? 0 }
	})
	const nativeBackdropId = panelId + '-native-backdrop'
	const nativeBackdropEl = ref<UniElement | null>(null)

	// 背景层负责同心圆角裁剪，标题栏在背景层之外。
	watch([nativeBackdropEl, ctx.shown, glassBackgroundRadii], () => {
		if (nativeBackdropEl.value == null || !ctx.shown.value || !useNativeBackdrop.value) return
		applyCorner({
			elementId: nativeBackdropId,
			radii: glassBackgroundRadii.value,
			curve: { fit: true },
			clipsToBounds: true
		})
	}, { flush: 'post' })

	const glassPeekShadowStyle = computed(() => ({
		borderTopLeftRadius: glassBackgroundRadii.value.top + 'px',
		borderTopRightRadius: glassBackgroundRadii.value.top + 'px'
	}))
	const glassBackgroundStyle = computed(() => {
		const { top, bottom } = glassBackgroundRadii.value
		return {
			borderTopLeftRadius: top + 'px',
			borderTopRightRadius: top + 'px',
			borderBottomLeftRadius: bottom + 'px',
			borderBottomRightRadius: bottom + 'px'
		}
	})
	const surfacePanelCls = computed(() => panelCls.value
		+ (glassSurface.value.enabled || useNativeBackdrop.value ? ' mio-sheet-panel-transparent' : '')
		+ (ctx.peek.value && ctx.peekShadowVisible.value && !glassSurface.value.enabled ? ' mio-sheet-panel-float-shadow' : '')
		+ ' ' + (glassPeek.value ? 'mio-overflow-visible' : panelOverflowClass.value) + panelVisibilityClass.value)
	const glassTint = computed(() => glassSurface.value.tintColor
		?? (themeStore.isDark ? MIO_SHEET_GLASS_TINT_DARK : MIO_SHEET_GLASS_TINT))
	return {
		overflowClass, titleClass, resolvedPanelStyle, surfacePanelCls,
		glassSurface, glassPeek, glassPeekShadowStyle, glassBackgroundStyle,
		useNativeBackdrop, nativeBackdropId, nativeBackdropEl, nativeBackdropStyle, glassTint
	}
	// #endif
	// #ifndef APP-IOS
	// @mio:end
	const surfacePanelCls = computed(() => panelCls.value
		+ (ctx.peek.value && ctx.peekShadowVisible.value ? ' mio-sheet-panel-float-shadow' : '')
		+ ' ' + panelOverflowClass.value + panelVisibilityClass.value)
	return { overflowClass, titleClass, resolvedPanelStyle, surfacePanelCls }
	// @mio:standard
	// #endif
	// @mio:end
}
