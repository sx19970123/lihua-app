import { onMounted, onUnmounted, onUpdated, watch } from 'vue'
import type { SheetContext } from '../sheet-context'
import type { createSheetVisibility } from './sheet-visibility'

/** 共享测量、触摸取消和卸载清理。各入口单独订阅自己的模型。 */
export function bindSheetLifecycle(ctx : SheetContext, visibility : ReturnType<typeof createSheetVisibility>,
	stopWindowWatch : () => void) {
	const { maskEl, stackCovered } = ctx
	watch(maskEl, (mask) => {
		if (mask != null) ctx.motion.syncMask(true)
	}, { flush: 'post' })
	watch(ctx.canDrag, (enabled) => {
		if (!enabled && ctx.dragTouchId != null) ctx.gesture.onTouchCancel()
	}, { flush: 'sync' })
	watch(() => ctx.props.liftEnabled, () => ctx.layout.refresh())
	// #ifndef MP-WEIXIN || APP-ANDROID
	// 上提时 sheetY 保持为 0，跟随正文的反向缩放同步写入面板。安卓和微信由样式绑定提交。
	watch([ctx.stackScale, ctx.panelScaleY, ctx.panelOffset], () => {
		ctx.platform.move(ctx.sheetY)
	}, { flush: 'post' })
	// #endif
	// 显示或改变形态后同步面板位置与圆角。
	watch([ctx.shown, ctx.panelTop, ctx.panelH, ctx.win, ctx.form, ctx.customCorners, () => ctx.formProps.radius], () => {
		if (ctx.shown.value) {
			ctx.platform.place()
		}
	}, { flush: 'post' })

	onMounted(visibility.mount)
	// 复核标题栏和缺少尺寸观察能力的端。
	onUpdated(() => {
		if (!ctx.preparingPeek.value && !stackCovered.value) ctx.content.afterUpdate()
	})

	onUnmounted(() => {
		ctx.stack?.remove(ctx.stackEntry)
		visibility.dispose()
		stopWindowWatch()
		ctx.content.dispose()
		ctx.motion.dispose()
	})
}
