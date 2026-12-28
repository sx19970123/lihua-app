import type { ElementBox } from '@/utils/mio/components/measure'

export const lanes = [
	{ value: 'direct', label: 'Space' },
	{ value: 'plain', label: 'view + gap' }
]
export const cells = ['A', 'B', 'C']
export const modes = [
	{ value: 'row', label: '横排' }, { value: 'wrap', label: '换行' },
	{ value: 'column', label: '竖排' }, { value: 'weight', label: '分宽' }
]

export function environment() {
	// #ifdef WEB
	// #ifdef VUE3-VAPOR
	return 'Web · Vapor'
	// #endif
	// #ifndef VUE3-VAPOR
	return 'Web · VDOM'
	// #endif
	// #endif
	// #ifdef APP
	let platform = 'App'
	// #ifdef APP-IOS
	platform = 'iOS'
	// #endif
	// #ifdef APP-ANDROID
	platform = 'Android'
	// #endif
	// #ifdef APP-HARMONY
	platform = 'HarmonyOS'
	// #endif
	return platform + ' · ' + uni.getAppBaseInfo().uniRuntimeVersion
	// #endif
	// #ifdef MP-WEIXIN
	return '微信小程序'
	// #endif
}

// 只读取页面自己创建的节点，不穿透组件，也不为直放子项添加量测外壳。
const ids = lanes.flatMap(({ value }) => [value, ...cells.map(cell => value + '-' + cell)])
export async function measureLanes(): Promise<(ElementBox | null)[]> {
	// #ifdef APP
	return Promise.all(ids.map(async id => await uni.getElementById(id)?.getBoundingClientRectAsync() ?? null))
	// #endif
	// #ifdef WEB
	return ids.map(id => document.getElementById(id)?.getBoundingClientRect() ?? null)
	// #endif
	// #ifdef MP-WEIXIN
	return new Promise(resolve => {
		const query = uni.createSelectorQuery()
		for (const id of ids) query.select('#' + id).boundingClientRect()
		query.exec(rows => resolve(rows as (ElementBox | null)[]))
	})
	// #endif
}

export type Reading = { ok: boolean, detail: string }

// 216px 容器内，三个 80px 子项即使间距为零也会换行。
export function cellWidth(mode: string) { return mode === 'wrap' ? 80 : 52 }

// 相邻间距相同也可能整行错位，同时检查起点、对齐与容器边界。
export function readLane(boxes: (ElementBox | null)[], mode: string, gap: number): Reading | null {
	if (boxes.length !== 4 || boxes.some(box => !box || !Number.isFinite(box.left) || !Number.isFinite(box.top)
		|| !Number.isFinite(box.width) || !Number.isFinite(box.height) || box.width <= 0 || box.height <= 0)) return null
	const [area, a, b, c] = boxes as ElementBox[]
	const near = (n: number, target: number) => Math.abs(n - target) <= 1
	const dx = (p: ElementBox, q: ElementBox) => q.left - p.left - p.width
	const dy = (p: ElementBox, q: ElementBox) => q.top - p.top - p.height
	const px = (n: number) => Math.round(n * 10) / 10
	const column = mode === 'column'
	const wrap = mode === 'wrap'
	const first = column ? dy(a, b) : dx(a, b)
	const second = column || wrap ? dy(b, c) : dx(b, c)
	const aligned = (column ? near(b.left, a.left) : near(b.top, a.top))
		&& (column || wrap ? near(c.left, a.left) : near(c.top, a.top))
	const start = near(a.left, area.left) && near(a.top, area.top)
	const items = [a, b, c]
	const fits = items.every(box => box.left + box.width <= area.left + area.width + 1 && near(box.height, a.height))
		&& near(c.top + c.height, area.top + area.height)
	const unit = (area.width - 2 * gap) / 4
	const widths = mode === 'weight'
		? near(a.width, unit) && near(b.width, 2 * unit) && near(c.width, unit)
		: items.every(box => near(box.width, cellWidth(mode)))
	const ok = aligned && start && fits && widths && near(first, gap) && near(second, wrap ? gap / 2 : gap)
	let detail = wrap ? '横 ' + px(first) + ' · 纵 ' + px(second) : px(first) + ' / ' + px(second)
	if (mode === 'weight') detail = [a.width, b.width, c.width].map(px).join(' / ')
	return { ok, detail: detail + ' px' }
}
