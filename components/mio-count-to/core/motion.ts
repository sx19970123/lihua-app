import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import { decimalPlaces, formatNumber, splitNumber } from './format'
import { planRoll, restingColumns } from './roll'
import type { Column } from './roll'
import type { MioCountToProps } from '../types'

/** 管理目标值与正在显示的帧。首次挂载后只有 value 的变化启动新动画。 */
export function useNumberMotion(props: MioCountToProps, finish: () => void) {
	const text = ref('')
	const columns = shallowRef<Column[]>([])
	const playback = createSliderPlayback()
	const value = computed(() => Number.isFinite(props.value) ? props.value : 0)
	let target = Number.isFinite(props.from) ? props.from! : value.value
	let current = target
	let places = decimalPlaces(current)
	let hidden = false
	let playing = false

	// 落位时按目标重新格式化，清除过渡期间临时增加的小数位或列。
	function settle() {
		playing = false
		current = target
		places = decimalPlaces(target)
		if (props.mode === 'roll') columns.value = restingColumns(splitNumber(target, props))
		else text.value = formatNumber(target, props)
	}

	// 中途改值沿用上一段的显示精度，避免把插值的浮点尾数带入新动画。
	function countTo(next: number) {
		const start = current
		places = Math.max(places, decimalPlaces(next))
		const precision = Number.isFinite(props.precision) ? props.precision : places
		const format = { precision, minDigits: props.minDigits, separator: props.separator }
		return (p: number) => {
			current = start * (1 - p) + next * p
			text.value = formatNumber(current, format)
		}
	}

	// 只在目标变化时选定本次滚动方向，仍可见的目标字符从当前偏移回到中心。
	function rollTo(next: number) {
		const up = props.direction === 'up' || (props.direction !== 'down' && next > target)
		const sample = planRoll(columns.value, splitNumber(next, props), up ? 1 : -1)
		return (p: number) => { columns.value = sample(p) }
	}

	// 只为最新一次变化派发完成事件。页面隐藏时直接同步目标。
	function update(next: number) {
		if (next === target) return
		const roll = props.mode === 'roll'
		const duration = Number.isFinite(props.duration) ? props.duration! : roll ? 200 : 1000
		if (hidden || duration <= 0) {
			playback.cancel()
			target = next
			settle()
			if (!hidden) finish()
			return
		}
		const render = roll ? rollTo(next) : countTo(next)
		target = next
		playing = true
		playback.play(elapsed => {
			if (elapsed >= duration) return true
			if (elapsed > 0) render(1 - (1 - elapsed / duration) ** 3)
			return false
		}, () => {
			settle()
			finish()
		})
	}

	// 隐藏后取消旧帧，返回页面时从最新值继续。
	function setHidden(hide: boolean) {
		hidden = hide
		if (hidden) {
			playback.cancel()
			settle()
		}
	}

	settle()
	onMounted(() => update(value.value))
	// 同一帧从直接落位切回滚动时，先应用配置，再启动本次改值。
	const settings = computed(() => [props.mode, props.precision, props.minDigits, props.separator, props.duration])
	watch([value, settings], ([next, config], [, previous]) => {
		if (config !== previous) {
			const completed = playing && next === target
			playback.cancel()
			settle()
			if (completed) finish()
		}
		update(next)
	})
	onBeforeUnmount(playback.cancel)
	return { text, columns, setHidden }
}
