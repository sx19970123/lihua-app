import type { MioSwiperProps } from '../types'

export const MIO_SWIPER_DURATION_MS = 260

export interface PageRange {
	min: number
	max: number
	count: number
	circular: boolean
}

/** 距离与页位分开保存。跨首尾或跨多页时，仍然只需移动一屏。 */
export interface PageWindow {
	index: number
	current: number
	pages: number[]
	offsets: number[]
	/** 跨页定位临时占用了邻页，折返原点时也要恢复相邻页。 */
	redirected?: boolean
	/** 同侧目标被替换时，保留打断帧的页位。原点和目标处的修正量都为零。 */
	pivot?: { offset: number, bias: number }
}

/** 将非法页码回退到有效整数。 */
export function pageIndex(value: number | undefined, fallback: number) {
	return value != null && Number.isSafeInteger(Math.trunc(value)) ? Math.trunc(value) : fallback
}

/** 数量模式允许空集，日历区间至少保留起始页。 */
export function pageRange(props: MioSwiperProps): PageRange {
	const array = props.count != null
	const min = array ? 0 : pageIndex(props.min, 0)
	const max = array ? Math.max(0, pageIndex(props.count, 0)) - 1 : Math.max(min, pageIndex(props.max, min))
	const count = max - min + 1
	return { min, max, count, circular: !!props.circular && count > 1 }
}

/** 外部定位越界时取最近一页，只有相邻翻页允许循环。 */
export function bounded(range: PageRange, value: number) {
	return Math.max(range.min, Math.min(range.max, pageIndex(value, range.min)))
}

/** 按方向查找相邻页，边界没有邻页时返回原页。 */
export function neighbor(range: PageRange, index: number, step: number) {
	if (range.circular) {
		if (index === range.min && step < 0) return range.max
		if (index === range.max && step > 0) return range.min
	}
	return bounded(range, index + step)
}

/** 保持相邻两页原来的物理位置。首尾多出的页放在两屏外，保留日历网格缓存。 */
export function pageWindow(index: number, range: PageRange, previous?: PageWindow): PageWindow {
	const { min, max, count, circular } = range
	if (count <= 2) {
		const pages = count === 2 ? [min, max] : count ? [min] : []
		return { index, current: index - min, pages, offsets: pages.map(page => page - index) }
	}
	const known = previous?.pages.indexOf(index) ?? -1
	const first = circular ? -1 : index === min ? 0 : index === max ? -2 : -1
	const current = known >= 0 ? known : -first
	const pages: number[] = [], offsets: number[] = []
	for (let offset = first; offset < first + 3; offset++) {
		const slot = (current + offset + 3) % 3
		offsets[slot] = offset
		pages[slot] = circular ? neighbor(range, index, offset) : index + offset
	}
	return { index, current, pages, offsets }
}

/** 给跨页定位腾出将要入场的一侧，目标已预载时沿用它的页位。 */
export function approach(frame: PageWindow, target: number, direction: number, range: PageRange, offset: number): PageWindow {
	const known = frame.pages.indexOf(target)
	if (known >= 0 && frame.offsets[known] === direction) return frame
	const pages = frame.pages.slice(), offsets = frame.offsets.slice()
	const side = offsets.indexOf(direction)
	if (known < 0) pages[side] = target
	else {
		if (side >= 0) offsets[side] = offsets[known]
		offsets[known] = direction
	}
	const next: PageWindow = { index: frame.index, current: frame.current, pages, offsets, redirected: true }
	if (offset !== 0 && Math.abs(offset) < 1) {
		const bias = pageProgress(frame, range, offset) - pageProgress(next, range, offset)
		if (bias !== 0) next.pivot = { offset, bias }
	}
	return next
}

/** 线性标签坐标和轨道位移独立，允许循环首尾和任意距离的跳转。 */
export function pageProgress(frame: PageWindow, range: PageRange, displacement: number) {
	const origin = frame.index - range.min
	const step = Math.sign(displacement)
	const slot = range.circular && range.count === 2 ? 1 - frame.current : frame.offsets.indexOf(step)
	if (slot < 0) return origin
	const distance = Math.min(1, Math.abs(displacement))
	const linear = origin + (frame.pages[slot] - frame.index) * distance
	const pivot = frame.pivot
	if (!pivot || displacement * pivot.offset <= 0) return linear
	const weight = Math.min(displacement / pivot.offset, (1 - distance) / (1 - Math.abs(pivot.offset)))
	return linear + pivot.bias * weight
}

/** 速度单位为 px/ms。短甩要求足够的移动距离，停留或折返则按当前位置判断。 */
export function snapStep(offset: number, speed: number, age: number, delta: number) {
	if (age <= 90 && Math.abs(speed) >= .42 && Math.abs(delta) >= 10) {
		if (offset * speed <= 0) return 0
		return Math.sign(speed)
	}
	return Math.abs(offset) >= .32 ? Math.sign(offset) : 0
}
