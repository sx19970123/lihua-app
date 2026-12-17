import { computed, nextTick, ref } from 'vue'
import { transitionDurations } from '@/components/mio-motion-transition/presets'
import type { createCropContext } from '../crop-context'
import type { createCropMotion } from './crop-motion'
import type { CropOption } from './crop-options'

const headerHeight = 52
const headerSizeStyle = 'height:' + headerHeight + 'px;'

// 同步舞台矩形、安全区和触点使用的屏幕坐标。
export function createCropStage(
	ctx: ReturnType<typeof createCropContext>, motion: ReturnType<typeof createCropMotion>,
	initial: () => CropOption, closing: () => boolean, onError: (message: string) => void
) {
	const { stage } = ctx
	const ready = computed(() => ctx.edit.value != null)
	// #ifdef MP-WEIXIN
	/** 胶囊按钮的位置信息，操作按钮与它同排对齐。 */
	const capsule = (uni as unknown as { getMenuButtonBoundingClientRect: () => { top: number; height: number } }).getMenuButtonBoundingClientRect()
	// #endif
	const stageNode = ref<UniElement | null>(null)
	const insets = ref(uni.getWindowInfo())
	/** 顶部留白：状态栏高度；小程序端让操作按钮的中线落在胶囊按钮的中线上。 */
	const topInsetStyle = computed(() => {
		const statusBar = Math.max(0, (insets.value.statusBarHeight ?? 0) - (insets.value.windowTop ?? 0))
		// #ifdef MP-WEIXIN
		const aligned = capsule.top > 0 && capsule.height > 0 ? capsule.top + (capsule.height - headerHeight) / 2 : statusBar
		return 'height:' + Math.max(0, aligned) + 'px;'
		// #endif
		// #ifndef MP-WEIXIN
		return 'height:' + statusBar + 'px;'
		// #endif
	})
	const bottomInsetStyle = computed(() => 'height:' + (insets.value.safeAreaInsets?.bottom ?? 0) + 'px;')
	let measurement = 0
	let disposed = false
	let enterMeasureTimer: ReturnType<typeof setTimeout> | null = null
	/** 读取舞台可见尺寸和触点坐标原点。 */
	async function measure() {
		const request = ++measurement
		await nextTick()
		if (disposed || closing() || request !== measurement) return
		try {
			const rect = await stageNode.value?.getBoundingClientRectAsync()
			if (disposed || closing() || request !== measurement) return
			if (rect == null || !Number.isFinite(rect.width) || !Number.isFinite(rect.height) ||
				!Number.isFinite(rect.left) || !Number.isFinite(rect.top) || !(rect.width > 0 && rect.height > 0)) throw new Error('裁剪区域不可用')
			const resized = rect.width !== stage.value.width || rect.height !== stage.value.height
			stage.value = { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
			if (!ready.value) ctx.initialize(initial())
			else if (resized) {
				motion.finish()
				ctx.resize()
			}
		} catch {
			if (!disposed && !closing() && request === measurement) onError('裁剪区域不可用')
		}
	}

	/** 同步窗口安全区和舞台布局。 */
	function refreshWindow() {
		insets.value = uni.getWindowInfo()
		measure()
	}

	/** 入场动画完成后重新校准舞台坐标原点。 */
	function onTransitionEnter(enterAnimation: boolean) {
		if (!enterAnimation || disposed) return
		if (enterMeasureTimer != null) clearTimeout(enterMeasureTimer)
		enterMeasureTimer = setTimeout(() => {
			enterMeasureTimer = null
			if (!disposed && !closing()) measure()
		}, transitionDurations['slide-bottom'].enter + 20)
	}

	// 使在途量测失效并移除延迟校准。
	function dispose() {
		disposed = true
		measurement++
		if (enterMeasureTimer != null) clearTimeout(enterMeasureTimer)
		enterMeasureTimer = null
	}

	return { stageNode, insets, topInsetStyle, bottomInsetStyle, measure, refreshWindow, onTransitionEnter, dispose }
}

export { headerSizeStyle }
