import { computed, ref, watch } from 'vue'
import type { StepperProps, StepperEmit } from '../types'
import { createStepperScale, stepperText } from './scale'

/** 三种外观共用已确认的数值。编辑草稿不写入模型。 */
export function useStepperModel(props: StepperProps, emit: StepperEmit) {
	const scale = computed(() => createStepperScale(props))
	const value = ref(scale.value.snap(props.modelValue ?? scale.value.min))
	// 小数档位保留相同位数，末段上限可能比步长更精细。
	const precision = computed(() => Math.max(scale.value.precision, stepperText(value.value).split('.')[1]?.length ?? 0))
	const locked = computed(() => !!props.disabled || !!props.readonly)
	const canEdit = computed(() => !locked.value && !!props.editable)
	const editing = ref(false)
	const draft = ref('')
	const selectionEnd = ref(0)
	const rollMs = ref(0)
	const duration = computed(() => props.animated ? rollMs.value : 0)
	const atMin = computed(() => value.value <= scale.value.min)
	const atMax = computed(() => value.value >= scale.value.max)
	let focused = false

	/** 到达边界时只停止相应方向。 */
	function allowed(direction: -1 | 1) {
		return !locked.value && !(direction < 0 ? atMin.value : atMax.value)
	}

	/** 仅向宿主发送经过校正且确实变化的值。 */
	function update(next: number, ms: number) {
		if (next === value.value) return false
		rollMs.value = ms
		value.value = next
		emit('update:modelValue', next)
		return true
	}

	/** 连续加减的动画在下一次步进前结束。 */
	function advance(direction: -1 | 1, repeating: boolean) {
		return allowed(direction) && update(scale.value.move(value.value, direction), repeating ? 110 : 180)
	}

	/** 同值、取消编辑和父级同步都不提交 change。 */
	function commit(initial: number) {
		if (value.value !== initial) emit('change', value.value)
	}

	/** 首次聚焦时选中完整数值，单位始终留在输入框外。 */
	function beginEdit() {
		if (!canEdit.value || editing.value) return
		const [whole, fraction = ''] = stepperText(value.value).split('.')
		draft.value = precision.value ? whole + '.' + fraction.padEnd(precision.value, '0') : whole
		selectionEnd.value = draft.value.length
		editing.value = true
	}

	/** 焦点通知与真实的输入聚焦配对。 */
	function onFocus() {
		if (!editing.value || focused) return
		focused = true
		emit('focus')
	}

	/** 用户输入后不再强制全选。 */
	function onInput(event: UniInputEvent) {
		if (!editing.value || !canEdit.value) return
		selectionEnd.value = -1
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
			update(scale.value.parse(text ?? draft.value, previous), 0)
			commit(previous)
		}
		if (focused) emit('blur')
		focused = false
	}

	watch(canEdit, enabled => { if (!enabled) finishEdit(false) })
	return { scale, value, precision, locked, canEdit, editing, draft, selectionEnd, rollMs, duration, atMin, atMax,
		allowed, advance, commit, beginEdit, onFocus, onInput, finishEdit }
}
