import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { attachMask, detachMask, updateMaskProgress } from './mask-manager'
import type { MaskContext } from '../mask-context'

/** 声明显隐和外部驱动共用进度，只有自动过渡才订阅 Motion 时钟。 */
export function createMaskMotion(ctx: MaskContext) {
	let track: ReturnType<typeof createNumberTrack> | undefined
	let target: number | null = null
	let holdAtZero = false
	let disposed = false

	/** 页内和原生条带使用同一帧进度。透明模式保留命中节点。 */
	function syncOpacity() {
		if (!ctx.shown.value) return
		const opacity = ctx.props.transparent ? 1 : ctx.progress
		if (ctx.nativeReady && ctx.rootEl.value && updateMaskProgress(ctx, opacity)) return
		ctx.platform.write(opacity)
	}

	/** 仅在显隐边界挂摘，透明遮罩仍记录外部进度，恢复背景时一次补写。 */
	function apply(progress: number, keepOn = false, force = false) {
		if (disposed) return
		holdAtZero = keepOn && progress === 0
		const shown = ctx.props.keepOn === true || keepOn || progress > 0
		const changed = shown !== ctx.shown.value
		const repaint = changed || force || (!ctx.props.transparent && progress !== ctx.progress)
		ctx.progress = progress
		if (changed) {
			ctx.shown.value = shown
			if (shown) attachMask(ctx)
			else detachMask(ctx)
		}
		if (shown && repaint) syncOpacity()
	}

	/** 宿主放开拦截时，保留跟手或入场首帧单独请求的零进度拦截。 */
	function syncKeepOn() {
		if (ctx.progress === 0) apply(0, holdAtZero)
	}

	/** 作废上一轮自动显隐，保留已经绘制的位置。 */
	function cancel() {
		if (target == null) return
		target = null
		track?.cancel()
	}

	/** 减少动态效果、切换透明背景或离页时，只结束组件自己的过渡。 */
	function settle(repaint = false) {
		if (target == null) {
			if (repaint) syncOpacity()
			return
		}
		const end = target
		cancel()
		apply(end, false, repaint)
	}

	/** Motion 同步提交起点。入场第零帧先拦截触摸，退场归零后释放。 */
	function tweenTo(to: number, instant: boolean, repaint: boolean) {
		cancel()
		const from = ctx.progress
		const duration = ctx.props.duration ?? 200
		if (instant || ctx.hidden.value || ctx.props.transparent || !Number.isFinite(duration) ||
			duration <= 0 || Math.abs(to - from) < .01) {
			apply(to, false, true)
			return
		}
		// 同一拍撤销透明并反向时，绘制层还保留着透明模式下的样式。
		if (repaint) syncOpacity()
		target = to
		track ??= createNumberTrack()
		try {
			track.tween(from, to, duration, value => apply(value, to > 0),
				ctx.props.easing === 'ease-out' ? 'outCubic' : 'linear', () => { target = null })
		} catch {
			// 帧时钟启动失败时仍须完成显隐，不能停在拦截点击的第零帧。
			settle()
		}
	}

	/** 跟手进度即时接管，无效数值不打断正在播放的过渡。 */
	function setProgress(progress: number, keepOn = false) {
		if (disposed || !Number.isFinite(progress)) return
		cancel()
		apply(Math.max(0, Math.min(1, progress)), keepOn)
	}

	/** 宿主可能保留 setProgress 的引用，卸载后不再接受任何进度。 */
	function dispose() {
		disposed = true
		cancel()
		ctx.shown.value = false
		detachMask(ctx)
	}

	return { syncOpacity, syncKeepOn, tweenTo, settle, setProgress, dispose }
}
