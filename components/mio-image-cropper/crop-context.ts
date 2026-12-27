import { computed, shallowRef } from 'vue'
import { MIO_GAP_XL } from '@/utils/mio/tokens'
import type { CropOption } from './core/crop-options'
import { cover, fitFrame, midpoint, orientedSize, sameEdit } from './core/geometry'
import type { CropEdit, CropRect, Grip, Size } from './core/geometry'
import { matchesGesture, moveGesture, startGesture } from './core/gesture'
import type { CropGesture } from './core/gesture'

/** 管理裁剪状态，供预览、手势和导出共用。 */
export function createCropContext() {
	// 坐标和构图整份替换，手势起点与复原目标保留各自的快照。
	const image = shallowRef<Size | null>(null)
	const stage = shallowRef<CropRect>({ x: 0, y: 0, width: 0, height: 0 })
	const edit = shallowRef<CropEdit | null>(null)
	const baseline = shallowRef<CropEdit | null>(null)
	let gesture: CropGesture | null = null

	/** 裁剪框左右各留的空白：连同拖动点的触摸区，一起让开屏幕边缘的系统返回手势。 */
	const insetX = 40
	/** 裁剪框上下各留的空白，给拖动点留出触摸区。 */
	const insetY = MIO_GAP_XL

	/** 裁剪框可占据的范围，四周留出拖动点的触摸空间；小舞台按四分之一收缩留白。 */
	const area = computed<CropRect>(() => {
		const x = Math.min(insetX, stage.value.width / 4)
		const y = Math.min(insetY, stage.value.height / 4)
		return { x, y, width: stage.value.width - x * 2, height: stage.value.height - y * 2 }
	})

	/** 根据画面状态决定是否显示复原。 */
	const changed = computed(() => edit.value != null && baseline.value != null && !sameEdit(edit.value, baseline.value))

	/** 获取当前方向下的宽高比，自由格式用 0 表示。 */
	function ratioOf(option: CropOption, source: Size, turns: number): number {
		if (option.id !== 'original') return option.aspect
		const size = orientedSize(source, turns)
		return size.width / size.height
	}

	/** 将图片恢复到初始方向，并生成初始裁剪框。 */
	function initialize(option: CropOption) {
		const source = image.value
		if (source == null || area.value.width <= 0 || area.value.height <= 0) return
		const ratio = ratioOf(option, source, 0) || source.width / source.height
		const frame = fitFrame(area.value, ratio)
		const initial = cover({ frame, center: midpoint(frame), scale: 0, turns: 0, flipped: false, ratio: option.id }, source)
		baseline.value = initial
		edit.value = initial
		gesture = null
	}

	/** 清空当前图片和手势，等待新源图加载。 */
	function clear() {
		image.value = null
		edit.value = null
		baseline.value = null
		gesture = null
	}

	/** 恢复初始构图和工具状态。 */
	function reset() {
		gesture = null
		edit.value = baseline.value
	}

	/** 切换构图比例时将原裁剪中心对应的内容移到新框中心。 */
	function select(option: CropOption) {
		const current = edit.value
		const source = image.value
		if (current == null || source == null) return
		const ratio = ratioOf(option, source, current.turns)
		if (current.ratio === option.id && (ratio === 0 || Math.abs(current.frame.width / current.frame.height / ratio - 1) < 0.000001)) return
		const frame = ratio > 0 ? fitFrame(area.value, ratio) : current.frame
		const oldCenter = midpoint(current.frame)
		const newCenter = midpoint(frame)
		gesture = null
		edit.value = cover({
			...current, frame, ratio: option.id,
			center: { x: current.center.x + newCenter.x - oldCenter.x, y: current.center.y + newCenter.y - oldCenter.y }
		}, source)
	}

	/** 围绕裁剪框中心顺时针旋转，并同步原始比例的方向。 */
	function rotate(option: CropOption) {
		const current = edit.value
		const source = image.value
		if (current == null || source == null) return
		const turns = (current.turns + (current.flipped ? 3 : 1)) % 4
		const swapFrame = option.id === 'original' || option.id === 'free'
		const frame = swapFrame ? fitFrame(area.value, current.frame.height / current.frame.width) : current.frame
		const factor = swapFrame ? frame.width / current.frame.height : 1
		const oldCenter = midpoint(current.frame)
		const newCenter = midpoint(frame)
		gesture = null
		edit.value = cover({
			...current, frame, turns, scale: current.scale * factor,
			center: { x: newCenter.x - (current.center.y - oldCenter.y) * factor, y: newCenter.y + (current.center.x - oldCenter.x) * factor }
		}, source)
	}

	/** 围绕裁剪框中心进行屏幕水平方向的镜像。 */
	function flip() {
		const current = edit.value
		const source = image.value
		if (current == null || source == null) return
		gesture = null
		edit.value = cover({
			...current, flipped: !current.flipped,
			center: { x: midpoint(current.frame).x * 2 - current.center.x, y: current.center.y }
		}, source)
	}

	/** 触点组合变化时以当前画面重新起算。 */
	function begin(touches: UniTouch[], grip: Grip | null = null) {
		if (edit.value == null || (gesture != null && matchesGesture(gesture, touches))) return
		gesture = startGesture(touches, stage.value, edit.value, grip)
	}

	/** 只在本轮手势内切换触点，换图或取消后的迟到事件不能重新起手。 */
	function move(touches: UniTouch[], option: CropOption) {
		const current = edit.value
		const source = image.value
		if (gesture == null || current == null || source == null || touches.length === 0) return
		if (!matchesGesture(gesture, touches)) return begin(touches)
		const next = moveGesture(gesture, touches, area.value, source, ratioOf(option, source, current.turns))
		// 贴边继续外拖时不重复刷新图层，保留边界内的亚像素移动。
		const a = current.frame, b = next.frame
		if (current.scale === next.scale && current.center.x === next.center.x && current.center.y === next.center.y &&
			(a === b || (a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height))) return
		edit.value = next
	}

	/** 让裁剪框适配当前舞台，等比移动和缩放照片以保留取景。 */
	function fitEdit(current: CropEdit): CropEdit {
		const bounds = area.value
		if (bounds.width <= 0 || bounds.height <= 0) return current
		const frame = fitFrame(bounds, current.frame.width / current.frame.height)
		const factor = frame.width / current.frame.width
		const target = midpoint(frame)
		const center = midpoint(current.frame)
		if (Math.abs(factor - 1) < 0.000001 && Math.hypot(target.x - center.x, target.y - center.y) < 0.000001) return current
		return {
			...current, frame,
			scale: current.scale * factor,
			center: { x: target.x + (current.center.x - center.x) * factor, y: target.y + (current.center.y - center.y) * factor }
		}
	}

	/** 松开一指时衔接剩余触点。全部松开且裁剪框确实需要归中时才安排动画。 */
	function release(touches: UniTouch[]) {
		if (gesture == null || edit.value == null) return null
		if (touches.length > 0) {
			begin(touches)
			return null
		}
		gesture = null
		const target = fitEdit(edit.value)
		return target === edit.value ? null : () => { edit.value = target }
	}

	/** 离页或窗口尺寸变化时直接归中。 */
	function finishGesture() {
		gesture = null
		if (edit.value != null) edit.value = fitEdit(edit.value)
	}

	/** 当前构图和复原目标都要转换到新舞台的坐标。 */
	function resize() {
		finishGesture()
		if (baseline.value != null) baseline.value = fitEdit(baseline.value)
	}

	/** 释放当前手势。 */
	function cancelGesture() {
		gesture = null
	}

	return { image, stage, edit, changed, initialize, resize, clear, reset, select, rotate, flip, begin, move, release, finishGesture, cancelGesture }
}
