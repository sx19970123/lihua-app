import type { ComponentPublicInstance } from 'vue'
import type { CropEdit, Size } from './geometry'
import type { ImageCropResult } from '../types'
import { clamp } from './geometry'
import { discardExport } from './export-file'
// #ifdef APP-IOS
import { exactIOSImage } from './export-file'
// #endif

// 画布图像对象由各端创建，统一描述此处所用的字段。
type CropCanvasImage = {
	src: string
	onload: (() => void) | null
	onerror: (() => void) | null
}

type CropCanvasDrawing = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect' | 'scale' | 'translate' | 'rotate' | 'setTransform' | 'getImageData' | 'putImageData'> & {
	canvas: UniCanvasElement
	drawImage: (image: CropCanvasImage, x: number, y: number, width: number, height: number) => void
}

type ExifTransform = { turns: number; mirrored: boolean }

// 旧任务仍需归还画布，但不再启动下一步解码、绘制或编码。
type ExportTask = {
	resizeCanvas: (size: Size | null) => Promise<void>
	assertActive: () => void
}

const EXIF_TRANSFORMS: Record<number, ExifTransform> = {
	1: { turns: 0, mirrored: false },
	2: { turns: 0, mirrored: true },
	3: { turns: 2, mirrored: false },
	4: { turns: 2, mirrored: true },
	5: { turns: 1, mirrored: true },
	6: { turns: 1, mirrored: false },
	7: { turns: 3, mirrored: true },
	8: { turns: 3, mirrored: false }
}

let fileSequence = 0

/** 从 JPEG 头部读取 EXIF Orientation（1..8），非 JPEG 或无标记时返回 1。 */
function parseJpegOrientation(buffer: ArrayBuffer): number {
	const view = new DataView(buffer)
	if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) return 1
	let offset = 2
	while (offset + 4 <= view.byteLength) {
		const marker = view.getUint16(offset, false)
		offset += 2
		// 只在 JPEG 元数据段内寻址，跳过 XMP 等其他 APP1 数据。
		if ((marker & 0xff00) !== 0xff00 || marker === 0xffda || marker === 0xffd9) break
		const length = view.getUint16(offset, false)
		const end = offset + length
		if (length < 2 || end > view.byteLength) break
		const tiff = offset + 8
		if (marker === 0xffe1 && tiff + 8 <= end && view.getUint32(offset + 2, false) === 0x45786966 &&
			view.getUint16(offset + 6, false) === 0) {
			const order = view.getUint16(tiff, false)
			const little = order === 0x4949
			const ifd = tiff + view.getUint32(tiff + 4, little)
			if ((little || order === 0x4d4d) && view.getUint16(tiff + 2, little) === 42 && ifd >= tiff + 8 && ifd + 2 <= end) {
				const count = view.getUint16(ifd, little)
				for (let i = 0; i < count; i++) {
					const entry = ifd + 2 + i * 12
					if (entry + 12 > end) break
					if (view.getUint16(entry, little) !== 0x0112 || view.getUint16(entry + 2, little) !== 3 ||
						view.getUint32(entry + 4, little) !== 1) continue
					const orientation = view.getUint16(entry + 8, little)
					if (orientation >= 1 && orientation <= 8) return orientation
				}
			}
		}
		offset = end
	}
	return 1
}

/** 读取本地图片的 EXIF 方向，供 App 端校正 Canvas 解码方向。 */
function readExifTransform(src: string): Promise<ExifTransform> {
	return new Promise((resolve) => {
		// #ifdef APP
		uni.getFileSystemManager().readFile({
			filePath: src,
			success: (res) => {
				const data = res.data
				if (data instanceof ArrayBuffer) {
					const orientation = parseJpegOrientation(data)
					resolve(EXIF_TRANSFORMS[orientation] ?? { turns: 0, mirrored: false })
				} else {
					resolve({ turns: 0, mirrored: false })
				}
			},
			fail: () => resolve({ turns: 0, mirrored: false })
		})
		// #endif
		// #ifndef APP
		resolve({ turns: 0, mirrored: false })
		// #endif
	})
}

/** 在 App 端通过像素行翻转完成水平镜像，绕过部分原生 Canvas 对负缩放的兼容问题。 */
function flipCanvasHorizontally(drawing: CropCanvasDrawing, width: number, height: number) {
	const imageData = drawing.getImageData(0, 0, width, height)
	const pixels = imageData.data
	const stride = width * 4
	for (let y = 0; y < height; y++) {
		const row = y * stride
		for (let left = 0, right = width - 1; left < right; left++, right--) {
			const a = row + left * 4
			const b = row + right * 4
			const r = pixels[a]
			const g = pixels[a + 1]
			const bl = pixels[a + 2]
			const al = pixels[a + 3]
			pixels[a] = pixels[b]
			pixels[a + 1] = pixels[b + 1]
			pixels[a + 2] = pixels[b + 2]
			pixels[a + 3] = pixels[b + 3]
			pixels[b] = r
			pixels[b + 1] = g
			pixels[b + 2] = bl
			pixels[b + 3] = al
		}
	}
	drawing.putImageData(imageData, 0, 0)
}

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
		const [image, exif] = await Promise.all([decode(context, src), readExifTransform(src)])
		task?.assertActive()
		const canvas = drawing.canvas
		// #ifndef APP
		canvas.width = width
		canvas.height = height
		// #endif
		const drawW = canvas.width > 0 ? canvas.width : width
		const drawH = canvas.height > 0 ? canvas.height : height

		const totalFlipped = exif.mirrored ? !edit.flipped : edit.flipped
		const totalTurns = exif.mirrored
			? ((exif.turns - edit.turns) % 4 + 4) % 4
			: (edit.turns + exif.turns) % 4
		const rawSize = exif.turns % 2 === 1
			? { width: imageSize.height, height: imageSize.width }
			: imageSize

		try {
			// #ifdef APP-ANDROID || APP-HARMONY
			drawing.setTransform(1, 0, 0, 1, 0, 0)
			// #endif
			// JPEG 使用白底填充原图透明区域。
			drawing.fillStyle = '#ffffff'
			drawing.fillRect(0, 0, drawW, drawH)
			// #ifdef APP-ANDROID || APP-HARMONY
			// 鸿蒙真机旋转后再回写镜像像素会丢失部分画面。把旋转和水平镜像一起交给绘制矩阵。
			const sx = drawW / frame.width
			const sy = drawH / frame.height
			const signedX = totalFlipped ? -sx : sx
			const cos = Math.round(Math.cos(totalTurns * Math.PI / 2))
			const sin = Math.round(Math.sin(totalTurns * Math.PI / 2))
			drawing.setTransform(signedX * cos, sy * sin, -signedX * sin, sy * cos,
				(edit.center.x - frame.x) * sx, (edit.center.y - frame.y) * sy)
			// #endif
			// #ifndef APP-ANDROID || APP-HARMONY
			drawing.scale(drawW / frame.width, drawH / frame.height)
			// #ifdef APP
			const tx = totalFlipped ? frame.width - (edit.center.x - frame.x) : edit.center.x - frame.x
			drawing.translate(tx, edit.center.y - frame.y)
			drawing.rotate(totalTurns * Math.PI / 2)
			// #endif
			// #ifndef APP
			drawing.translate(edit.center.x - frame.x, edit.center.y - frame.y)
			drawing.scale(totalFlipped ? -1 : 1, 1)
			drawing.rotate(totalTurns * Math.PI / 2)
			// #endif
			// #endif
			const drawWidth = rawSize.width * edit.scale
			const drawHeight = rawSize.height * edit.scale
			drawing.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
			// #ifdef APP
			// #ifndef APP-ANDROID || APP-HARMONY
			if (totalFlipped) flipCanvasHorizontally(drawing, drawW, drawH)
			// #endif
			// #endif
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
