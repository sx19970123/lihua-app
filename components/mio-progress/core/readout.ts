import { computed, type Ref } from 'vue'
import { MIO_GAP_SM, MIO_HIT_SIZE, MIO_TEXT_SM } from '@/utils/mio/tokens'
import { createTrackValueLayout, pushValue, valueGlyphs, type ValueEnd } from '@/shared/mio/track/readout'
import { useValueTransfer } from '@/shared/mio/track/readout-motion'

type ReadoutInput = {
	text: Readonly<Ref<string>>
	length: Readonly<Ref<number>>
	finger: Readonly<Ref<number | null>>
	breadth: Readonly<Ref<number>>
	opacity: Readonly<Ref<number>>
	trackInk: Readonly<Ref<string>>
	fillInk: Readonly<Ref<string>>
}

type Placement = ReturnType<typeof pushValue> & { finger: number | null, length: number }

/** 静止或重新按下时只保留当前端，旧的挤压量不带到下一次触摸。 */
function rest(side: ValueEnd, finger: number | null, length: number): Placement {
	return { side, finger, length, progress: null, remaining: 0 }
}

/** 按下时选远端，指腹接近读数内缘时才开始推字。窄轨保留中间一段稳定区。 */
function placeValue(finger: number, length: number, span: number, previous?: Placement): Placement {
	if (previous?.finger == null) return rest(finger < length / 2 ? 'end' : 'start', finger, length)
	// 仅内容更新时不换端。若容器收窄到指腹下方，仍需重新避让。
	if (finger === previous.finger && length === previous.length) return previous
	const travel = span + 2 * MIO_GAP_SM
	const reach = Math.min(length / 2 - MIO_GAP_SM, span + MIO_GAP_SM + MIO_HIT_SIZE / 2)
	if (reach <= 0) return rest(previous.side, finger, length)
	const distance = previous.side === 'start' ? finger : length - finger
	const room = travel - (reach - distance) * Math.max(1, travel / reach)
	return { ...pushValue(previous.side, room, travel), finger, length }
}

/** 两层读数共用位置、文字和穿越进度，按底轨和填充各自的前景色绘制。 */
export function useProgressReadout(input: ReadoutInput) {
	const visible = computed(() => Number.isFinite(input.opacity.value) && input.opacity.value > 0 && !!input.text.value)
	const layout = computed(() => {
		if (!visible.value) return null
		const text = input.text.value
		// 两端的小数读数在窄轨上也要保留比较符，不能把 <1% 简写成 1%。
		const compactText = /^[<>]\d+%$/.test(text) ? text : undefined
		return createTrackValueLayout(text, { compactText })
	})
	const label = computed(() => {
		const width = input.length.value
		if (!Number.isFinite(width) || width <= 0) return layout.value?.(Infinity)
		// 给长文案留出换边空间，窄容器优先保留百分比和三个字的阶段读数。
		const capacity = Math.min(width - 2 * MIO_GAP_SM, Math.max(3 * MIO_TEXT_SM, width / 2 - MIO_GAP_SM))
		return layout.value?.(Math.floor(capacity))
	})
	const placement = computed<Placement>(previous => {
		const finger = input.finger.value
		const length = input.length.value
		if (finger == null || !Number.isFinite(finger) || !Number.isFinite(length) || length <= 0 || !label.value) {
			return rest(previous?.side ?? 'start', null, length)
		}
		return placeValue(finger, length, label.value.span, previous)
	})
	const transfer = useValueTransfer(computed(() => placement.value.finger == null ? null : placement.value))
	return computed(() => {
		const current = label.value
		const breadth = input.breadth.value
		if (!current || !Number.isFinite(breadth) || breadth < current.height) return []
		const { text, width, height, small, ellipsis } = current
		const top = (breadth - height) / 2 + 'px'
		const travel = width + 2 * MIO_GAP_SM

		/** 按距离本端管口的深度同步移动、压缩和柔化每个字。 */
		const place = (side: ValueEnd, depth: number) => {
			const inset = MIO_GAP_SM - travel * depth + 'px'
			const anchor = side === 'start' ? { left: inset } : { right: inset }
			const opacity = input.opacity.value * (1 - 0.35 * depth)
			const style = { ...anchor, top, width: width + 'px', height: height + 'px', opacity }
			const glyphs = valueGlyphs(current, side, depth, input.trackInk.value)
			const fillGlyphs = input.trackInk.value === input.fillInk.value ? glyphs : valueGlyphs(current, side, depth, input.fillInk.value)
			return { side, text, style, small, ellipsis, glyphs, fillGlyphs }
		}

		const position = transfer.value
		if (position == null) return [place(placement.value.side, 0)]
		return [place('start', position), place('end', 1 - position)]
	})
}
