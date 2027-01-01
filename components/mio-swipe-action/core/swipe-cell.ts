import { computed, inject, onScopeDispose, provide, shallowRef, type ComputedRef } from 'vue'
import { MIO_LIST } from '@/shared/mio/list-context'
import { MIO_GAP_LG } from '@/utils/mio/tokens'
import type { SwipeContext } from '../swipe-context'

/** 普通列表按固定外壳登记一行。正文只贡献缩进和按压，操作区不参与行反馈。 */
export function useSwipeCell(ctx: SwipeContext, divider: ComputedRef<boolean>) {
	const anchor = shallowRef<UniElement | null>(null)
	const group = inject(MIO_LIST, null)
	if (!group || group.virtual.value) return { anchor }
	const line = group.useLine(anchor, defaultInset)
	if (!line) return { anchor }
	line.bottom = divider

	/** 自定义正文沿用列表的默认内距。 */
	function defaultInset() {
		return line?.above?.value === false ? false : MIO_GAP_LG
	}

	provide(MIO_LIST, {
		...group,
		/** 只让第一条正文复用外壳，替换插槽时释放旧行的引用和高亮。 */
		useLine(_, inset) {
			if (line.inset !== defaultInset) return
			line.inset = inset
			onScopeDispose(() => {
				group.paint(line, '')
				group.track(line)
				ctx.cancelRowPress = undefined
				line.inset = defaultInset
			})
			return line
		},
		/** 已移开的正文仍可点击，局部按压不延伸到操作区。 */
		paint(item, color) {
			if (!color || ctx.currentX === 0) group.paint(item, color)
		},
		/** 横向手势接管时可同步取消正文按压和迟到的点击。 */
		track(item, cancel) {
			ctx.cancelRowPress = cancel
			group.track(item, cancel)
		}
	})

	const rowClass = computed(() => {
		const card = group.variant.value === 'card'
		return {
			// #ifdef MP-WEIXIN
			'mio-list-anchor': true,
			// #endif
			// #ifdef APP
			'mio-swipe-grid': line.index != null,
			// #endif
			'mio-swipe-first': card && line.first,
			'mio-swipe-last': card && line.last
		}
	})
	return { anchor, line, rowClass }
}
