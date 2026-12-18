import { computed } from 'vue'
// #ifdef APP-HARMONY
import { ref, watch } from 'vue'
import { clock } from '@/shared/mio/motion/core/clock'
import { MAX_VALUE_GLYPHS, type valueGlyphs } from '@/shared/mio/track/readout'
// #endif
import { MIO_HIT_SIZE } from '@/utils/mio/tokens'
import type { SliderProps } from '../../types'
import type { useSliderInteraction } from '../interaction'
import { SLIDER_METRICS, sliderShape } from '../layout'

type TrackState = Pick<ReturnType<typeof useSliderInteraction>,
	'active' | 'moving' | 'press' | 'focus' | 'stretch' | 'shift' | 'limit'>

/** 轨道和把手共用实时形状。需要提前挂载读数时，另用展开后的空间排字。 */
export function useSliderTrack(props: SliderProps, state: TrackState) {
	const { press, focus, stretch, shift, limit } = state
	const metrics = computed(() => SLIDER_METRICS[props.size ?? 'default'] ?? SLIDER_METRICS.default)
	const thickness = computed(() => Number.isFinite(props.trackSize) && props.trackSize! > 0
		? Math.min(MIO_HIT_SIZE, props.trackSize!) : metrics.value.track)
	const extension = computed(() => stretch.value - shift.value)
	function sample(progress: number) {
		return sliderShape(metrics.value.thumb, props.thumbShape === 'circle', thickness.value,
			progress, extension.value, limit.value)
	}

	// #ifdef APP-HARMONY
	// 鸿蒙 Vapor 同一帧增删子节点并改变父轨道尺寸，后续布局可能停在旧高度。
	// 先挂字位再展开，先收拢再卸载。只错开布局提交，手势与运动采样照常推进。
	const renderedFocus = ref<number | null>(null)
	watch(focus, (index, _, cleanup) => {
		const stop = clock.subscribe(() => {
			stop()
			renderedFocus.value = index
		})
		cleanup(stop)
	}, { flush: 'post' })
	const valueFocus = computed(() => focus.value ?? renderedFocus.value)
	const labelShape = computed(() => sample(1))
	const shape = computed(() => {
		if (props.showValue && renderedFocus.value == null) return sample(0)
		return press.value === 1 ? labelShape.value : sample(press.value)
	})
	// 切换规格后 Vapor 可能沿用前一条轨道的布局。手势或回弹中先保留当前节点。
	const trackKey = computed<string>(previous => {
		if (previous && (state.active.value != null || state.moving.value)) return previous
		return '/' + metrics.value.thumb + '/' + thickness.value
	})
	// #endif
	// #ifndef APP-HARMONY
	const shape = computed(() => sample(press.value))
	const labelShape = shape
	const valueFocus = computed(() => press.value > 0.45 ? focus.value : null)
	const trackKey = computed(() => '')
	// #endif
	return { metrics, thickness, extension, shape, labelShape, valueFocus, trackKey }
}

// #ifdef APP-HARMONY
type Readout = {
	small: boolean
	ellipsis: boolean
	glyphs: ReturnType<typeof valueGlyphs>
	style: Record<string, string | number>
}

/** 换边时最多同时显示两份读数。拖动途中改位数或换边会让 Vapor 停止更新轨道布局，
 *  因此从按住到回弹收拢都复用两组固定字位，只改变文本和样式。 */
export function createReadoutRows(props: SliderProps, digits: number) {
	const integer = !props.valueFormatter && [props.min, props.max, props.step].every(Number.isSafeInteger)
	const count = integer ? Math.min(digits, MAX_VALUE_GLYPHS) : MAX_VALUE_GLYPHS
	const blank = { char: '', style: { left: '0px', width: '0px' } }
	const cells = Array.from({ length: count }, () => blank)
	const hidden = { small: false, ellipsis: false, glyphs: cells, style: { opacity: 0 } }
	function row(key: number, item?: Readout) {
		if (!item) return { key, ...hidden }
		const glyphs = item.glyphs.length === count ? item.glyphs : cells.map((empty, i) => item.glyphs[i] ?? empty)
		return { key, small: item.small, ellipsis: item.ellipsis, style: item.style, glyphs }
	}
	return (items: Readout[]) => [row(0, items[0]), row(1, items[1])]
}
// #endif
