type ExifTransform = { turns: number; mirrored: boolean }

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

// #ifdef APP
/** 返回方向 1..8，缓冲区截断时指向下一段的标记起点。 */
function scanJpeg(view: DataView, first: boolean): number | { next: number } {
	if (first && (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8)) return 1
	let offset = first ? 2 : 0
	while (offset + 4 <= view.byteLength) {
		const marker = view.getUint16(offset, false)
		offset += 2
		// 只在 JPEG 元数据段内寻址，跳过 XMP 等其他 APP1 数据。
		if ((marker & 0xff00) !== 0xff00 || marker === 0xffda || marker === 0xffd9) return 1
		const length = view.getUint16(offset, false)
		const end = offset + length
		if (length < 2) return 1
		if (end > view.byteLength) return { next: offset - 2 }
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
	return { next: offset }
}

// #ifdef APP-HARMONY
/** 预览能显示 unifile 路径，但鸿蒙 Canvas 触发 onload 后仍可能画出白图。 */
export function canvasFilePath(src: string): Promise<string> {
	return new Promise((resolve, reject) => {
		uni.getImageInfo({
			src,
			success: ({ path }) => {
				if (!path || path.startsWith('unifile://')) reject(new Error('未取得本地图片路径'))
				else resolve(path)
			},
			fail: reject
		})
	})
}

// 一个完整 JPEG 段最多包含两字节标记和 65535 字节数据（含长度字段）。
const SEGMENT_BYTES = 2 + 0xffff

/** 只查元数据，跨段时从未读完的标记处继续。 */
async function readOrientation(src: string, assertActive?: () => void): Promise<number> {
	const fs = uni.getFileSystemManager()
	const fd = await new Promise<string>((resolve, reject) => {
		fs.open({ filePath: src, flag: 'r', success: res => resolve(res.fd), fail: reject })
	})
	try {
		const arrayBuffer = new ArrayBuffer(SEGMENT_BYTES)
		let position = 0
		while (true) {
			assertActive?.()
			const block = await new Promise<{ arrayBuffer: ArrayBuffer; bytesRead: number }>((resolve, reject) => {
				fs.read({ fd, arrayBuffer, position, offset: 0, length: SEGMENT_BYTES, success: resolve, fail: reject })
			})
			const view = new DataView(block.arrayBuffer, 0, block.bytesRead)
			const result = scanJpeg(view, position === 0)
			if (typeof result === 'number') return result
			if (view.byteLength < SEGMENT_BYTES || result.next <= 0) return 1
			position += result.next
		}
	} finally {
		fs.close({ fd, fail: () => {} })
	}
}
// #endif
// #endif

/** Canvas 解码用的是照片原始方向。无 EXIF 或元数据不可读时沿用预览尺寸。 */
export async function readExifTransform(src: string, assertActive?: () => void): Promise<ExifTransform> {
	// #ifdef APP
	try {
		// #ifdef APP-HARMONY
		return EXIF_TRANSFORMS[await readOrientation(src, assertActive)]
		// #endif
		// #ifndef APP-HARMONY
		const data = await new Promise<ArrayBuffer | string>((resolve, reject) => {
			uni.getFileSystemManager().readFile({ filePath: src, success: res => resolve(res.data), fail: reject })
		})
		if (data instanceof ArrayBuffer) {
			const result = scanJpeg(new DataView(data), true)
			if (typeof result === 'number') return EXIF_TRANSFORMS[result]
		}
		// #endif
	} catch { /* 非文件来源可能只支持画布解码。 */ }
	// #endif
	return EXIF_TRANSFORMS[1]
}
