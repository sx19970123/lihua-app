import { gradientPose } from '../../effects/gradient'
import type { AttachMorph } from '../../effects/morph'
import { blendFields, shapeField, signedDistance, type GlyphField } from '../../effects/morph-field'
import { foreground } from '../../effects/morph-paint'
import type { MorphPlan } from '../../effects/morph-plan'

const CACHE_BYTES = 4 * 1024 * 1024
const CACHE_LIMIT = 32
const cache = new Map<string, GlyphField>()
let bytes = 0

/** 缓存只保留数字的透明度和距离，不引用画布、组件、颜色或用户回调。 */
function glyph(path: string, acquire: () => CanvasRenderingContext2D, plan: MorphPlan, digits: string): GlyphField {
	const { width, height, font, pitch, weight, fade } = plan
	const key = [path, width, height, font, weight, digits, fade].join('/')
	const hit = cache.get(key)
	if (hit) {
		cache.delete(key)
		cache.set(key, hit)
		return hit
	}
	const ctx = acquire()
	ctx.clearRect(0, 0, width, height)
	ctx.fillStyle = '#ffffff'
	ctx.font = weight + ' ' + font + 'px sans-serif'
	ctx.textAlign = 'center'
	ctx.textBaseline = 'alphabetic'
	const metrics = ctx.measureText('0123456789') as { width: number, actualBoundingBoxAscent?: number, actualBoundingBoxDescent?: number }
	const rise = (metrics.actualBoundingBoxAscent ?? 0) - (metrics.actualBoundingBoxDescent ?? 0)
	const baseline = height / 2 + (Number.isFinite(rise) && rise > 0 ? rise / 2 : font * .35)
	for (let i = 0; i < digits.length; i++) ctx.fillText(digits[i], width / 2 + (i - (digits.length - 1) / 2) * pitch, baseline)
	const pixels = ctx.getImageData(0, 0, width, height).data
	const alpha = new Uint8ClampedArray(width * height)
	let visible = false
	for (let i = 0; i < alpha.length; i++) {
		alpha[i] = pixels[i * 4 + 3]
		if (alpha[i]) visible = true
	}
	if (!visible || pixels.length !== alpha.length * 4) throw new Error('画布无法读取字形')
	const distance = fade ? undefined : signedDistance(alpha, width, height)
	const entry = { alpha, distance }
	bytes += alpha.byteLength + (distance?.byteLength ?? 0)
	cache.set(key, entry)
	while (bytes > CACHE_BYTES || cache.size > CACHE_LIMIT) {
		const name = cache.keys().next().value!
		const oldest = cache.get(name)!
		cache.delete(name)
		bytes -= oldest.alpha.byteLength + (oldest.distance?.byteLength ?? 0)
	}
	return entry
}

// #ifdef MP-WEIXIN
declare const wx: {
	createOffscreenCanvas?(config: { type: '2d', width: number, height: number }): {
		getContext(type: '2d'): CanvasRenderingContext2D | null
	}
}
// #endif

/** 优先离屏栅格化。缺少离屏能力时在同一调用栈内用专用画布准备并覆盖首帧。 */
function scratch(width: number, height: number, fallback: CanvasRenderingContext2D) {
	try {
		// #ifdef WEB
		if (typeof document !== 'undefined') {
			const surface = document.createElement('canvas')
			surface.width = width
			surface.height = height
			return surface.getContext('2d', { willReadFrequently: true }) ?? fallback
		}
		// #endif
		// #ifdef MP-WEIXIN
		if (typeof wx !== 'undefined' && typeof wx.createOffscreenCanvas === 'function') {
			const surface = wx.createOffscreenCanvas({ type: '2d', width, height })
			return surface.getContext('2d') ?? fallback
		}
		// #endif
	} catch { /* 继续使用已取得的 2D 上下文 */ }
	return fallback
}

/** 画布由调用方独占。装载和改目标时读取字形，播放期间只向本地画布提交复用的 ImageData。 */
export function canvasMorph(path: 'web' | 'weixin'): AttachMorph {
	return (_, plan, ctx) => {
		if (!ctx?.canvas || typeof ctx.putImageData !== 'function') return '请提供独立的 Canvas 2D 绘制上下文'
		const { width, height } = plan
		const canvas = ctx.canvas
		const oldWidth = canvas.width, oldHeight = canvas.height
		// 释放本轮位图，避免覆盖宿主在绘制结束后分配的新尺寸。
		function dispose() {
			if (canvas.width !== width || canvas.height !== height) return
			canvas.width = oldWidth
			canvas.height = oldHeight
		}
		try {
			canvas.width = width
			canvas.height = height
			// 两端都命中缓存时无需创建离屏画布。中途换到新数字时再按需取得。
			let source: CanvasRenderingContext2D | undefined
			const acquire = () => source ??= scratch(width, height, ctx)
			const fields = [glyph(path, acquire, plan, plan.from), ...plan.via.map(s => shapeField(plan, s)),
				glyph(path, acquire, plan, plan.to)]
			const image = ctx.getImageData(0, 0, width, height)
			const alpha = new Uint8ClampedArray(width * height)
			const paint = foreground(plan, image.data)
			let value = 0, blur = 0

			// 跳转、反向和中断都从同一份形态序列取样。
			const write = (next = value, radius = blur) => {
				if (canvas.width !== width || canvas.height !== height) throw new Error('绘制区域已改变，请重新挂载文字层')
				blendFields(plan, fields, next, alpha)
				paint(alpha, next, radius)
				ctx.putImageData(image, 0, 0)
				value = next
				blur = radius
			}
			write()
			return {
				path, write, dispose,
				retarget(to) {
					const target = glyph(path, acquire, plan, to)
					const distance = plan.fade ? undefined : new Float32Array(alpha.length)
					const current = new Uint8ClampedArray(alpha.length)
					blendFields(plan, fields, value, current, distance)
					fields[0] = { alpha: current, distance }
					fields[fields.length - 1] = target
					if (plan.fill) plan.fill.from = gradientPose(plan.fill, value)
					write(0)
				}
			}
		} catch (error) {
			dispose()
			throw error
		}
	}
}
