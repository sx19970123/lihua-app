import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { StepperProps, StepperEmit } from '../types'
import { createStepperScale, stepperText } from './scale'

/** 三种外观共用已确认的数值。编辑草稿不写入模型。 */
export function useStepperModel(props: StepperProps, emit: StepperEmit) {
	const scale = computed(() => createStepperScale(props))
	// 未绑定时本地保存。绑定后可以连续请求下一档，画面只显示父级接受的值。
	const requested = ref(scale.value.snap(props.modelValue ?? scale.value.min))
	const value = computed(() => props.modelValue == null ? requested.value : scale.value.snap(props.modelValue))
	// 小数档位保留相同位数，末段上限可能比步长更精细。
	const decimal = computed(() => stepperText(value.value, scale.value.step).split('.'))
	const precision = computed(() => Math.max(scale.value.precision, decimal.value[1]?.length ?? 0))
	const valueText = computed(() => {
		const [whole, fraction = ''] = decimal.value
		return precision.value ? whole + '.' + fraction.padEnd(precision.value, '0') : whole
	})
	const locked = computed(() => !!props.disabled || !!props.readonly)
	const canEdit = computed(() => !locked.value && !!props.editable)
	const editing = ref(false)
	const draft = ref('')
	const rollMs = ref(0)
	const duration = computed(() => props.animated ? rollMs.value : 0)
	// 输入只预览按键边界。无效草稿和空输入仍按原值预判。
	const preview = computed(() => editing.value ? scale.value.parse(draft.value, value.value) : value.value)
	const atMin = computed(() => preview.value <= scale.value.min)
	const atMax = computed(() => preview.value >= scale.value.max)
	const enteredZero = ref(false)
	let focused = false
	let disposed = false
	let submission = 0
	onBeforeUnmount(() => { disposed = true })

	/** 到达边界时只停止相应方向。 */
	function allowed(direction: -1 | 1) {
		return !locked.value && (direction < 0 ? requested.value > scale.value.min : requested.value < scale.value.max)
	}

	/** 仅向宿主发送经过校正且确实变化的值。 */
	function update(next: number, ms: number) {
		if (next === requested.value) return false
		rollMs.value = ms
		requested.value = next
		emit('update:modelValue', next)
		return true
	}

	/** 连续加减的动画在下一次步进前结束。 */
	function advance(direction: -1 | 1, repeating: boolean) {
		if (!allowed(direction)) return false
		enteredZero.value = false
		return update(scale.value.move(requested.value, direction), repeating ? 110 : 180)
	}

	/** 受控更新等父级回写后再结算。拒绝时恢复按键起点，不提交未接受的值。 */
	function commit(initial: number, done?: (changed: boolean) => void) {
		const turn = ++submission
		function finish() {
			if (disposed) return
			const changed = turn === submission && value.value !== initial
			if (turn === submission) requested.value = value.value
			if (changed) emit('change', value.value)
			done?.(changed)
		}
		if (requested.value === value.value) finish()
		else nextTick(finish)
	}

	/** 只在进入编辑时填入当前数字，光标和选区交给输入框。 */
	function beginEdit() {
		if (!canEdit.value || editing.value) return
		draft.value = valueText.value
		editing.value = true
	}

	/** 焦点通知与真实的输入聚焦配对。 */
	function onFocus() {
		if (!editing.value || focused) return
		focused = true
		emit('focus')
	}

	function onInput(event: UniInputEvent) {
		if (!editing.value || !canEdit.value) return
		draft.value = event.detail.value
	}

	/** 确认和失焦只处理一次。优先使用事件终值，避免输入节流漏掉末位。 */
	function finishEdit(save: boolean, text?: string) {
		if (!editing.value) return
		editing.value = false
		const previous = value.value
		if (save && canEdit.value) {
			// Web 按加减键早于 blur，最后一次 input 还可能在节流队列中。
			// #ifdef WEB
			if (text == null && focused && typeof document !== 'undefined' && document.activeElement instanceof HTMLInputElement) {
				text = document.activeElement.value
			}
			// #endif
			const next = scale.value.parse(text ?? draft.value, previous)
			enteredZero.value = next === 0
			update(next, 0)
			commit(previous, focused ? () => emit('blur') : undefined)
		} else if (focused) emit('blur')
		focused = false
	}

	watch(canEdit, enabled => { if (!enabled) finishEdit(false) })
	return { scale, value, requested, valueText, precision, locked, canEdit, editing, draft, enteredZero, rollMs, duration, atMin, atMax,
		allowed, advance, commit, beginEdit, onFocus, onInput, finishEdit }
}
