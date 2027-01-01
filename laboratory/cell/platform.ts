import { readElementRect, type ElementBox } from '@/utils/mio/components/measure'

/** 仅供实验页核对网格，布局和触摸不依赖读数。 */
export async function measureGrid(root: UniElement | null) {
	// #ifdef MP-WEIXIN
	return new Promise<(ElementBox | null)[]>(resolve => {
		const query = uni.createSelectorQuery()
		query.select('.grid-page >>> .mio-cell-group').boundingClientRect()
		query.selectAll('.grid-page >>> .mio-press-cell').boundingClientRect()
		query.selectAll('.grid-page >>> .mio-cell-track').boundingClientRect()
		query.exec(boxes => resolve([boxes[0], ...(boxes[1] ?? []), ...(boxes[2] ?? [])]))
	})
	// #endif
	// #ifndef MP-WEIXIN
	if (!root) return []
	return Promise.all([root, ...Array.from(root.children)].map(readElementRect))
	// #endif
}
