import { computed, getCurrentInstance, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import { COUNT_TO_INSTANT_KEY, COUNT_TO_REPEAT_KEY } from '@/shared/mio/count-to-context'
import type { Motion } from '@/shared/mio/motion/index'
import type { numberStyle } from '@/shared/mio/number-style'
import { useProgressVisibility } from '@/shared/mio/progress/visibility'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import { decimalPlaces, formatNumber, splitNumber, type NumberFormat } from './format'
import { createNumberPlayer } from './player'
import { planRoll, restingColumns, type Column } from './roll'
import type { MioCountToProps } from '../types'

type Display = string | Column[]

/** 目标均已静止。同样的字串也要核对位次，例如隐藏小数点时的个位和十分位。 */
function sameDisplay(a: Display, b: Display) {
	if (typeof a === 'string' || typeof b === 'string') return a === b
	return a.length === b.length && a.every((c, i) => c.key === b[i].key && c.layers[0].char === b[i].layers[0].char)
}

/** 实例管理数值，排版与动效偏好按字段继承。 */
export function useNumberMotion(props: MioCountToProps, style: Readonly<Ref<ReturnType<typeof numberStyle>>>,
	create: () => Motion, finish: () => void) {
	const config = useMioComponentConfig('countTo')
	const instant = inject(COUNT_TO_INSTANT_KEY, null)
	const repeating = inject(COUNT_TO_REPEAT_KEY, null)
	const reduced = useReducedMotion()
	const direct = computed(() => instant?.value || reduced.value || config.get('motion') === 'essential')
	const tabular = computed(() => props.tabularDigits ?? config.get('tabularDigits') ?? false)
	// Provider 可整体替换。只有最终显示格式发生变化才需要打断并重新排版。
	const format = computed<NumberFormat>(previous => {
		const { precision, minDigits } = props
		const separator = props.separator ?? config.get('separator') ?? ''
		const decimalSeparator = props.decimalSeparator ?? config.get('decimalSeparator') ?? '.'
		const trimTrailingZeros = props.trimTrailingZeros ?? config.get('trimTrailingZeros') ?? false
		if (previous && previous.precision === precision && previous.minDigits === minDigits &&
			previous.separator === separator && previous.decimalSeparator === decimalSeparator &&
			previous.trimTrailingZeros === trimTrailingZeros) return previous
		return { precision, minDigits, separator, decimalSeparator, trimTrailingZeros }
	})
	const value = computed(() => Number.isFinite(props.value) ? props.value : 0)
	const text = ref('')
	const columns = shallowRef<Column[]>([])
	const playing = ref(false)
	const viewport = shallowRef<UniElement | null>(null)
	const instance = getCurrentInstance()!
	const nodePrefix = 'mio-count-' + instance.uid + '-'
	const player = createNumberPlayer(create, () => config.get('frameRate'), style, columns, nodePrefix)
	const inView = useProgressVisibility(viewport, playing, instance.proxy, '.mio-count-to')
	let hidden = false
	const from = Number.isFinite(props.from) ? props.from! : value.value
	const initialSkip = from !== value.value && (direct.value || pageHidden())
	let target = initialSkip ? value.value : from
	let goal = display(target)
	let current = target
	let places = 0

	function pageHidden() {
		// #ifdef WEB
		if (typeof document !== 'undefined' && document.hidden) return true
		// #endif
		return hidden
	}

	/** 每次改值只排版一次目标，供判重、规划和最终落位共用。 */
	function display(n: number, previous?: Display): Display {
		if (props.mode !== 'roll') return formatNumber(n, format.value)
		return restingColumns(splitNumber(n, format.value), Array.isArray(previous) ? previous : undefined)
	}

	/** 到达目标时用原值重排，插值误差、临时精度和退场列都不会留到下一轮。 */
	function settle() {
		playing.value = false
		current = target
		if (typeof goal === 'string') {
			places = decimalPlaces(target)
			text.value = goal
			if (columns.value.length) columns.value = []
		} else columns.value = goal
	}

	function complete() {
		settle()
		if (!pageHidden()) finish()
	}

	/** 中途改值沿用上一段的显示精度，避免从插值的浮点尾数推断精度。 */
	function count(next: number) {
		places = Math.max(places, decimalPlaces(next))
		const options = { ...format.value, precision: Number.isFinite(props.precision) ? props.precision : places }
		player.count(current, next, options.precision === 0, value => {
			current = value
			text.value = formatNumber(current, options)
		}, complete)
	}

	/** 只有目标变化才起播。方向和刷新率在起播时读取，不打断进行中的一段。 */
	function update(next: number) {
		if (next === target) return
		const previous = target
		const previousGoal = goal
		target = next
		const nextGoal = display(next, previousGoal)
		const unchanged = sameDisplay(goal, nextGoal)
		if (!unchanged) goal = nextGoal
		if (pageHidden() || direct.value || !inView.value) {
			player.cancel()
			complete()
			return
		}
		if (unchanged) {
			if (!playing.value) complete()
			return
		}
		const rapid = playing.value || repeating?.() === true
		player.cancel(true)
		playing.value = true
		if (typeof goal === 'string') return count(next)
		const plan = planRoll(columns.value, goal, next - previous, {
			direction: props.direction ?? config.get('direction'),
			previous: rapid && typeof previousGoal !== 'string' ? previousGoal : undefined
		})
		player.roll(plan, complete)
	}

	function stopIfHidden() {
		if (playing.value && pageHidden()) {
			player.cancel()
			settle()
		}
	}

	function setHidden(hide: boolean) {
		hidden = hide
		stopIfHidden()
	}

	// Web 切换标签不一定触发页面隐藏。静止时只在改值前读一次可见性。
	// #ifdef WEB
	watch(playing, (active, _, cleanup) => {
		if (!active || typeof document === 'undefined') return
		document.addEventListener('visibilitychange', stopIfHidden)
		cleanup(() => document.removeEventListener('visibilitychange', stopIfHidden))
		stopIfHidden()
	}, { flush: 'post' })
	// #endif
	watch(inView, visible => {
		if (!visible && playing.value) {
			player.cancel()
			complete()
		}
	})
	settle()
	onMounted(() => {
		if (initialSkip && !pageHidden() && target === value.value) finish()
		else update(value.value)
	})
	watch([value, format, () => props.mode, direct], ([next, options, mode, skip], [, oldOptions, oldMode]) => {
		if (options !== oldOptions || mode !== oldMode || (skip && playing.value)) {
			const completed = playing.value && next === target
			player.cancel()
			if (options !== oldOptions || mode !== oldMode) goal = display(target)
			settle()
			if (completed && !pageHidden()) finish()
		}
		update(next)
	})
	onBeforeUnmount(player.dispose)
	return { text, columns, tabular, viewport, nodes: player.nodes, nodePrefix, setHidden }
}
