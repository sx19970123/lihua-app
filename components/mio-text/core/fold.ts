import { computed, ref, watch, type Ref } from 'vue'
import type { MioCollapseFrame } from '@/components/mio-collapse/types'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { TextLayout, TextOptions } from './truncate'

/** 沿用收起时的实际高度。先隐去多出的文字，再在原位显现省略号和操作。 */
export function useTextFold(props: { options: TextOptions }, layout: Ref<TextLayout | null>,
	expanded: Readonly<Ref<boolean>>, motion: Readonly<Ref<MioMotion | undefined>>) {
	const changing = ref(false)
	const folded = ref(false)
	const fade = ref(1)
	let swapDistance = 0

	watch([layout, expanded], ([result, open], [previous, wasOpen]) => {
		changing.value = result != null && result === previous && open !== wasOpen
			&& result.expandedHeight > result.collapsedHeight
		reset()
	})

	/** 取消过渡时立即还原整段文字。 */
	function reset() {
		swapDistance = 0
		folded.value = false
		fade.value = 1
	}

	// 文字交接时仍把全文高度交给 Collapse，避免途中修改高度轨道的起点。
	const showFull = computed(() => expanded.value || (changing.value && motion.value !== 'essential'))
	const closing = computed(() => showFull.value && !expanded.value)
	const opacity = computed(() => closing.value ? fade.value : 1)
	const visible = computed(() => {
		const result = layout.value
		if (!result) return { body: props.options.text, action: '' }
		return showFull.value && !folded.value ? result.expanded : result.collapsed
	})
	// iOS 切换主题后，空的行内节点可能保留上次的字色。等渐隐样式就绪再拆出尾文。
	const fading = computed(() => opacity.value < 1)
	const prefix = computed(() => fading.value && layout.value ? layout.value.prefix : visible.value.body)
	const suffix = computed(() => fading.value ? visible.value.body.slice(prefix.value.length) : '')

	/** 从本轮起点计算剩余行程，快速折返也能完整交接。 */
	function onFrame({ phase, height, targetHeight }: MioCollapseFrame) {
		if (!closing.value || !layout.value) return
		if (phase === 'start') {
			// 默认弹簧剩余约 1/9 时交接。长文最多提前半行，避免裁切区内留出大段空白。
			swapDistance = Math.min((height - targetHeight) / 9, layout.value.lineHeight / 2)
			return
		}
		if (phase === 'cancel') return reset()
		// 对剩余比例开方，给弹簧减速段留出渐显时间。两段在透明处交接。
		const remaining = phase === 'end' || swapDistance <= 0 ? 0 : Math.max(0, height - targetHeight) / swapDistance
		const amount = Math.sqrt(remaining) - 1
		const alpha = Math.min(1, Math.abs(amount))
		folded.value = amount <= 0
		fade.value = alpha * alpha * (3 - 2 * alpha)
	}

	return { changing, showFull, visible, prefix, suffix, opacity, onFrame }
}
