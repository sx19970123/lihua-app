import { liftShadowOpacity } from '@/shared/mio/popover/hold'
import { computed } from 'vue'
import type { Ref } from 'vue'
import type { MenuPanelGeometry } from '@/shared/mio/popover/menu'
import type { Box, Placement } from './popover-layout'
import { clamp } from './popover-layout'
import type { PreviewPlacement } from './preview-layout'
import type { LiftFrame } from './popover-motion'

export type PreviewPlan = PreviewPlacement & {
	source: Box
	returnOffset?: { x: number, y: number, lift: number }
}
export type PanelPlan = Placement | PreviewPlan

/** 只在起终点选择弹出方向和预留空间，避免展开途中突然换边或把屏底卡片顶上去。 */
export function interpolatePanel(from: PanelPlan, to: PanelPlan, progress: number, contentHeight: number): PanelPlan {
	// 普通面板先贴着内容增高，到达边界后复用同一个定位结果。收短时反向经过同一边界。
	if (!('preview' in to) && (from.scrollable || to.scrollable)) {
		const limit = to.height >= from.height ? to : from
		if (limit.scrollable && contentHeight - limit.height > 0.5) return limit
		if (to.height !== from.height) progress = clamp((contentHeight - from.height) / (to.height - from.height), 0, 1)
	}
	const mix = (a: number, b: number) => a + (b - a) * progress
	const height = mix(from.height, to.height)
	const frame: Placement = {
		left: mix(from.left, to.left), top: mix(from.top, to.top),
		width: mix(from.width, to.width), height,
		originX: mix(from.originX, to.originX), originY: mix(from.originY, to.originY),
		scrollable: contentHeight - height > 0.5
	}
	if (!('preview' in from && 'preview' in to)) return frame
	const a = from.preview
	const b = to.preview
	return { ...frame, source: from.source, preview: {
		left: mix(a.left, b.left), top: mix(a.top, b.top),
		width: mix(a.width, b.width), height: mix(a.height, b.height)
	} }
}

/** 面板移位时让旧手势失效。仅底边伸展时仍能轻点已露出的行。 */
export function menuGeometry(plan: Readonly<Ref<Placement | null | undefined>>) {
	return computed<MenuPanelGeometry | null>(previous => {
		const current = plan.value
		if (current == null) return null
		if (previous != null && previous.scrollable === current.scrollable && previous.left === current.left
			&& previous.top === current.top && previous.width === current.width) return previous
		return current
	})
}

/** 预览和菜单占据同一个定位框，两个子项由 Flex 排列。 */
export function panelStyles(panel: PanelPlan | null): {
	group: string, frame: string, preview?: string, copy?: string
} {
	if (panel == null) return { group: 'left:0px;top:0px;width:100%;height:100%', frame: 'width:100%;height:100%' }
	const origin = 'transform-origin:' + panel.originX + 'px ' + panel.originY + 'px;'
	if (!('preview' in panel)) return {
		group: position(panel) + size(panel), frame: origin + 'width:100%;height:100%'
	}
	const { preview, source } = panel
	const left = Math.min(panel.left, preview.left)
	const width = Math.max(panel.left + panel.width, preview.left + preview.width) - left
	const height = panel.top + panel.height - preview.top
	const align = (box: Box) => 'margin-left:' + (box.left - left) + 'px;'
	return {
		group: position({ left, top: preview.top }) + size({ width, height }) + 'flex-direction:column;justify-content:space-between;',
		frame: size(panel) + origin + align(panel),
		preview: size(preview) + align(preview),
		copy: size(source)
	}
}

/** 定位框的页面内坐标。 */
function position(rect: Pick<Box, 'left' | 'top'>) {
	return 'left:' + rect.left + 'px;top:' + rect.top + 'px;'
}

/** 预览的内部尺寸始终与原卡一致，缩放不触发文字重新换行。 */
function size(rect: Pick<Box, 'width' | 'height'>) {
	return 'width:' + rect.width + 'px;height:' + rect.height + 'px;'
}

export type PreviewTransform = { copy: string, offsetY: number, shadowOpacity: number }

/** 原卡和副本都绕自身中心缩放。平移只负责把中心从原卡送到预览位置。 */
export function previewTransform(plan: PreviewPlan, frame: LiftFrame, pressedScale: number): PreviewTransform {
	const { preview, source } = plan
	const squeeze = (1 - pressedScale) * frame.press
	const scale = 1 + (preview.width / source.width - 1) * frame.lift - squeeze
	let x = (source.left - preview.left) * (1 - frame.lift) + (preview.width - source.width) * frame.lift / 2
	let y = (source.top - preview.top) * (1 - frame.lift) + (preview.height - source.height) * frame.lift / 2
	// 原卡在列表中换了位置时，只用剩余动画修正终点，避免异步量测返回的那一帧跳动。
	const offset = plan.returnOffset
	if (offset != null) {
		const progress = Math.max(0, 1 - frame.lift / offset.lift)
		x += offset.x * progress
		y += offset.y * progress
	}
	// 屏底卡片尚未抬到目标位置时，让菜单随副本底边移动，退场也共用同一条轨迹。
	return {
		shadowOpacity: Math.min(1, frame.lift + frame.press * liftShadowOpacity(pressedScale)),
		copy: 'translate(' + x + 'px, ' + y + 'px) scale(' + scale + ')',
		offsetY: frame.lift === 1 ? 0 : Math.max(0, y + source.height * (1 + scale) / 2 - preview.height)
	}
}

/** 同位置刷新不重复提交样式，原卡移动但预览位置未变时仍更新回程终点。 */
export function samePlan(prev: PanelPlan | null, next: PanelPlan) {
	if (prev == null || !sameBox(prev, next) || prev.originX !== next.originX ||
		prev.originY !== next.originY || prev.scrollable !== next.scrollable || prev.maxScale !== next.maxScale) return false
	if (!('preview' in prev)) return !('preview' in next)
	return 'preview' in next && sameBox(prev.preview, next.preview) && sameBox(prev.source, next.source)
}

/** 比较已验证的布局矩形。 */
export function sameBox(a: Box, b: Box) {
	return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}
