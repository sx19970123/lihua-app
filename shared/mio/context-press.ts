import { nextTick, shallowReactive, toRaw, watch } from 'vue'
import type { Ref, StyleValue } from 'vue'
import { normalizeStyleObject } from '@/utils/mio/components/style'
import { findTouch, touchHasEnded } from '@/utils/mio/components/touch'
import { PREVIEW_SLOP } from './popover/hold'

type Binding = {
	start(value: unknown, previewRadius?: number): boolean
	end(): void
	detach(): void
}
export type BindContext = (element: UniElement, suppress: () => void) => Binding | null

/** 百分比和未解析的 CSS 变量不能作为逻辑像素传入 UIKit。 */
function pixels(value?: string | number) {
	if (value == null || value === '') return
	const radius = typeof value === 'number' ? value : Number(value.trim().replace(/px$/, ''))
	return Number.isFinite(radius) && radius >= 0 ? radius : undefined
}

// 只登记主动接入的菜单，触发器和共享宿主可以按任意顺序挂载。
const sources = shallowReactive(new WeakMap<object, BindContext>())

/** 以原始控制器为键，兼容页面和子组件拿到不同的 Vue 代理。 */
export function registerContext(controller: object, bind: BindContext) {
	const key = toRaw(controller)
	sources.set(key, bind)
	return () => {
		if (sources.get(key) === bind) sources.delete(key)
	}
}

/** 每个触发器只绑定交互。列表项换人、禁用或离开页面时撤销旧视图的绑定。 */
export function useContextPress(props: { popover: object, value: unknown, rootStyle?: StyleValue, rootClass?: string },
	anchor: Ref<UniElement | null>, disabled: Readonly<Ref<boolean>>, suppress: () => void) {
	let binding: Binding | null = null
	let pressed: { id: number, x: number, y: number } | null = null
	/** 普通预览没有注册原生菜单，无需为列表中的每张卡订阅禁用状态。 */
	function nativeBinding() {
		const bind = sources.get(toRaw(props.popover))
		return bind != null && !disabled.value ? bind : undefined
	}
	watch([nativeBinding, anchor, () => props.value],
		([bind, element], _old, cleanup) => {
			if (bind == null || element == null) return
			let attached = true
			binding = bind(element, suppress)
			// 列表初次提交时原生视图可能晚一轮可用，只补试一次，不为每张卡片启动计时器。
			if (binding == null) nextTick(() => {
				if (attached) binding = bind(element, suppress)
			})
			cleanup(() => {
				attached = false
				if (pressed != null) suppress()
				pressed = null
				const previous = binding
				binding = null
				previous?.detach()
			})
		}, { flush: 'post' })

	/** 只读取本次按下的触发器。内联圆角可直接使用，类名里的圆角由 App 解析。 */
	function previewRadius() {
		if (props.rootStyle == null && !props.rootClass) return
		if (props.rootStyle != null) {
			const style = normalizeStyleObject(props.rootStyle)
			const radius = pixels(style.borderRadius ?? style['border-radius'])
			if (radius != null) return radius
		}
		try {
			const style = anchor.value?.style
			if (style != null) return pixels(style.getPropertyValue('border-radius')) ??
				pixels(style.getPropertyValue('border-top-left-radius'))
		} catch { /* 视图尚未就绪时由原生图层提供轮廓。 */ }
	}

	/** 只判断框架之后补发的点击是否有效，滑动本身始终由 UIKit 处理。 */
	function move(event: UniTouchEvent) {
		if (pressed == null) return
		const point = findTouch(event.changedTouches, pressed.id) ?? findTouch(event.touches, pressed.id)
		if (point != null && (Math.abs((point.screenX ?? point.clientX) - pressed.x) > PREVIEW_SLOP ||
			Math.abs((point.screenY ?? point.clientY) - pressed.y) > PREVIEW_SLOP)) suppress()
	}

	return {
		start(point: UniTouch) {
			// 原生菜单收起时可能缺少松手事件，本次回退自绘前先清掉旧触点。
			pressed = null
			if (!binding?.start(props.value, previewRadius())) return false
			pressed = { id: point.identifier, x: point.screenX ?? point.clientX, y: point.screenY ?? point.clientY }
			return true
		},
		// 宿主负责收起原生菜单，触发器只丢弃未结束的触点。
		suspend() { pressed = null },
		move,
		end(event: UniTouchEvent) {
			if (pressed == null || !touchHasEnded(event, pressed.id)) return false
			if (event.touches.length) suppress()
			move(event)
			pressed = null
			binding?.end()
			return true
		}
	}
}
