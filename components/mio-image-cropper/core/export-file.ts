import { releaseCropResult, type ImageCropResult } from '../types'
import type { Size } from './geometry'

/** 只清理裁剪器自己创建且尚未交给调用方的临时结果。 */
export function discardExport(path: string) {
	// #ifdef APP
	try {
		uni.getFileSystemManager().unlink({ filePath: path, fail: () => {} })
	} catch { /* 缓存清理失败不影响当前编辑。 */ }
	// #endif
	// #ifndef APP
	releaseCropResult(path)
	// #endif
}

// #ifdef APP-IOS
/** 画布读数和编码后的文件像素可能不同。 */
function readSize(src: string) {
	return new Promise<Size>((resolve, reject) => {
		uni.getImageInfo({ src, success: info => resolve({ width: info.width, height: info.height }), fail: reject })
	})
}

/** 仅当 iOS 画布取整改变输出像素时，按两条边校正并复核成品。 */
export async function exactIOSImage(path: string, size: Size, quality: number, assertActive?: () => void): Promise<ImageCropResult> {
	let file = path
	try {
		assertActive?.()
		const original = await readSize(path)
		if (original.width === size.width && original.height === size.height) return { tempFilePath: path, ...original }
		assertActive?.()
		file = await new Promise<string>((resolve, reject) => {
			uni.compressImage({
				src: path, compressedWidth: size.width, compressedHeight: size.height, quality: Math.round(quality * 100),
				success: result => resolve(result.tempFilePath), fail: reject
			})
		})
		if (file !== path) discardExport(path)
		assertActive?.()
		const output = await readSize(file)
		if (output.width !== size.width || output.height !== size.height) throw new Error('裁剪结果尺寸不符')
		return { tempFilePath: file, ...output }
	} catch (error) {
		discardExport(file)
		throw error
	}
}
// #endif
