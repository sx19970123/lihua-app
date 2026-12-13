import { computed, ref, watch } from 'vue'
import { resolveHeight } from '../form/form-drawer'
import type { SheetContext } from '../sheet-context'

type Stop = { value : number, height : number }

// 对外始终用调用方给的档位值，内部按实际可见高度排序。露头和隐藏共用 0 档。
export function createSheetAnchors(ctx : SheetContext) {
	const { props } = ctx
	const values = computed(() => ctx.stack == null && props.mode !== 'card'
		? props.anchors?.filter(value => Number.isFinite(value) && value > 0) ?? []
		: [])
	const enabled = computed(() => values.value.length > 0 && !ctx.form.value.centered)
	let stops : Stop[] = []
	let target : Stop | null = null
	let areaH = 0
	const heightOf = (value : number) => Math.round(resolveHeight(areaH, value, props.liftEnabled === true))
	const closest = (height : number) => stops.reduce((best, stop) =>
		Math.abs(stop.height - height) < Math.abs(best.height - height) ? stop : best)
	const resolve = (value ?: number) => value != null && Number.isFinite(value) && value > 0
		? closest(heightOf(value)) : stops[0]
	const maxHeight = () => stops[stops.length - 1]?.height
	const offset = () => target == null ? 0 : maxHeight() - target.height

	// 外层面板始终按最高档布局。只有窗口、头部或档位配置改变时才重新换算。
	const layout = (available : number) => {
		if (!enabled.value && stops.length === 0) return false
		const previous = target
		const oldHeight = maxHeight()
		const oldFirst = stops[0]?.height
		areaH = available
		const closed = ctx.form.value.peek ? ctx.headH : 0
		stops = enabled.value ? values.value.map(value => ({ value, height: heightOf(value) }))
			.filter(stop => stop.height > closed)
			.sort((a, b) => a.height - b.height)
			.filter((stop, i, all) => i === 0 || stop.height !== all[i - 1].height) : []
		// 几何更新先保留当前档。同轮修改的外部目标由开合监听处理，避免覆盖新值或跳过换档动画。
		target = stops.length === 0 ? null : resolve(previous?.value ?? props.anchor)
		const sameModel = props.anchor == null || props.anchor === previous?.value
		if (ctx.opened.value && sameModel && target != null && previous?.value !== target.value) {
			ctx.emit('update:anchor', target.value)
		}
		return previous?.height !== target?.height || oldHeight !== maxHeight() || oldFirst !== stops[0]?.height
	}

	// 快甩选松手方向的下一档，慢拖取最近一档。0 档的实际高度为已量好的露头高度。
	const pick = (direction : number) => {
		const h = ctx.panelH.value - ctx.sheetY
		if (h <= ctx.closedH) return 0
		if (h >= ctx.panelH.value) return stops[stops.length - 1].value
		if (direction < 0) return stops.find(stop => stop.height > h)!.value
		if (direction > 0) {
			for (let i = stops.length - 1; i >= 0; i--) {
				if (stops[i].height < h) return stops[i].value
			}
			return 0
		}
		const best = closest(h)
		return h - ctx.closedH <= Math.abs(best.height - h) ? 0 : best.value
	}

	// 只在确实更换档位时改变目标，父级 v-model 回写不重启正在运行的动画。
	const select = (open : boolean, value ?: number) => {
		if (target == null) {
			// 宽屏居中时不分档，仍然同步开合，允许页面只绑定 anchor。
			if (values.value.length > 0 && open !== ctx.opened.value) {
				const current = props.anchor != null && props.anchor > 0 ? props.anchor : values.value[0]
				const next = open ? current : 0
				if (next !== props.anchor) ctx.emit('update:anchor', next)
			}
			return false
		}
		const before = ctx.opened.value ? target.value : 0
		if (open) target = resolve(value ?? (ctx.opened.value ? target.value : props.anchor))
		const next = open ? target.value : 0
		const correctInput = value != null && value === props.anchor
		if (next !== props.anchor && (before !== next || correctInput)) ctx.emit('update:anchor', next)
		return before !== next
	}

	// 视口只在越过原档位和落稳时调整，不跟手逐帧改列表高度。
	const bottom = ref(0)
	let resizing = false
	const bodyStyle = computed(() => bottom.value > 0 ? { bottom: bottom.value + 'px' } : {})
	const resize = (y : number) => {
		if (bottom.value === y) return
		if (ctx.phase !== 'closed' && !resizing) {
			resizing = true
			ctx.gesture.scroll.beginResize()
		}
		bottom.value = y
	}
	const expand = (y : number) => {
		if (y >= bottom.value || bottom.value === 0) return
		// 上拖时提前铺开下一档，避免下沿出现空白。
		const h = ctx.panelH.value - y
		const next = stops.find(stop => stop.height >= h)
		resize(next == null ? 0 : ctx.panelH.value - next.height)
	}
	const settle = () => {
		resize(offset())
		if (!resizing) return false
		resizing = false
		ctx.gesture.scroll.endResize()
		return true
	}
	const reset = () => {
		if (resizing) ctx.gesture.scroll.cancelResize()
		resizing = false
		bottom.value = offset()
	}

	watch(values, () => ctx.layout.refresh())
	return {
		enabled, bodyStyle, layout, select, pick, expand, settle, reset, offset,
		get height() { return maxHeight() },
		get firstHeight() { return stops[0]?.height },
		get active() { return stops.length > 0 },
		get configured() { return values.value.length > 0 }
	}
}
