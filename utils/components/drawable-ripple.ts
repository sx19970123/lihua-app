// #ifdef APP-ANDROID
import { onBeforeUnmount } from 'vue'
import { pressDrawableRipple, releaseDrawableRipple } from '@/uni_modules/lihua-ripple'
import { findTouch, touchHasEnded } from './touch'

let nextLayerGroup = 0

/**
 * 在触区内放一个绝对定位、pointer-events: none 的反馈层。
 * 单个层用 ref，多行共用一组 layerId。radius 传 -1 时按高度取胶囊圆角。
 * 在已有触摸回调中调用 start/move/end，取消、禁用时调用 release。
 */
export function useDrawableRipple() {
	const prefix = 'app-drawable-ripple-' + (++nextLayerGroup) + '-'
	let element: UniElement | null = null
	let touchId: number | null = null
	let startX = 0
	let startY = 0

	function release() {
		const previous = element
		element = null
		touchId = null
		if (previous != null) releaseDrawableRipple(previous)
	}

	function start(touch: UniTouch, layer: UniElement | null, color: string, radius: number = 0,
		centered: boolean = false, opacity: number = 1): boolean {
		if (layer == null) return false
		const tint = /^#[0-9a-f]{3}$/i.test(color)
			? '#' + color.charAt(1).repeat(2) + color.charAt(2).repeat(2) + color.charAt(3).repeat(2)
			: color
		if (!/^#[0-9a-f]{6}$/i.test(tint)) return false
		release()
		if (!pressDrawableRipple(layer, touch.clientX, touch.clientY, tint, radius, centered, opacity)) return false
		element = layer
		touchId = touch.identifier
		startX = touch.screenX
		startY = touch.screenY
		return true
	}

	function move(event: UniTouchEvent) {
		const id = touchId
		if (id == null) return
		const touch = findTouch(event.touches, id)
		if (event.touches.length !== 1 || touch == null
			|| Math.abs(touch.screenX - startX) > 5 || Math.abs(touch.screenY - startY) > 5) release()
	}

	function end(event: UniTouchEvent) {
		const id = touchId
		if (id != null && touchHasEnded(event, id)) release()
	}

	onBeforeUnmount(release)

	return { start, move, end, release, layerId: (key: string): string => prefix + key }
}
// #endif
