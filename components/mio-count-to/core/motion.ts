import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch, type ComponentInternalInstance, type Ref } from 'vue'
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

type NumberHost = {
	instance: ComponentInternalInstance
	hidden: Readonly<Ref<boolean>>
	create: () => Motion
	finish: () => void
}

/** 实例管理数值，排版与动效偏好按字段继承。 */
export function useNumberMotion(props: MioCountToProps, style: Readonly<Ref<ReturnType<typeof numberStyle>>>,
	{ instance, hidden, create, finish }: NumberHost) {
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
	const viewport = shallowRef<UniElement | null>(null)
	const nodePrefix = 'mio-count-' + instance.uid + '-'
	const player = createNumberPlayer(create, () => config.get('frameRate'), style, columns, nodePrefix, settle)
	const inView = useProgressVisibility(viewport, player.playing, instance.proxy, '.mio-count-to')
	const from = Number.isFinite(props.from) ? props.from! : value.value
	const initialSkip = from !== value.value && (direct.value || pageHidden())
	let target = initialSkip ? value.value : from
	let goal = display(target)
	let current = target
	let places = 0

	/** 浏览器切换标签时不一定触发页面隐藏。 */
	function pageHidden() {
		// #ifdef WEB
		if (typeof document !== 'undefined' && document.hidden) return true
		// #endif
		return hidden.value
	}

	/** 每次改值只排版一次目标，供判重、规划和最终落位共用。 */
	function display(n: number, previous?: string | Column[]) {
		if (props.mode !== 'roll') return formatNumber(n, format.value)
		return restingColumns(splitNumber(n, format.value), Array.isArray(previous) ? previous : undefined)
	}

	/** 统一显示精确目标。首次排版、旧值被替换或页面隐藏时静默落位。 */
	function settle(notify = true) {
		player.cancel()
		current = target
		if (typeof goal === 'string') {
			places = decimalPlaces(target)
			text.value = goal
			if (columns.value.length) columns.value = []
		} else columns.value = goal
		if (notify && !pageHidden()) finish()
	}

	/** 中途改值沿用上一段的显示精度，避免从插值的浮点尾数推断精度。 */
	function count(next: number) {
		places = Math.max(places, decimalPlaces(next))
		const options = { ...format.value, precision: Number.isFinite(props.precision) ? props.precision : places }
		player.count(current, next, options.precision === 0, value => {
			current = value
			text.value = formatNumber(current, options)
		})
	}

	/** 只有目标变化才起播。方向和刷新率在起播时读取，不打断进行中的一段。 */
	function update(next: number) {
		if (next === target) return
		const previous = target
		const previousGoal = goal
		target = next
		goal = display(next, previousGoal)
		if (pageHidden() || direct.value || !inView.value) return settle()
		if (goal === previousGoal) {
			if (!player.playing.value) settle()
			return
		}
		const rapid = player.playing.value || repeating?.() === true
		player.cancel(true)
		if (typeof goal === 'string') return count(next)
		player.roll(planRoll(columns.value, goal, next - previous, {
			direction: props.direction ?? config.get('direction'),
			previous: rapid && Array.isArray(previousGoal) ? previousGoal : undefined
		}))
	}

	/** 后台取消播放，返回页面不补发完成事件。 */
	function stopIfHidden() {
		if (player.playing.value && pageHidden()) settle(false)
	}

	watch(hidden, stopIfHidden, { flush: 'sync' })
	// #ifdef WEB
	// 只在播放期间监听标签切换。
	watch(player.playing, (active, _, cleanup) => {
		if (!active || typeof document === 'undefined') return
		document.addEventListener('visibilitychange', stopIfHidden)
		cleanup(() => document.removeEventListener('visibilitychange', stopIfHidden))
		stopIfHidden()
	}, { flush: 'post' })
	// #endif
	watch(inView, visible => {
		if (!visible && player.playing.value) settle()
	})
	settle(false)
	onMounted(() => {
		if (initialSkip && !pageHidden() && target === value.value) finish()
		else update(value.value)
	})
	watch([value, format, () => props.mode, direct], ([next, options, mode, skip], [, oldOptions, oldMode]) => {
		// 换格式时从旧目标重新排版。同一批还有新值时，只完成新值。
		const reformat = options !== oldOptions || mode !== oldMode
		const completing = player.playing.value && next === target
		if (reformat) goal = display(target)
		if (reformat || (skip && completing)) settle(completing)
		update(next)
	})
	onBeforeUnmount(player.dispose)
	return { text, columns, tabular, viewport, nodes: player.nodes, nodePrefix }
}
