import type { ImageCropperProps } from '../types'

export type CropOption = { id: string; label: string; aspect: number }

/** 生成当前可用的比例列表，跳过无效和重复的自定义比例。 */
export function cropOptions(props: ImageCropperProps): CropOption[] {
	const items: CropOption[] = []
	if (props.showOriginal) items.push({ id: 'original', label: '原始比例', aspect: 0 })
	if (props.showFree) items.push({ id: 'free', label: '自由格式', aspect: 0 })
	if (props.showSquare) items.push({ id: 'square', label: '正方形', aspect: 1 })
	const used = new Set(['original', 'free', 'square'])
	for (const item of props.ratios ?? []) {
		const aspect = item.width / item.height
		if (item.id.length === 0 || used.has(item.id) || item.width <= 0 || item.height <= 0 ||
			!Number.isFinite(aspect) || aspect <= 0) continue
		used.add(item.id)
		items.push({ id: item.id, label: item.label, aspect })
	}
	return items
}
