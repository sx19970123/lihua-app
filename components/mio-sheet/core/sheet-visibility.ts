import { nextTick, watch } from 'vue'
import type { SheetContext } from '../sheet-context'

// 同步收起态的露头、窗口形态和首次挂载时的受控值。
export function createSheetVisibility(ctx : SheetContext) {
	let active = false
	let stopMountRewrite : (() => void) | null = null

	// 头部和底部安全区量好之前，面板在屏幕外等待。
	const preparePeek = () => {
		ctx.preparingPeek.value = true
		ctx.mounted.value = true
		ctx.shown.value = true
		ctx.motion.writeY(ctx.panelH.value)
		const revision = ctx.visibilityRevision
		// 切走或重新打开后丢弃旧的量测。
		const current = () => active && ctx.preparingPeek.value && ctx.peek.value && revision === ctx.visibilityRevision
		nextTick(() => {
			if (!current()) return
			ctx.content.fitLayout(true, () => {
				if (!current()) return
				ctx.motion.writeY(ctx.panelH.value)
				ctx.preparingPeek.value = false
				ctx.motion.slideIn()
			})
		})
	}

	watch([ctx.form, () => ctx.props.mode], ([, mode], [, previousMode]) => {
		if (!active || (ctx.win.value == null && mode !== 'peek')) return
		// 隐藏的抽屉不监听宽度。改为 Peek 时先刷新窗口，即使缓存的居中档位未变。
		if (!ctx.shown.value && mode === 'peek' && previousMode !== mode) ctx.layout.measure()
		if (ctx.phase === 'closed' && !ctx.opened.value) {
			if (!ctx.peek.value) {
				ctx.visibilityRevision++
				ctx.preparingPeek.value = false
				ctx.motion.stopAnims()
				ctx.shown.value = false
				ctx.dragTouchId = null
				ctx.mode = 'none'
				ctx.layout.refresh()
				ctx.motion.writeY(ctx.layout.yClosed())
				return
			}
			if (!ctx.shown.value) {
				preparePeek()
				return
			}
		}
		ctx.layout.refresh()
		if (ctx.shown.value && !ctx.preparingPeek.value) ctx.content.fitLayout(true)
	}, { flush: 'post' })

	// 面板首次实际挂载后才补写位置，避免安卓在节点尚未创建时空重试。
	watch(ctx.mounted, (mounted) => {
		if (!active || !mounted) return
		stopMountRewrite = ctx.platform.rewriteAfterMount(() => {
			if (ctx.shown.value) ctx.motion.writeY(ctx.sheetY)
		})
	}, { flush: 'post' })

	// 普通面板在 open 内量窗。只有收起的 Peek 需要先判断是否应当露头。
	const mount = () => {
		active = true
		if (ctx.props.visible === true || (ctx.anchors.configured && (ctx.props.anchor ?? 0) > 0)) {
			ctx.motion.open()
		} else if (ctx.props.mode === 'peek') {
			ctx.layout.measure()
			if (ctx.peek.value) preparePeek()
			else ctx.motion.writeY(ctx.layout.yClosed())
		}
	}

	// 终止延后写入和旧量测。
	const dispose = () => {
		active = false
		ctx.visibilityRevision++
		stopMountRewrite?.()
	}
	return { mount, dispose }
}
