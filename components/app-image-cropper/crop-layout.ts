import type { CropRect } from './geometry'

/** 将舞台像素矩形转成视图定位样式。 */
export function box(rect: CropRect): string {
	return 'left:' + rect.x + 'px;top:' + rect.y + 'px;width:' + rect.width + 'px;height:' + rect.height + 'px;'
}

/** 为四片遮罩直接设置位置和主题底色。 */
export function shadeBoxes(frame: CropRect, width: number, height: number, color: string) {
	const right = frame.x + frame.width
	const bottom = frame.y + frame.height
	const fill = 'background-color:' + color + ';'
	return {
		top: box({ x: 0, y: 0, width, height: frame.y }) + fill,
		left: box({ x: 0, y: frame.y, width: frame.x, height: frame.height }) + fill,
		right: box({ x: right, y: frame.y, width: Math.max(0, width - right), height: frame.height }) + fill,
		bottom: box({ x: 0, y: bottom, width, height: Math.max(0, height - bottom) }) + fill
	}
}
