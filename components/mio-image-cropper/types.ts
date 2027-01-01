import type { StyleValue } from 'vue'
import type { MioFrameRate, MioMotion } from '../../shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'

/** 图片、构图、入场开关和文件规格由本次编辑决定。 */
export type ImageCropperConfig = Pick<MioGlobalConfig, 'motion' | 'frameRate'>

export type ImageCropRatio = {
	/** 比例的唯一标识。 */
	id: string
	/** 按钮文案。 */
	label: string
	/** 宽度份数。 */
	width: number
	/** 高度份数。 */
	height: number
}

export type ImageCropperProps = {
	/** 全屏编辑器外壳的样式类，包住顶部操作栏、裁剪舞台和底部工具栏。 */
	rootClass?: string
	/** 同一外壳的内联样式，高度由当前窗口维护。 */
	rootStyle?: StyleValue
	/** 待编辑的本地图片路径。 */
	src: string
	/** 显示原始比例。 */
	showOriginal?: boolean
	/** 显示自由格式。 */
	showFree?: boolean
	/** 显示正方形。 */
	showSquare?: boolean
	/** 追加的比例项，按传入顺序排列。 */
	ratios?: ImageCropRatio[]
	/** 初始比例 ID，可选 original、free、square 或自定义 ID。 */
	initialRatio?: string
	/** 输出长边像素数，0 使用选区原始像素。App 单边上限 8192、总像素上限 4096 × 4096，超限触发 error。 */
	outputSize?: number
	/** JPEG 压缩质量，范围为 0 到 1。 */
	quality?: number
	/** 是否播放从下往上的入场动画，默认 true；从相册返回时可设为 false。 */
	enterAnimation?: boolean
	/** 必要动效模式直接显示目标构图，保留拖动和捏合。 */
	motion?: MioMotion
	/** 显隐过渡和固定选区原生联动的刷新率偏好。 */
	frameRate?: MioFrameRate
}

export type ImageCropResult = {
	/** 裁剪结果的临时文件路径。 */
	tempFilePath: string
	/** 输出宽度，单位为像素。 */
	width: number
	/** 输出高度，单位为像素。 */
	height: number
}

/** 释放不再用于预览或上传的 Web 临时地址。 */
export function releaseCropResult(path: string) {
	// #ifdef WEB
	if (path.startsWith('blob:')) URL.revokeObjectURL(path)
	// #endif
}
