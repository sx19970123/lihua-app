import { clouds, type Mist } from '../fog'

// App 原生视图无法可靠绘制多层径向渐变。用同一组椭圆预采样透明度，双色主题切换只换 PNG 色表。
// 每张索引图约 2 KB。所有进度条共享两份像素数据，与设备分辨率、轨道宽度和进度无关。
const width = 96
const height = 16
const levels = 128
const masks = new Map<Mist, number[]>()
const textures = new Map<string, string>()

/** PNG 块长度和校验字段均按大端写入。 */
function word(n: number) {
	return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
}

/** 将一个数据块连同类型和 CRC 写入 PNG。 */
function chunk(type: string, bytes: number[]) {
	const data = [...type.split('').map(c => c.charCodeAt(0)), ...bytes]
	let crc = -1
	for (const byte of data) {
		crc ^= byte
		for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
	}
	return [...word(bytes.length), ...data, ...word(~crc)]
}

/** 按像素中心计算各椭圆叠加后的透明度。小图只需一个不压缩的 zlib 块。 */
function mask(name: Mist) {
	const cached = masks.get(name)
	if (cached) return cached
	const pixels: number[] = []
	for (let row = 0; row < height; row++) {
		pixels.push(0)
		const y = (row + .5) * 100 / height
		for (let col = 0; col < width; col++) {
			const x = (col + .5) * 100 / width
			let clear = 1
			for (const [w, h, cx, cy, strength] of clouds[name]) {
				const radius = Math.hypot((x - cx) / w, (y - cy) / h)
				clear *= 1 - strength * Math.max(0, 1 - radius)
			}
			pixels.push(Math.round((1 - clear) * (levels - 1)))
		}
	}
	let a = 1
	let b = 0
	for (const pixel of pixels) {
		a = (a + pixel) % 65521
		b = (b + a) % 65521
	}
	const n = pixels.length
	const data = chunk('IDAT', [120, 1, 1, n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255, ...pixels, ...word(b * 65536 + a)])
	masks.set(name, data)
	return data
}

/** Vapor 运行时不依赖浏览器 btoa 或文件系统。 */
function imageUrl(bytes: number[]) {
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
	let url = 'data:image/png;base64,'
	for (let i = 0; i < bytes.length; i += 3) {
		const rgb = (bytes[i] << 16) | (bytes[i + 1] << 8) | (bytes[i + 2] ?? 0)
		url += alphabet[rgb >>> 18] + alphabet[(rgb >>> 12) & 63]
		url += i + 1 < bytes.length ? alphabet[(rgb >>> 6) & 63] : '='
		url += i + 2 < bytes.length ? alphabet[rgb & 63] : '='
	}
	return url
}

/** 仅完整动效的原生雾层请求纹理。限制自定义色缓存，避免长列表留下无限色表。 */
export function mistTexture(color: string, name: Mist) {
	const key = name + color
	const cached = textures.get(key)
	if (cached) return cached
	const rgb = parseInt(color.slice(1), 16)
	const palette: number[] = []
	const opacity: number[] = []
	for (let i = 0; i < levels; i++) {
		palette.push(rgb >>> 16, (rgb >>> 8) & 255, rgb & 255)
		opacity.push(Math.round(i * 255 / (levels - 1)))
	}
	const url = imageUrl([137, 80, 78, 71, 13, 10, 26, 10,
		...chunk('IHDR', [...word(width), ...word(height), 8, 3, 0, 0, 0]),
		...chunk('PLTE', palette), ...chunk('tRNS', opacity), ...mask(name), ...chunk('IEND', [])])
	if (textures.size >= 8) textures.delete(textures.keys().next().value!)
	textures.set(key, url)
	return url
}
