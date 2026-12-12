import type { CropRect } from './geometry'

/** 像素值保留三位小数。 */
function px(value: number) {
	return Math.round(value * 1000) / 1000 + 'px'
}

/** 将舞台像素矩形转成视图定位样式。 */
export function box(rect: CropRect): string {
	return 'left:' + px(rect.x) + ';top:' + px(rect.y) + ';width:' + px(rect.width) + ';height:' + px(rect.height) + ';'
}

/** 遮罩边框比裁剪框多压的宽度：原生端把位置取整到整像素后，洞口仍落在清晰图之内。 */
const overlap = 1

/** 边框宽度下限为 0：负值会让整条边框声明失效。 */
function edge(value: number) {
	return Math.max(0, value) + 'px;'
}

/** 写出铺满舞台的单个遮罩：四条边框盖住裁剪框外的照片，框内是透明的内容区。 */
export function shadeBox(frame: CropRect, width: number, height: number, color: string) {
	return 'left:0;top:0;width:' + width + 'px;height:' + height + 'px;border-style:solid;border-color:' + color + ';' +
		'border-top-width:' + edge(frame.y + overlap) + 'border-right-width:' + edge(width - frame.x - frame.width + overlap) +
		'border-bottom-width:' + edge(height - frame.y - frame.height + overlap) + 'border-left-width:' + edge(frame.x + overlap)
}
