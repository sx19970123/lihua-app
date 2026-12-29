// 平台适配器契约：核心只认这张表，platform/ 各平台文件须实现全部成员。
// 平台分叉（第 3 级，因小程序端元素引用无 .style）：小程序的位移与透明度走 :style 载体，App/Web 逐帧位移不进载体、取到元素后 setProperty 直驱
import type { ComputedRef, Ref } from 'vue'
import type { SheetStack } from '@/shared/mio/sheet/stack'
import type { SheetForm, SheetFormProps } from '../form/sheet-form'
import type { SheetWindow } from './sheet-window'
import { TOP_GAP } from '../form/sheet-form'

// 核心交给适配器的句柄
export type SheetHandles = {
	formProps : SheetFormProps
	// 面板顶（页面内容区坐标）
	panelTop : Ref<number>
	// 面板的静止高度（px）
	panelH : Ref<number>
	autoFit : ComputedRef<boolean>
	// 当前形态：面板的水平定位与圆角向它要
	form : ComputedRef<SheetForm>
	// 最近一次量到的窗口；还没量过为 null
	win : Ref<SheetWindow | null>
	// 当前形态在这个平台上用原生曲率；false 时按样式表圆角裁切
	customCorners : ComputedRef<boolean>
	// 面板元素 id（同页多个抽屉互不相同）
	stack : SheetStack | null
	stackIndex : ComputedRef<number>
	stackScale : ComputedRef<number>
	panelScaleY : ComputedRef<number>
	panelOffset : ComputedRef<number>
	panelId : string
}

type SheetPositionStyle = {
	left ?: string
	right ?: string
	borderTopLeftRadius ?: string
	borderTopRightRadius ?: string
	borderBottomLeftRadius ?: string
	borderBottomRightRadius ?: string
}

export type SheetPanelStyle = SheetPositionStyle & {
	zIndex ?: number
	top ?: string
	height ?: string
	bottom ?: string
	maxHeight ?: string
	transform ?: string
}

export type SheetPlatform = {
	// 模板用的样式载体：面板几何（iOS 和安卓附带位移快照，小程序逐帧绑定）
	panelStyle : ComputedRef<SheetPanelStyle>
	// 面板元素引用，供模板绑定；不用模板 ref 的平台为 null
	panelEl : Ref<UniElement | null> | null
	// 写面板位移（px，正值向下）
	move : (y : number) => void
	// 把形态给的面板样式（左右边距、圆角）直接写到元素上：与类名同批更新的内联样式不落到布局上，显示后与几何变化后补写一遍
	place : () => void
	// 面板停在静止位：位移需要落点的平台在此同步
	rest : (y : number) => void
	// 挂载时元素可能还没登记：延后按当前位移重写
	rewriteAfterMount : (rewrite : () => void) => (() => void) | null
}

// 面板样式里与平台无关的部分：几何 + 形态给的水平定位；不用原生曲率时另写四角样式表圆角
export const composePanelStyle = (h : SheetHandles, style : SheetPanelStyle) : SheetPanelStyle => {
	if (h.form.value.peek) {
		// 浮动面板在自身遮罩上方、普通面板的遮罩下方。
		style.zIndex = 998
	} else if (h.stack != null) {
		style.zIndex = 1000 + h.stackIndex.value * 2
	}
	const win = h.win.value
	if (win != null && h.autoFit.value) {
		// 底边由形态决定。内容的实高只供拖动使用，不能作为下一次布局的高度。
		const inset = Math.max(0, win.areaTop + win.areaH - (h.panelTop.value + h.panelH.value))
		style.bottom = (win.barBottom + inset) + 'px'
		style.maxHeight = Math.max(1, win.areaH - inset - TOP_GAP) + 'px'
	} else {
		style.top = h.panelTop.value + 'px'
		style.height = h.panelH.value + 'px'
	}
	if (win != null) {
		const extra = formStyleOf(h)
		for (const key in extra) {
			style[key as keyof SheetPositionStyle] = extra[key as keyof SheetPositionStyle]
		}
	}
	return style
}

// 开合、上提和堆叠共用一次 transform 写入，手势和回弹都不改布局高度。
export const panelTransformOf = (h : SheetHandles, yOffset : number, use2D : boolean = false) : string => {
	const offset = yOffset + h.panelOffset.value
	const transform = use2D ? 'translateY(' + offset + 'px)' : 'translate3d(0, ' + offset + 'px, 0)'
	const scale = h.stackScale.value
	if (h.form.value.centered) return scale === 1 ? transform : transform + ' scale(' + scale + ')'
	const x = scale === 1 ? '' : ' scaleX(' + scale + ')'
	const scaleY = h.panelScaleY.value
	const y = scaleY === 1 ? '' : ' scaleY(' + scaleY + ')'
	return transform + x + y
}

// 形态给的水平定位与圆角：面板样式里由形态决定的部分，写层直接补写时用
export const formStyleOf = (h : SheetHandles) : SheetPositionStyle => {
	const win = h.win.value
	if (win == null) {
		return {}
	}
	const style : SheetPositionStyle = h.form.value.style(win, h.formProps)
	const radii = h.form.value.radii(win, h.formProps)
	if (!h.customCorners.value && radii != null && (radii.top > 0 || radii.bottom > 0)) {
		// 四角分别写长属性，不用 border-radius 的四值简写：拍平引擎的内联简写只有前两个值（顶角）生效，底角落回样式类里的值
		// （模拟器实证：选 32 时顶角 32、底角仍是 16）
		style.borderTopLeftRadius = radii.top + 'px'
		style.borderTopRightRadius = radii.top + 'px'
		style.borderBottomRightRadius = radii.bottom + 'px'
		style.borderBottomLeftRadius = radii.bottom + 'px'
	}
	return style
}
