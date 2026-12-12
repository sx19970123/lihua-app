import type { MioCalendarMode, MioCalendarValue } from '../types'

/** 统一选择顺序。范围保留两次相同的点选，多选去重并沿用点击顺序。 */
function orderSelection(values: string[], mode: MioCalendarMode) {
	if (mode === 'multiple') return Array.from(new Set(values))
	if (mode === 'range') return values.slice(0, 2).sort()
	return values.slice(0, 1)
}

/** 外部模型可能只含起点，保留其中可选的值。 */
export function readSelection(model: MioCalendarValue, mode: MioCalendarMode, allowed: (value: string) => boolean) {
	return orderSelection((Array.isArray(model) ? model : [model]).filter(allowed), mode)
}

/** 预设必须一次给出完整选择，任一项不可选就拒绝整组。 */
export function selectPreset(value: MioCalendarValue, mode: MioCalendarMode, allowed: (date: string) => boolean): string[] | null {
	if (mode === 'single' ? typeof value !== 'string' : !Array.isArray(value)) return null
	const values = Array.isArray(value) ? value : [value]
	if (!values.length || (mode === 'range' && values.length !== 2)) return null
	for (const date of values) {
		if (typeof date !== 'string' || !date || !allowed(date)) return null
	}
	return orderSelection(values, mode)
}

/** 只有起点时允许再点同日形成范围。范围完整后，点端点撤销该日期，点其他日期重新开始。 */
export function chooseDate(values: string[], value: string, mode: MioCalendarMode): MioCalendarValue {
	if (mode === 'single') return values[0] === value ? '' : value
	if (mode === 'range' && values.length === 1) return [values[0], value].sort()
	if (values.includes(value)) return values.filter(item => item !== value)
	return mode === 'range' ? [value] : [...values, value]
}
