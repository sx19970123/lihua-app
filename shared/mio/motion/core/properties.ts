import type { MotionProps, MotionTarget, MotionEffect, MotionMorph } from '../types'

type AnimationProperty = Exclude<keyof MotionProps, 'scale'>
export type Property = AnimationProperty | 'scrollLeft' | 'scrollTop'
export type Values = Partial<Record<Property, number>>
export const transforms: Property[] = ['x', 'y', 'rotate', 'scaleX', 'scaleY']
const lengths = ['height', 'width', 'borderRadius']
const supported = [...transforms, ...lengths, 'opacity', 'value', 'blur', 'backgroundColor', 'color']
const options = ['duration', 'delay', 'ease', 'onComplete', 'onCancel', 'onFallback', 'onError', 'stagger', 'repeat', 'yoyo', 'offset', 'frameRate']
const memory = new WeakMap<MotionTarget, Values>()

/** 仅绘制目标使用数值通道，元素样式独立处理。 */
export const isEffect = (target: MotionTarget): target is MotionEffect | MotionMorph =>
	(target as MotionEffect).kind === 'motion-effect' || (target as MotionMorph).kind === 'motion-morph'

export function effect(initial: number, render: (value: number) => void): MotionEffect {
	if (!Number.isFinite(initial)) throw new RangeError('效果初值须为有限数')
	let current = initial
	return {
		kind: 'motion-effect',
		get value() { return current },
		write(value: number) {
			current = value
			render(value)
		}
	}
}

/** 一个节点的变换用同一个写入通道，分别保留上一次的平移、旋转和缩放。 */
export function channel(key: Property) {
	return transforms.includes(key) ? 'transform' : key
}

/** 滚动位置属于元素本身，不能当作行内样式或变换写入。 */
export function isScroll(key: Property): key is 'scrollLeft' | 'scrollTop' {
	return key === 'scrollLeft' || key === 'scrollTop'
}

export function parseColor(text: string): number {
	if (typeof text !== 'string' || !/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text)) {
		throw new RangeError('颜色请使用十六进制 RGB 或 RGBA')
	}
	let hex = text.slice(1)
	if (hex.length <= 4) hex = hex.split('').map(c => c + c).join('')
	return parseInt(hex.length === 6 ? hex + 'ff' : hex, 16)
}

export function properties(input: MotionProps): Values {
	const values: Values = {}
	if (input.scale !== undefined) {
		if (!Number.isFinite(input.scale)) throw new RangeError('scale 须为有限数')
		values.scaleX = values.scaleY = input.scale
	}
	for (const name of Object.keys(input)) {
		if (options.includes(name) || name === 'scale') continue
		if (!supported.includes(name)) throw new RangeError('不支持的动画属性 ' + name)
		const key = name as AnimationProperty
		const value = input[key]
		if (value === undefined) continue
		if (key === 'backgroundColor' || key === 'color') values[key] = parseColor(input[key]!)
		else {
			if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(key + ' 须为有限数')
			values[key] = clamp(key, value)
		}
	}
	return values
}

function styleName(key: Property) {
	if (key === 'borderRadius') return 'border-radius'
	if (key === 'backgroundColor') return 'background-color'
	return key
}

export function clamp(key: Property, value: number) {
	if (key === 'opacity') return Math.max(0, Math.min(1, value))
	if (key === 'blur') return Math.max(0, Math.min(32, value))
	return lengths.includes(key) || isScroll(key) ? Math.max(0, value) : value
}

export function interpolate(key: Property, from: number, to: number, progress: number) {
	if (key !== 'color' && key !== 'backgroundColor') return clamp(key, from + (to - from) * progress)
	let packed = 0
	for (let shift = 24; shift >= 0; shift -= 8) {
		const a = (from >>> shift) & 255
		const b = (to >>> shift) & 255
		packed = packed * 256 + Math.min(255, Math.max(0, Math.round(a + (b - a) * progress)))
	}
	return packed
}

export function currentValues(target: MotionTarget) {
	let values = memory.get(target)
	if (!values) {
		values = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }
		memory.set(target, values)
	}
	return values
}

/** 不强制同步量测。尺寸或颜色无法从行内样式读取时，调用方通过 fromTo 提供起点。 */
export function read(target: MotionTarget, key: Property): number {
	if (isEffect(target)) return key === 'blur' && target.kind === 'motion-morph' ? target.blur : target.value
	const known = currentValues(target)[key]
	if (known !== undefined) return known
	const raw = target.style.getPropertyValue ? target.style.getPropertyValue(styleName(key))?.trim() : ''
	if (key === 'opacity') return raw && Number.isFinite(Number(raw)) ? Number(raw) : 1
	if (raw && (key === 'color' || key === 'backgroundColor')) return parseColor(raw)
	if (raw && /^-?(\d+(\.\d+)?|\.\d+)(px)?$/.test(raw)) return parseFloat(raw)
	throw new Error('请用 fromTo 或 set 指定 ' + key + ' 的起点')
}

export function transform(values: Values, base: Values = values, unit: 'px' | '%' = 'px'): string {
	return 'translate(' + (values.x ?? base.x) + unit + ', ' + (values.y ?? base.y) + unit + ') rotate(' +
		(values.rotate ?? base.rotate) + 'deg) scale(' + (values.scaleX ?? base.scaleX) + ', ' +
		(values.scaleY ?? base.scaleY) + ')'
}

export function styleValue(key: Property, value: number) {
	if (lengths.includes(key)) return value + 'px'
	if (key === 'color' || key === 'backgroundColor') {
		return 'rgba(' + (value >>> 24) + ',' + ((value >>> 16) & 255) + ',' + ((value >>> 8) & 255) +
			',' + ((value & 255) / 255) + ')'
	}
	return String(value)
}

/** 热路径复用编译好的属性列表，省去每个节点每帧的 Object.keys 分配。变换合并后只写一次。 */
export function write(target: MotionTarget, frame: Values, force = false, bindings?: readonly { key: Property }[],
	unit?: '%') {
	if (isEffect(target)) {
		if (target.kind === 'motion-morph') {
			if (force || (frame.value !== undefined && target.value !== frame.value) ||
				(frame.blur !== undefined && target.blur !== frame.blur)) target.write(frame.value, frame.blur)
			return
		}
		if (force || target.value !== frame.value) target.write(frame.value!)
		return
	}
	const state = currentValues(target)
	let changed = false
	for (const field of bindings ?? Object.keys(frame)) {
		const key = typeof field === 'string' ? field as Property : field.key
		const value = frame[key]!
		if (!force && state[key] === value) continue
		if (channel(key) === 'transform') {
			changed = true
			continue
		}
		target.style.setProperty(styleName(key), styleValue(key, value))
		state[key] = value
	}
	if (changed) {
		// 写入失败时保留上次成功提交的变换，下一轮从该位置接管。
		target.style.setProperty('transform', transform(frame, state, unit))
		for (const key of transforms) if (frame[key] !== undefined) state[key] = frame[key]
	}
}
