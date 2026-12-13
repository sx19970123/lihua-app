// 遮罩·进度：唯一写口（页面内层与原生层同帧下发）、显隐补间、外部逐帧驱动
// @mio:standard
import { updateMaskProgress } from './mask-manager'
// @mio:end
import type { MaskContext } from '../mask-context'

export type MaskMotion = {
	// 初次挂载与切换透明背景时同步页面和原生遮罩。
	syncOpacity : () => void
	// 从当前进度过渡到目标值
	tweenTo : (to : number) => void
	// 外部逐帧驱动：调用后组件不再自行补间
	setProgress : (p : number, keepOn ?: boolean) => void
	// 停掉在跑的补间
	cancelTween : () => void
}

export const createMaskMotion = (ctx : MaskContext) : MaskMotion => {
	let tweenTimer : number | null = null

	// 透明遮罩靠背景色隐去，宿主始终可响应触摸。
	const syncOpacity = () => {
		const opacity = ctx.props.transparent ? 1 : ctx.progress
		// @mio:standard
		if (ctx.nativeOn && updateMaskProgress(ctx, opacity)) return
		// @mio:end
		ctx.platform.write(opacity)
	}

	// 唯一写口：进度离开 0 即显示并挂原生层，归零即收起并摘原生层（keepOn：进度为 0 时也保持挂上）
	const apply = (p : number, keepOn : boolean = false) => {
		const v = Math.max(0, Math.min(1, p))
		ctx.progress = v
		const on = keepOn || v > 0
		if (on !== ctx.shown.value) {
			ctx.shown.value = on
		}
		// @mio:standard
		if (on && ctx.nativeReady && !ctx.nativeOn) {
			ctx.nativeOn = true
			ctx.native.attachNative()
		}
		// @mio:end
		syncOpacity()
		// @mio:standard
		if (!on && ctx.nativeOn) {
			ctx.nativeOn = false
			ctx.native.detachNative()
		}
		// @mio:end
	}

	// 取消未完成的显隐过渡。
	const cancelTween = () => {
		if (tweenTimer != null) {
			clearInterval(tweenTimer)
			tweenTimer = null
		}
	}

	// 反向时保留当前进度，外部 setProgress 不经过缓动。
	const tweenTo = (to : number) => {
		cancelTween()
		if (ctx.props.transparent) {
			apply(to)
			return
		}
		// 首帧同步起跑：淡入前两层先按起点进度挂上（尚不可见），与同一拍的浮层同时就位
		if (to > 0 && ctx.progress === 0) {
			apply(0, true)
		}
		const from = ctx.progress
		const duration = ctx.props.duration ?? 200
		if (!Number.isFinite(duration) || duration <= 0 || Math.abs(to - from) < 0.01) {
			apply(to)
			return
		}
		const easeOut = ctx.props.easing === 'ease-out'
		const t0 = Date.now()
		tweenTimer = setInterval(() => {
			const k = Math.min(1, (Date.now() - t0) / duration)
			const progress = easeOut ? 1 - Math.pow(1 - k, 3) : k
			apply(from + (to - from) * progress)
			if (k >= 1) {
				cancelTween()
			}
		}, 16)
	}

	// 外部逐帧驱动：调用后组件不再自行补间
	const setProgress = (p : number, keepOn : boolean = false) => {
		if (!Number.isFinite(p)) return
		cancelTween()
		apply(p, keepOn)
	}

	return { syncOpacity, tweenTo, setProgress, cancelTween }
}
