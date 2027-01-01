import { computed, nextTick, ref } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import type { createCropContext } from '../crop-context'
import type { createCropMotion } from './crop-motion'
import type { Size } from './geometry'
import type { ImageCropperProps, ImageCropResult } from '../types'
import { CropSizeError, exportImage } from './export-image'
import { discardExport } from './export-file'

type Outcome = { generation: number; result: ImageCropResult | null }

// 处理单次编辑的导出、退场与换源，退场结束才转交结果所有权。
export function createCropSession(
	props: ImageCropperProps, owner: ComponentPublicInstance | null | undefined,
	ctx: ReturnType<typeof createCropContext>, motion: ReturnType<typeof createCropMotion>,
	onResult: (result: ImageCropResult | null) => void, onError: (message: string) => void
) {
	const { image, edit } = ctx
	const canvasNode = ref<UniElement | null>(null)
	const exportCanvasSize = ref<Size | null>(null)
	const visible = ref(true)
	const closing = ref(false)
	const busy = ref(false)
	const locked = computed(() => busy.value || closing.value)
	const exportCanvasStyle = computed(() => {
		const size = exportCanvasSize.value
		return size == null ? '' : 'width:' + size.width + 'px;height:' + size.height + 'px;'
	})
	let generation = 0
	let disposed = false
	let pending: Outcome | null = null

	// 尚未交给调用方的旧预览由组件释放。
	function discard() {
		generation++
		if (pending?.result != null) discardExport(pending.result.tempFilePath)
		pending = null
		motion.finish()
		ctx.clear()
	}

	// 换源时撤销未完成的退场。正在导出的任务先归还画布再接受下一次导出。
	function restart() {
		discard()
		closing.value = false
		visible.value = true
	}

	// 销毁时禁止异步回调再触发事件。
	function dispose() {
		disposed = true
		discard()
	}

	// 取消也等到面板退场才通知外部。
	function cancel() {
		if (locked.value || disposed) return
		motion.finish()
		ctx.cancelGesture()
		pending = { generation, result: null }
		closing.value = true
		visible.value = false
	}

	// 退场期间换过图片时，丢弃旧结果。
	function onTransitionLeave() {
		const outcome = pending
		if (disposed || visible.value || !outcome || outcome.generation !== generation) return
		pending = null
		onResult(outcome.result)
	}

	/** 调整离屏画布布局尺寸并等待原生排版完成（App 端 width/height 只读）。 */
	async function resizeExportCanvas(size: Size | null) {
		if (size == null) {
			exportCanvasSize.value = null
			await nextTick()
			return
		}
		const dpr = Math.max(1, uni.getWindowInfo().pixelRatio ?? 1)
		// 鸿蒙需保留小数布局，三倍屏的 512px 取整后会导出 513px。
		const layout = { width: size.width / dpr, height: size.height / dpr }
		// #ifndef APP-HARMONY
		let round = Math.round
		// #ifdef APP-IOS
		// 先保证足够的采样像素，避免校正文件时再放大。
		round = Math.ceil
		// #endif
		layout.width = Math.max(1, round(layout.width))
		layout.height = Math.max(1, round(layout.height))
		// #endif
		exportCanvasSize.value = layout
		await nextTick()
		if (disposed) return
		await canvasNode.value?.getBoundingClientRectAsync()
		await new Promise<void>(resolve => setTimeout(resolve, 16))
	}

	/** 导出当前画面，同时忽略过期的异步结果。 */
	async function confirm() {
		if (disposed || locked.value || owner == null || image.value == null || edit.value == null) return
		const request = generation
		const active = () => !disposed && request === generation
		const assertActive = () => {
			if (!active()) throw new Error('本次裁剪已结束')
		}
		busy.value = true
		motion.finish()
		ctx.cancelGesture()
		try {
			const result = await exportImage(owner, props.src, image.value, edit.value, props.outputSize ?? 2048, props.quality ?? 0.9, {
				resizeCanvas: resizeExportCanvas, assertActive
			})
			if (active()) {
				pending = { generation: request, result }
				closing.value = true
				visible.value = false
			} else discardExport(result.tempFilePath)
		} catch (error) {
			if (active()) {
				// 确认会打断松手等待，重试前按同一取景恢复完整裁剪框。
				ctx.finishGesture()
				onError(error instanceof CropSizeError ? error.message : '裁剪导出失败，请重试')
			}
		} finally {
			if (!disposed) busy.value = false
		}
	}

	return { canvasNode, exportCanvasStyle, visible, closing, busy, locked, cancel, confirm, restart, dispose, onTransitionLeave }
}
