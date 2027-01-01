import type { ComponentPublicInstance } from 'vue'
import type { CropEdit, Size } from './geometry'
import type { ImageCropResult } from '../types'
import { clamp } from './geometry'
import { discardExport } from './export-file'
import { readExifTransform } from './platform/image-source'
// #ifdef APP-HARMONY
import { canvasFilePath } from './platform/image-source'
// #endif
// #ifdef APP-IOS
import { exactIOSImage } from './export-file'
// #endif

// 画布图像对象由各端创建，统一描述此处所用的字段。
type CropCanvasImage = {
	src: string
	onload: (() => void) | null
	onerror: (() => void) | null
}

type CropCanvasDrawing = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect' | 'scale' | 'translate' | 'rotate' | 'setTransform'> & {
	canvas: UniCanvasElement
	drawImage: (image: CropCanvasImage, x: number, y: number, width: number, height: number) => void
}

export class CropSizeError extends Error {}

// 旧任务仍需归还画布，但不再启动下一步解码、绘制或编码。
type ExportTask = {
	resizeCanvas: (size: Size | null) => Promise<void>
	assertActive: () => void
}

let fileSequence = 0

/** 获取当前裁剪器实例内部的画布。 */
function getCanvas(owner: ComponentPublicInstance): Promise<CanvasContext> {
	return new Promise((resolve, reject) => {
		uni.createCanvasContextAsync({ id: 'crop-export-canvas', component: owner, success: resolve, fail: reject })
	})
}

// #ifdef MP-WEIXIN
/** 在当前裁剪器实例内取导出画布节点，导出接口按节点识别画布。 */
function getCanvasNode(owner: ComponentPublicInstance): Promise<unknown> {
	return new Promise((resolve, reject) => {
		uni.createSelectorQuery().in(owner).select('#crop-export-canvas').fields({ node: true }, null).exec(result => {
			const node = (result as Array<{ node?: unknown }>)[0]?.node
			if (node == null) reject(new Error('裁剪画布不可用'))
			else resolve(node)
		})
	})
}
// #endif

/** 解码原始图片供画布绘制。 */
function decode(canvas: CanvasContext, src: string) {
	const image = canvas.createImage() as unknown as CropCanvasImage
	return new Promise<typeof image>((resolve, reject) => {
		image.onload = () => resolve(image)
		image.onerror = () => reject(new Error('读取原图失败'))
		image.src = src
	})
}

/** 将编码后的 DataURL 写入临时文件，返回可预览和上传的本地路径。 */
function writeDataUrl(data: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const comma = data.indexOf(',')
		const meta = comma > 0 ? data.slice(0, comma) : ''
		if (!meta.startsWith('data:image/') || !meta.endsWith(';base64') || data.length <= comma + 1) {
			reject(new Error('编码图片失败: ' + data.slice(0, 32)))
			return
		}
		const ext = meta.includes('png') ? 'png' : 'jpg'
		const dir = uni.env.CACHE_PATH.replace(/\/$/, '')
		const path = dir + '/crop-' + Date.now() + '-' + fileSequence++ + '.' + ext
		uni.getFileSystemManager().writeFile({
			filePath: path, data: data.slice(comma + 1), encoding: 'base64',
			success: () => resolve(path),
			fail: error => {
				discardExport(path)
				reject(error)
			}
		})
	})
}

/** 优先编码 JPEG，App 按实际返回的图片格式保存。 */
async function saveJpeg(context: CanvasContext, canvas: UniCanvasElement, owner: ComponentPublicInstance, size: Size, quality: number, task?: ExportTask): Promise<string> {
	// #ifdef MP-WEIXIN
	const node = await getCanvasNode(owner)
	task?.assertActive()
	// #endif
	return new Promise<string>((resolve, reject) => {
		// #ifdef MP-WEIXIN
		uni.canvasToTempFilePath({
			canvasId: 'crop-export-canvas', canvas: node, width: size.width, height: size.height,
			destWidth: size.width, destHeight: size.height, fileType: 'jpg', quality,
			success: result => resolve(result.tempFilePath), fail: reject
		}, owner)
		// #endif
		// #ifdef WEB
		canvas.toBlob((blob) => {
			if (blob == null) reject(new Error('编码图片失败'))
			else resolve(URL.createObjectURL(blob))
		}, 'image/jpeg', quality)
		// #endif
		// #ifdef APP
		const data = context.toDataURL('image/jpeg', quality)
		writeDataUrl(data).then(resolve, reject)
		// #endif
		// #ifndef APP || WEB || MP-WEIXIN
		reject(new Error('当前平台暂不支持导出'))
		// #endif
	})
}

/** 按预览坐标重绘原图，导出指定长边的图片。 */
export async function exportImage(
	owner: ComponentPublicInstance,
	src: string,
	imageSize: Size,
	edit: CropEdit,
	outputSize: number,
	quality: number,
	task?: ExportTask
): Promise<ImageCropResult> {
	const frame = edit.frame
	const longEdge = Math.max(frame.width, frame.height)
	const target = Number.isFinite(outputSize) && outputSize > 0 ? outputSize : longEdge / edit.scale
	const width = Math.max(1, Math.round(frame.width * target / longEdge))
	const height = Math.max(1, Math.round(frame.height * target / longEdge))
	if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || frame.width <= 0 || frame.height <= 0 ||
		!Number.isFinite(edit.scale) || edit.scale <= 0) {
		throw new CropSizeError('裁剪尺寸无效，请重新调整选区')
	}
	// #ifdef APP
	// 布局即会分配原生画布。目标像素按 RGBA 限制在 64 MiB，布局取整、解码和编码另有开销。
	if (Math.max(width, height) > 8192 || width * height > 4096 * 4096) {
		throw new CropSizeError('裁剪尺寸过大，请降低导出尺寸或缩小选区')
	}
	// #endif
	// #ifdef APP-HARMONY
	if (src.startsWith('unifile://')) {
		src = await canvasFilePath(src)
		task?.assertActive()
	}
	// #endif

	try {
		// App 通过布局尺寸调整画布，量测失败同样要恢复占位尺寸。
		// #ifdef APP
		if (task) await task.resizeCanvas({ width, height })
		task?.assertActive()
		// #endif
		const context = await getCanvas(owner)
		task?.assertActive()
		const drawing = context.getContext('2d') as unknown as CropCanvasDrawing | null
		if (drawing == null) throw new Error('裁剪画布不可用')
		const [image, exif] = await Promise.all([decode(context, src), readExifTransform(src, task?.assertActive)])
		task?.assertActive()
		const canvas = drawing.canvas
		// #ifndef APP
		canvas.width = width
		canvas.height = height
		// #endif
		// Android 和鸿蒙画布的只读宽高可能截断小数布局，直接按目标像素绘制。
		let drawW = width
		let drawH = height
		// #ifndef APP-HARMONY || APP-ANDROID
		if (canvas.width > 0) drawW = canvas.width
		if (canvas.height > 0) drawH = canvas.height
		// #endif

		const totalFlipped = exif.mirrored ? !edit.flipped : edit.flipped
		const totalTurns = exif.mirrored
			? ((exif.turns - edit.turns) % 4 + 4) % 4
			: (edit.turns + exif.turns) % 4
		const rawSize = exif.turns % 2 === 1
			? { width: imageSize.height, height: imageSize.width }
			: imageSize

		try {
			// #ifdef APP
			drawing.setTransform(1, 0, 0, 1, 0, 0)
			// #endif
			// JPEG 使用白底填充原图透明区域。
			drawing.fillStyle = '#ffffff'
			drawing.fillRect(0, 0, drawW, drawH)
			// #ifdef APP
			// 一次矩阵完成缩放、旋转和镜像，避免回读整张位图再逐像素翻转。
			const sx = drawW / frame.width
			const sy = drawH / frame.height
			const signedX = totalFlipped ? -sx : sx
			const cos = Math.round(Math.cos(totalTurns * Math.PI / 2))
			const sin = Math.round(Math.sin(totalTurns * Math.PI / 2))
			drawing.setTransform(signedX * cos, sy * sin, -signedX * sin, sy * cos,
				(edit.center.x - frame.x) * sx, (edit.center.y - frame.y) * sy)
			// #endif
			// #ifndef APP
			drawing.scale(drawW / frame.width, drawH / frame.height)
			drawing.translate(edit.center.x - frame.x, edit.center.y - frame.y)
			drawing.scale(totalFlipped ? -1 : 1, 1)
			drawing.rotate(totalTurns * Math.PI / 2)
			// #endif
			const drawWidth = rawSize.width * edit.scale
			const drawHeight = rawSize.height * edit.scale
			drawing.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
			const level = Number.isFinite(quality) ? clamp(quality, 0, 1) : 0.9
			const tempFilePath = await saveJpeg(context, canvas, owner, { width: drawW, height: drawH }, level, task)
			// #ifdef APP-IOS
			return await exactIOSImage(tempFilePath, { width, height }, level, task?.assertActive)
			// #endif
			// #ifndef APP-IOS
			return { tempFilePath, width: drawW, height: drawH }
			// #endif
		} finally {
			// #ifndef APP
			canvas.width = 1
			canvas.height = 1
			// #endif
		}
	} finally {
		// #ifdef APP
		if (task) await task.resizeCanvas(null)
		// #endif
	}
}
