import { computed, nextTick } from 'vue'
import type { MioTagGroupProps, TagGroupValue, TagOption, TagValue } from '../types'

/** 数量取非负整数，缺省和非法值沿用对应边界。 */
function countLimit(value: number | undefined, fallback: number): number {
	return value != null && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback
}

/** 只接收字符串或有限数字，保留空串和数字零。 */
function isTagValue(value: unknown): value is TagValue {
	return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

/** 可见选项与跨页选中值分别维护，界面只显示父级确认的值。 */
export function useTagGroupSelection(props: Readonly<MioTagGroupProps>, submit: (next: TagGroupValue) => void) {
	const options = computed(() => {
		const byValue = new Map<TagValue, TagOption>()
		for (const option of props.options) {
			const value = option.value
			if (isTagValue(value) && !byValue.has(value)) byValue.set(value, option)
		}
		return byValue
	})
	const selected = computed(() => {
		const value = props.modelValue
		const values = new Set<TagValue>()
		if (props.multiple) {
			if (Array.isArray(value)) {
				for (const item of value) if (isTagValue(item)) values.add(item)
			}
		} else if (isTagValue(value)) {
			values.add(value)
		}
		return values
	})
	const max = computed(() => countLimit(props.max, Infinity))
	const min = computed(() => Math.min(countLimit(props.min, 0), max.value))

	/** 达到上限时禁止新增，达到下限时保留已选项的正常外观。 */
	function atLimit(checked: boolean, count: number): boolean {
		return !!props.multiple && (checked ? count <= min.value : count >= max.value)
	}

	const atMax = computed(() => atLimit(false, selected.value.size))
	const atMin = computed(() => atLimit(true, selected.value.size))
	// 只在选项列表变化时重建行。插槽按项读取选中态，改选不重建整组 SpaceItem。
	const uniqueOptions = computed(() => Array.from(options.value, ([value, option]) => {
		const checked = computed(() => selected.value.has(value))
		return {
			// iOS Vapor 重排时会混用数字和同名字符串的节点。渲染键区分类型，事件保留原值。
			key: (typeof value === 'number' ? 'n:' : 's:') + value,
			value, option,
			get checked() { return checked.value },
			get disabled() { return props.disabled || option.disabled || (!checked.value && atMax.value) },
			get readonly() { return props.readonly || option.readonly || (checked.value && atMin.value) }
		}
	}))

	// 同轮点按接续上一次请求。父级回写或拒绝后，下一轮重新以受控值为准。
	let pending: { base: Set<TagValue>, next: Set<TagValue> } | undefined

	/** 提交前重新检查当前页、锁定状态和数量，防止过期点击绕过限制。 */
	function onCheckedChange(value: TagValue, checked: boolean) {
		const option = options.value.get(value)
		if (!option || props.disabled || props.readonly || option.disabled || option.readonly) return
		const base = selected.value
		const current = pending?.base === base ? pending.next : base
		const wasChecked = current.has(value)
		if (wasChecked === checked || atLimit(wasChecked, current.size)) return
		if (!props.multiple && !checked && !props.allowDeselect) return

		const next = props.multiple ? new Set(current) : new Set<TagValue>()
		if (checked) next.add(value)
		else next.delete(value)
		pending = { base, next }
		submit(props.multiple ? Array.from(next) : checked ? value : null)
		nextTick(() => {
			if (pending?.next === next) pending = undefined
		})
	}

	return { uniqueOptions, onCheckedChange }
}
