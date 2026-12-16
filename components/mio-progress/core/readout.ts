import { computed, type Ref } from 'vue'
import { MIO_GAP_SM, MIO_GAP_XS, MIO_HIT_SIZE, MIO_TEXT_SM } from '@/utils/mio/tokens'
import { createTrackValueLayout, pushValue, valueGlyphs, type ValueEnd } from '@/shared/mio/track/readout'
import { useValueTransfer } from '@/shared/mio/track/readout-motion'

type ReadoutInput = {
	text: Readonly<Ref<string>>
	length: Readonly<Ref<number>>
	finger: Readonly<Ref<number | null>>
	breadth: Readonly<Ref<number>>
	opacity: Readonly<Ref<number>>
	pressable: Readonly<Ref<boolean>>
	trackInk: Readonly<Ref<string>>
	fillInk: Readonly<Ref<string>>
}

type Placement = ReturnType<typeof pushValue> & { finger: number | null, length: number, span: number }

/** 静止或重新按下时只保留当前端，旧的挤压量不带到下一次触摸。 */
function rest(side: ValueEnd, finger: number | null, length: number, span: number): Placement {
	return { side, finger, length, span, progress: null, remaining: 0 }
}

/** 按下时选远端，指腹接近读数内缘时才开始推字。窄轨保留中间一段稳定区。 */
function placeValue(finger: number, length: number, span: number, gap: number, previous?: Placement): Placement {
	if (previous?.finger == null) return rest(finger < length / 2 ? 'end' : 'start', finger, length, span)
	const distance = previous.side === 'start' ? finger : length - finger
	if (finger === previous.finger && length === previous.length) {
		if (span === previous.span) return previous
		// 新阶段的长文案延伸到指腹下方时，主动滑到空闲端。等宽的数值更新不触发。
		const free = length - distance - MIO_HIT_SIZE / 2
		if (previous.progress == null && span > previous.span && distance < span + gap && free >= span + gap) {
			const side = previous.side === 'start' ? 'end' : 'start'
			return { ...rest(side, finger, length, span), remaining: 1 }
		}
	}
	const travel = span + 2 * gap
	const reach = Math.min(length / 2 - gap, span + gap + MIO_HIT_SIZE / 2)
	if (reach <= 0) return rest(previous.side, finger, length, span)
	const room = travel - (reach - distance) * Math.max(1, travel / reach)
	return { ...pushValue(previous.side, room, travel), finger, length, span }
}

/** 两层读数共用位置、文字和穿越进度，按底轨和填充各自的前景色绘制。 */
export function useProgressReadout(input: ReadoutInput) {
	const visible = computed(() => Number.isFinite(input.opacity.value) && input.opacity.value > 0 && !!input.text.value)
	const layout = computed(() => {
		if (!visible.value) return null
		const text = input.text.value
		// 数字连同比较符一起保留。自定义文案中的数字可能是次数或时长，不能当作进度。
		const numeric = /^(?:[<>]=?|[≤≥])?\s*[+\-−]?\d+(?:[.,]\d+)?\s*[%％]?$/.test(text)
		return createTrackValueLayout(text, { compactText: numeric ? text : null })
	})
	const label = computed(() => {
		const width = input.length.value
		const length = Number.isFinite(width) && width > 0 ? width : Infinity
		// 可按压时优先预留换边空间。仅在单侧放不下紧凑数字时，允许它使用整轨净宽。
		const limit = input.pressable.value ? Math.max(3 * MIO_TEXT_SM, length / 2 - MIO_GAP_SM) : Infinity
		const available = Math.floor(length - 2 * MIO_GAP_XS)
		const current = layout.value?.(Math.min(available, Math.floor(limit)), available)
		return current ? { current, gap: Math.min(MIO_GAP_SM, (length - current.span) / 2) } : null
	})
	const placement = computed<Placement>(previous => {
		const finger = input.pressable.value ? input.finger.value : null
		const length = input.length.value
		if (finger == null || !Number.isFinite(finger) || !Number.isFinite(length) || length <= 0 || !label.value) {
			return rest(previous?.side ?? 'start', null, length, 0)
		}
		return placeValue(finger, length, label.value.current.span, label.value.gap, previous)
	})
	const transfer = useValueTransfer(computed(() => placement.value.finger == null ? null : placement.value))
	return computed(() => {
		const breadth = input.breadth.value
		if (!label.value || !Number.isFinite(breadth) || breadth < label.value.current.height) return []
		const { current, gap } = label.value
		const { text, width, height, small, ellipsis } = current
		const top = (breadth - height) / 2 + 'px'
		const travel = width + 2 * gap

		/** 按距离本端管口的深度同步移动、压缩和柔化每个字。 */
		const place = (side: ValueEnd, depth: number) => {
			const inset = gap - travel * depth
			const anchor = side === 'start' ? { left: inset + 'px' } : { right: inset + 'px' }
			const opacity = input.opacity.value * (1 - 0.35 * depth)
			const style = { ...anchor, top, width: width + 'px', height: height + 'px', opacity }
			const glyphs = valueGlyphs(current, side, depth, input.trackInk.value, gap)
			const fillGlyphs = input.trackInk.value === input.fillInk.value ? glyphs : valueGlyphs(current, side, depth, input.fillInk.value, gap)
			return { side, text, style, small, ellipsis, glyphs, fillGlyphs }
		}

		const position = transfer.value
		if (position == null) return [place(placement.value.side, 0)]
		return [place('start', position), place('end', 1 - position)]
	})
}
