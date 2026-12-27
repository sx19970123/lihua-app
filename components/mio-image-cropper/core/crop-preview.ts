import { computed } from 'vue'
import type { Ref } from 'vue'
import type { createCropContext } from '../crop-context'
import { BACKDROP_FADE_MS, type createCropMotion } from './crop-motion'
import { box, shadeBox } from './crop-layout'

// #ifdef APP-ANDROID
/** 安卓图片解码的长边上限（物理像素）。 */
const DECODE_EDGE = 2024
// #endif

// 共用照片、清晰裁剪区和遮罩的同一份构图。
export function createCropPreview(
	ctx: ReturnType<typeof createCropContext>, motion: ReturnType<typeof createCropMotion>,
	insets: Ref<{ pixelRatio?: number }>, shadeColor: () => string
) {
	const { stage, image } = ctx
	const { preview, selectionMotion } = motion
	const stageStyle = computed(() => 'opacity:' + (preview.value?.opacity ?? 1) + ';')
	const frameStyle = computed(() => preview.value == null ? '' : box(preview.value.frame))
	const shadeStyle = computed(() => {
		const color = shadeColor()
		// #ifdef APP-ANDROID
		const frame = preview.value?.frame
		return frame == null ? '' : shadeBox(frame, stage.value.width, stage.value.height, color)
		// #endif
		// #ifndef APP-ANDROID
		return 'background-color:' + color + ';'
		// #endif
	})
	/** 图片加载完成前占位的边长，图片按此分辨率解码。 */
	const photoPlaceholder = computed(() => {
		// #ifdef APP-ANDROID
		return Math.ceil(DECODE_EDGE / Math.max(1, insets.value.pixelRatio ?? 1)) + 'px'
		// #endif
		// #ifndef APP-ANDROID
		return '1px'
		// #endif
	})

	// #ifndef APP-ANDROID
	/** 图层尺寸固定，通过变换缩放预览。 */
	const photoBase = computed(() => {
		const source = image.value
		if (source == null) return 1
		return Math.min(1, Math.max(1, stage.value.width) / Math.max(source.width, source.height))
	})
	// #endif

	// #ifdef APP-ANDROID
	// 内层旋转、外层沿屏幕横轴镜像，用父子关系固定变换顺序。
	function androidRotation(angle?: number) {
		return 'transform:rotate(' + (angle ?? 0) + 'deg);'
	}
	const windowAngle = computed(() => {
		const from = selectionMotion.value?.from
		return from == null ? preview.value?.angle : from.turns * 90
	})
	// #endif

	/** 写出图片的位置和变换，先旋转再沿屏幕横轴镜像；原点可按偏移换到舞台内的其他位置。 */
	function photoBox(offsetX: number, offsetY: number, current = preview.value) {
		const source = image.value
		if (current == null || source == null) return 'width:' + photoPlaceholder.value + ';height:' + photoPlaceholder.value + ';opacity:0;'
		// #ifdef APP-ANDROID
		// 用布局指定最终尺寸，避免原生图片控件叠加 scale 和 scaleX 时两轴缩放不一致。
		const width = source.width * current.scale
		const height = source.height * current.scale
		return box({ x: current.center.x - width / 2 - offsetX, y: current.center.y - height / 2 - offsetY, width, height }) +
			'transform:scaleX(' + current.mirror + ');'
		// #endif
		// #ifndef APP-ANDROID
		const base = photoBase.value
		return 'left:0;top:0;width:' + source.width * base + 'px;height:' + source.height * base + 'px;transform:translate(' +
			(current.center.x - source.width * base / 2 - offsetX) + 'px,' + (current.center.y - source.height * base / 2 - offsetY) + 'px) scale(' +
			(current.scale / base) + ') scaleX(' + current.mirror + ') rotate(' + current.angle + 'deg);'
		// #endif
	}

	/** 舞台坐标下的图片样式。 */
	const photoStyle = computed(() => {
		const style = photoBox(0, 0)
		if (ctx.edit.value == null) return style
		const opacity = selectionMotion.value == null ? 1 : 0
		const duration = motion.instant.value ? 0 : BACKDROP_FADE_MS
		return style + 'opacity:' + opacity + ';transition-property:opacity;transition-duration:' +
			duration + 'ms;transition-timing-function:ease-in-out;'
	})
	const selectionStyle = computed(() => {
		const action = selectionMotion.value
		const window = preview.value?.frame
		if (action == null || window == null) return 'left:0;top:0;width:100%;height:100%;'
		const { width, height } = action
		return box({ x: action.center.x - window.x - width / 2, y: action.center.y - window.y - height / 2, width, height }) +
			'transform:scale(' + action.scaleX + ',' + action.scaleY + ');'
	})
	// 内层先转动选区，外层再沿屏幕横轴镜像。
	// 结束时和内层照片一起撤销变换。即使模板的起始角为 0，原生层也可能已转过多圈。
	const rotationStyle = computed(() => selectionMotion.value ?
		'transform:rotate(' + selectionMotion.value.angle + 'deg);' : '')
	/** 动作期间固定内层照片，只变换已裁出的那一块。 */
	const windowPhotoStyle = computed(() => {
		const action = selectionMotion.value
		if (action) {
			const { from, width, height } = action
			const x = from.frame.x + (from.frame.width - width) / 2
			const y = from.frame.y + (from.frame.height - height) / 2
			return photoBox(x, y, { ...from, angle: from.turns * 90, mirror: from.flipped ? -1 : 1, opacity: 1 })
		}
		const frame = preview.value?.frame
		return frame == null ? '' : photoBox(frame.x, frame.y)
	})

	return {
		stageStyle, shadeStyle, frameStyle, photoStyle, selectionStyle, rotationStyle, windowPhotoStyle,
		// #ifdef APP-ANDROID
		androidRotation, windowAngle,
		// #endif
	}
}
