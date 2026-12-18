import { cancelWriter, claim, release } from '../core/ownership'
import { interpolate, parseColor } from '../core/properties'
import type { GradientFrame, MotionGradient, MotionTarget, PlatformPath } from '../types'

export interface GradientPose {
	colors: number[]
	stops: number[]
	angle: number
	width: number
	position: number
}

export interface GradientPlan {
	clip: 'background' | 'text' | 'mask'
	from: GradientPose
	to: GradientPose
	slide: boolean
}

export interface GradientDriver {
	path: PlatformPath
	write(progress: number): void
	dispose(): void
	/** 原生通过标识找到图层，CSS 通过属性和值获得关键帧。iOS 和 CSS 仅加速平移。 */
	id?: string
	css?: { key: string, at(progress: number): string }
}
export type AttachGradient = (node: UniElement, plan: GradientPlan, surface?: UniElement) => GradientDriver | string

type Binding = { node: UniElement, driver: GradientDriver }
const bindings = new WeakMap<MotionTarget, Binding | null>()
export function gradientBinding(target: MotionTarget) { return bindings.get(target) }

/** 补齐起止色标并快照调用方的数组，供图层和字形填色共用。 */
export function gradientPlan(clip: GradientPlan['clip'], start: GradientFrame, end: Partial<GradientFrame> = {}): GradientPlan {
	const from = pose(start), to = pose(end, from)
	const slide = from.angle === to.angle && from.width === to.width &&
		from.colors.every((v, i) => v === to.colors[i] && from.stops[i] === to.stops[i])
	return { clip, from, to, slide }
}

function pose(frame: Partial<GradientFrame>, base?: GradientPose): GradientPose {
	const colors = frame.colors === undefined ? base?.colors : Array.from(frame.colors, parseColor)
	if (!colors || colors.length < 2 || (base && base.colors.length !== colors.length)) {
		throw new RangeError('渐变至少需要两种颜色，起止颜色数量须相同')
	}
	const stops = frame.stops === undefined ? base?.stops ?? colors.map((_, i) => i / (colors.length - 1))
		: Array.from(frame.stops)
	if (stops.length !== colors.length || stops.some((v, i) => !Number.isFinite(v) || v < 0 || v > 1 ||
		(i && v < stops[i - 1]))) throw new RangeError('渐变停靠点须与颜色等长，按升序排列在 0 到 1 之间')
	const angle = frame.angle ?? base?.angle ?? 90
	const width = frame.width ?? base?.width ?? 1
	const position = frame.position ?? base?.position ?? .5
	if (!Number.isFinite(angle) || !Number.isFinite(width) || width <= 0 || width > 1 ||
		!Number.isFinite(position) || position < -.5 || position > 1.5) {
		throw new RangeError('渐变角度须有限，宽度须大于 0 且不超过 1，中心须在 -0.5 到 1.5 之间')
	}
	return { colors, stops, angle, width, position }
}

export function gradientPose({ from, to }: GradientPlan, progress: number) {
	if (progress <= 0) return from
	if (progress >= 1) return to
	const mix = (a: number, b: number) => a * (1 - progress) + b * progress
	return {
		colors: from.colors.map((v, i) => interpolate('color', v, to.colors[i], progress)),
		stops: from.stops.map((v, i) => mix(v, to.stops[i])),
		angle: mix(from.angle, to.angle),
		width: mix(from.width, to.width),
		position: mix(from.position, to.position)
	}
}

/** 一个绘制层各自占用一个写入通道。播放的生命周期短于绘制层，暂停和结束均保持可见。 */
export function mountGradient(active: Set<MotionGradient>, attach: AttachGradient | undefined, node: UniElement,
	clip: GradientPlan['clip'], start: GradientFrame & { surface?: UniElement }, end: Partial<GradientFrame> = {}): MotionGradient {
	if (!node || node.isConnected === false || !node.style?.setProperty) throw new TypeError('渐变需要已挂载的可写节点')
	if (clip !== 'text' && clip !== 'background' && clip !== 'mask') throw new TypeError('无效的渐变裁切方式')
	const plan = gradientPlan(clip, start, end)
	const claims = [{ target: node, keys: [clip === 'mask' ? 'mask' : 'gradient'] }]
	const owner = { cancel: dispose }
	let progress = 0, closing = false
	let reason: string | null = null
	let driver: GradientDriver | undefined

	function dispose() {
		if (!active.delete(handle)) return
		closing = true
		release(owner, claims)
		bindings.set(handle, null)
		const current = driver
		driver = undefined
		try { current?.dispose() } finally {
			// 先还原样式，再通知取消，允许回调同步创建下一层。
			try { cancelWriter(handle, 'value') } finally { closing = false }
		}
	}
	const handle: MotionGradient = {
		kind: 'motion-effect',
		get value() { return progress },
		get active() { return active.has(handle) },
		get path() { return driver?.path ?? 'instant' },
		get reason() { return reason },
		write(value) {
			if (closing) return
			if (!driver || node.isConnected === false) throw new Error('渐变图层已释放或节点已卸载')
			if (!Number.isFinite(value)) throw new RangeError('渐变进度须为有限数')
			const next = Math.min(1, Math.max(0, value))
			driver.write(next)
			progress = next
		},
		dispose
	}
	// Vue ref() 会代理可扩展对象。保持目标身份稳定，才能用同一份写入权取消与释放。
	Object.freeze(handle)
	// null 标记不可用的绘制层，时间线在接管其他目标前即可拒绝它。
	bindings.set(handle, null)
	if (!attach) {
		reason = '当前构建未提供渐变绘制，保留原样'
		return handle
	}
	active.add(handle)
	try {
		claim(owner, claims)
		if (!handle.active) return handle
		const result = attach(node, plan, start.surface)
		if (typeof result === 'string') reason = result
		else {
			driver = result
			bindings.set(handle, { node, driver })
			return handle
		}
	} catch (error) { reason = String(error) }
	dispose()
	return handle
}
