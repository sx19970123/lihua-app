import type { WheelOption, WheelValue } from '@/components/app-wheel-picker/types'

/** 当前值在列表中的行下标；值不在列表中为 -1。 */
export function findValueIndex(options : WheelOption[], value : WheelValue | undefined) : number {
	return options.findIndex(item => item.value === value)
}

/** 最靠近 index 的可选项：两侧都有时取距离近的一侧，等距取右侧；没有可选项返回负数。 */
export function nearestSelectable(options : WheelOption[], index : number) : number {
	let left = index - 1
	let right = index + 1
	while (left >= 0 && options[left].disabled) left--
	while (right < options.length && options[right].disabled) right++
	if (right >= options.length) return left
	if (left < 0) return right
	return index - left < right - index ? left : right
}

/** 值对应的可停留行：找不到值取首个可选项，落在禁用行取最靠近的可选项；全部禁用时停在原行（找不到取首行）。 */
export function selectableIndex(options : WheelOption[], found : number) : number {
	if (found < 0) {
		const first = options.findIndex(item => !item.disabled)
		return first < 0 ? 0 : first
	}
	if (options[found].disabled !== true) return found
	const near = nearestSelectable(options, found)
	return near >= 0 ? near : found
}

/** 下标限制在 [0, length - 1]；空列表返回 0。 */
export function clampIndex(index : number, length : number) : number {
	if (!(length > 0)) return 0
	return Math.max(0, Math.min(Number.isFinite(index) ? Math.floor(index) : 0, length - 1))
}
