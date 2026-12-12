import type { WheelOption } from '@/components/mio-wheel-picker/types'
import { twoDigits } from '@/utils/mio/date'

const units = ['时', '分', '秒']
const rows: WheelOption[] = Array.from({ length: 60 }, (_, index) => {
	const label = twoDigits(index)
	return { label, value: label }
})
const hours = rows.slice(0, 24)
const unavailable: WheelOption[] = [{ label: '--', value: '--', disabled: true }]

/** 只有选中的高位与边界相同时，才限制当前列的起止选项。 */
export function timeColumns(time: string, min: string, max: string) {
	return time.split(':').map((value, index) => {
		const unit = units[index]
		if (min > max) return { unit, value: '--', options: unavailable }
		const items = index === 0 ? hours : rows
		const offset = index * 3
		const prefix = time.slice(0, offset)
		const start = min.startsWith(prefix) ? Number(min.slice(offset, offset + 2)) : 0
		const end = max.startsWith(prefix) ? Number(max.slice(offset, offset + 2)) + 1 : items.length
		return { unit, value, options: start === 0 && end === items.length ? items : items.slice(start, end) }
	})
}
