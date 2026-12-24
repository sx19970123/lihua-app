import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import type { MioTagProps } from '../types'

type Flag = Readonly<Ref<boolean>>
type PageHook = (callback: () => void) => void

// uni-app x 将页面钩子登记在页面上。回调只持有共享标记，避免换项后留住已卸载的标签。
const pageVisibility = new WeakMap<object, Flag>()

/** 每个页面最多一对显隐钩子，隐藏中挂载的新标签直接沿用页面状态。 */
export function useTagPageHidden(page: object | null | undefined, onHide: PageHook, onShow: PageHook): Flag {
	const existing = page && pageVisibility.get(page)
	if (existing) return existing
	const hidden = ref(false)
	if (page) pageVisibility.set(page, hidden)
	onHide(() => { hidden.value = true })
	onShow(() => { hidden.value = false })
	return hidden
}

/** 第一次需要过渡时才创建轨道。短按在两帧之间结束时，先采样再回位。 */
function channel(initial: number) {
	const current = ref(initial)
	let track: ReturnType<typeof createNumberTrack> | undefined

	/** 取消旧的完成回调，直接对齐有效状态。 */
	function settle(target: number) {
		track?.cancel()
		current.value = target
	}

	/** 重入时从当前进度继续，入场允许轻微过冲。 */
	function move(target: number, duration: number, enter = false, done?: () => void) {
		track?.capture()
		if (current.value === target) return done?.()
		track ??= createNumberTrack()
		track.tween(current.value, target, duration, v => { current.value = v },
			enter ? [.24, .9, .32, 1.55] : 'outCubic', done)
	}

	return { current, move, settle, cancel: () => track?.cancel() }
}

/** 按压由触点驱动，选中与显隐只跟随父级回写。 */
export function useTagMotion(props: Readonly<MioTagProps>, essential: Flag, hidden: Flag,
	bodyDown: Flag, closeDown: Flag, suppressed: Flag) {
	const reduced = useReducedMotion()
	const instant = computed(() => hidden.value || essential.value || reduced.value)
	const locked = computed(() => !!(props.disabled || props.readonly))
	const visible = computed(() => props.show !== false)
	const selected = computed(() => !!(props.checkable && props.checked))
	const canSelect = computed(() => visible.value && props.checkable && !locked.value && !instant.value)
	const rendered = ref(visible.value)
	const presence = channel(Number(visible.value))
	const selection = channel(Number(selected.value))
	const body = channel(0)
	const close = channel(0)

	/** 关闭动作立即上报，父级通过 show 决定是否卸载。重开取消旧的卸载通知。 */
	watch([visible, instant], ([show, skip], [before]) => {
		if (skip) {
			presence.settle(Number(show))
			rendered.value = show
		} else if (show !== before) {
			if (show) {
				rendered.value = true
				presence.move(1, 220, true)
			} else {
				presence.move(0, 150, false, () => { rendered.value = visible.value })
			}
		}
	})

	// 重新显示以最新值入场，不重播隐藏期间的选择。
	watch([selected, canSelect], ([checked, enabled], [, wasEnabled]) => {
		if (enabled && wasEnabled) selection.move(Number(checked), 180)
		else selection.settle(Number(checked))
	})

	/** 两个触区独立回位，滚动时尽快撤销反馈。 */
	function bindPress(down: Flag, progress: typeof body) {
		watch([down, instant, visible, locked], ([active, skip, show, lock]) => {
			if (skip || lock) progress.settle(0)
			else if (active && show) progress.move(1, 80)
			else progress.move(0, !show || suppressed.value ? 100 : 160)
		})
	}
	bindPress(bodyDown, body)
	bindPress(closeDown, close)

	// 变换与外部 root-style 分层，避免改写用户的透明度和旋转。
	const hostStyle = computed(() => {
		const p = presence.current.value
		const scale = (.85 + .15 * p) * (1 - .04 * body.current.value)
		if (scale === 1 && p === 1) return {}
		return { opacity: Math.min(1, p), transform: 'scale(' + scale + ')' }
	})

	onBeforeUnmount(() => {
		presence.cancel()
		selection.cancel()
		body.cancel()
		close.cancel()
	})
	return { hostStyle, rendered, selection: selection.current, bodyPress: body.current, closePress: close.current, instant }
}
