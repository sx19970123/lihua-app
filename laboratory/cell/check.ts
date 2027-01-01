import type { ElementBox } from '@/utils/mio/components/measure'

/** 原始顺序是容器、插槽行、独立轨道。不要按坐标排序，以便发现换序错误。 */
export function checkGrid(input: (ElementBox | null)[], count: number, thickness: number) {
	if (!count || input.length !== count * 2 || input.some(box => !box || !Number.isFinite(box.top)
		|| !(box.width > 0) || !(box.height > 0))) return { ok: false, text: '未读到完整节点，请用 4 px 目测边界' }
	const [group, ...children] = input as ElementBox[]
	const rows = children.slice(0, count)
	const edges = children.slice(count)
	const tolerance = Math.min(0.4, thickness / 2)
	const near = (a: number, b: number) => Math.abs(a - b) <= tolerance
	const bottom = (box: ElementBox) => box.top + box.height
	const extra = group.height - rows.reduce((sum, row) => sum + row.height, 0)
	const aligned = near(rows[0].top, group.top) && near(bottom(rows[count - 1]), bottom(group))
		&& children.every(box => near(box.left, group.left) && near(box.width, group.width))
		&& edges.every((edge, i) => near(edge.top, bottom(rows[i])) && near(edge.height, thickness)
			&& near(bottom(edge), rows[i + 1].top))
	return { ok: aligned, text: '组高 ' + Number(group.height.toFixed(2)) + ' px · 分隔占高 ' + Number(extra.toFixed(2)) + ' px' }
}
