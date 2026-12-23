import { computed, getCurrentInstance, nextTick, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import type { Motion, Playback, Timeline } from '@/shared/mio/motion/index'
import { useProgressVisibility } from '@/shared/mio/progress/visibility'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import type { BadgeConfig } from '../types'
import type { BadgeContent } from './model'

/** 只变换角标。退场被新消息接管时，沿用 Motion 记录的当前位置。 */
function appendPresence(line: Timeline, node: UniElement, enter: boolean, fresh: boolean) {
	if (!enter) return line.to(node, { scale: .55, opacity: 0, duration: 140, ease: 'ease-in' })
	if (fresh) line.set(node, { scale: .4, opacity: 0 }, 0)
	return line.to(node, { opacity: 1, duration: 110, ease: 'outCubic' }, 0)
		.to(node, { scale: 1.06, duration: 160, ease: [.24, .8, .3, 1] }, 0)
		.to(node, { scale: 1, duration: 120, ease: 'ease-in-out' }, 160)
}

/** 数字滚动由 CountTo 管理，只有显隐、圆点和加号的切换才启动外层动画。 */
export function useBadgeMotion(target: Readonly<Ref<BadgeContent | null>>, config: Readonly<Ref<BadgeConfig>>,
	create: () => Motion) {
	const mark = shallowRef<UniElement | null>(null)
	const content = shallowRef<BadgeContent | null>(null)
	const hiddenStart = ref(false)
	const fallbackStyle = ref('')
	const pill = ref(0)
	const plus = ref(0)
	const reduced = useReducedMotion()
	const instant = computed(() => reduced.value || config.value.motion === 'essential')
	const presence = shallowRef<Playback | null>(null)
	const layout = shallowRef<Playback | null>(null)
	const playing = computed(() => !!presence.value || !!layout.value)
	const inView = useProgressVisibility(mark, playing, getCurrentInstance()?.proxy, '.mio-badge-mark')
	let fx: Motion | undefined
	let hidden = false
	let pending = false
	let revision = 0

	/** 浏览器切换标签时也要停止正在显示的过渡。 */
	function pageHidden() {
		// #ifdef WEB
		if (typeof document !== 'undefined' && document.hidden) return true
		// #endif
		return hidden
	}

	/** 先作废旧的完成通知，再取消，避免快速重开时被上一次退场卸载。 */
	function cancelPresence() {
		revision++
		pending = false
		presence.value?.cancel()
		presence.value = null
	}

	/** 清零时冻结当前形状，避免退场前闪回完整胶囊。 */
	function cancelLayout() {
		layout.value?.cancel()
		layout.value = null
	}

	/** 完成收拢后再卸载数字，让退出过程保留最后一帧。 */
	function setContent(next: BadgeContent | null) {
		cancelLayout()
		content.value = next
		pill.value = next?.kind === 'number' || next?.kind === 'text' ? 1 : 0
		plus.value = next?.kind === 'number' && next.plus ? 1 : 0
	}

	/** 不可见、关闭动效或节点失效时，直接恢复最终位置。 */
	function settle() {
		const interrupted = !!presence.value
		cancelPresence()
		setContent(target.value)
		hiddenStart.value = false
		if (!target.value || !interrupted || !fx) return
		const node = mark.value
		if (!node?.style?.setProperty || fx.set(node, { scale: 1, opacity: 1 }).state !== 'finished') {
			fallbackStyle.value = 'opacity:1;transform:scale(1)'
		}
	}

	/** 等首个节点挂载后一次提交缩放和透明度，普通改值不会重播。 */
	function transition(enter: boolean, fresh: boolean) {
		cancelPresence()
		const id = revision
		/** 节点断开后交还模板控制，后续重新挂载再尝试动画。 */
		function failed() {
			if (id !== revision) return
			presence.value = null
			fallbackStyle.value = 'opacity:1;transform:scale(1)'
			settle()
		}

		/** 每轮只接管当前挂载的节点，刷新偏好在启动时读取一次。 */
		function start() {
			if (id !== revision) return
			pending = false
			const node = mark.value
			if (!node?.style?.setProperty || node.isConnected === false || fallbackStyle.value) return failed()
			if (instant.value || pageHidden()) return settle()
			const line = (fx ??= create()).timeline({
				frameRate: config.value.frameRate, onCancel: failed, onError: failed,
				onComplete() {
					if (id !== revision) return
					presence.value = null
					if (!enter) setContent(null)
				}
			})
			const job = appendPresence(line, node, enter, fresh).play()
			if (id === revision && job.state === 'running') presence.value = job
		}
		if (!fresh) return start()
		pending = true
		hiddenStart.value = true
		fallbackStyle.value = ''
		nextTick(start)
	}

	/** 圆点与数字共用外壳。只在轮廓变化时驱动布局，支持从半途反向。 */
	function reshape(next: BadgeContent, before: BadgeContent) {
		const dot = next.kind === 'dot'
		const wasDot = before.kind === 'dot'
		const labelChanged = !dot && !wasDot && next.kind !== before.kind
		if (next.kind === 'custom' || before.kind === 'custom' || labelChanged) return setContent(next)

		// 只改数字时直接换目标，保留进行中的展开或加号渐变。
		if (!dot) content.value = next
		const capped = next.kind === 'number' && next.plus
		const wasCapped = before.kind === 'number' && before.plus
		if (dot === wasDot && capped === wasCapped) return
		cancelLayout()
		const from = pill.value, to = dot ? 0 : 1
		const start = plus.value, end = dot ? start : capped ? 1 : 0
		if (from === to && start === end) return setContent(next)
		const engine = fx ??= create()
		const progress = engine.effect(0, p => {
			pill.value = from + (to - from) * p
			plus.value = start + (end - start) * p
		})
		layout.value = engine.to(progress, {
			value: 1, duration: from === to ? 150 : 200, ease: 'outCubic', frameRate: config.value.frameRate,
			onComplete() { setContent(target.value) }
		})
	}

	watch([target, instant], ([next, skip], [before]) => {
		if (skip || pageHidden() || !inView.value) return settle()
		if (!next) {
			if (pending || !content.value) return settle()
			cancelLayout()
			transition(false, false)
		} else if (!before) {
			const fresh = !content.value
			setContent(next)
			transition(true, fresh)
		} else if (pending) setContent(next)
		else reshape(next, before)
	}, { immediate: true })

	/** 已静止的实例不用重复提交最终样式。 */
	function stopIfHidden() {
		if ((pending || playing.value) && pageHidden()) settle()
	}

	/** 页面恢复时保留后台收到的最新值。 */
	function setHidden(value: boolean) {
		hidden = value
		stopIfHidden()
	}

	watch(inView, visible => { if (!visible && playing.value) settle() })
	// #ifdef WEB
	watch(playing, (active, _, cleanup) => {
		if (!active || typeof document === 'undefined') return
		document.addEventListener('visibilitychange', stopIfHidden)
		cleanup(() => document.removeEventListener('visibilitychange', stopIfHidden))
		stopIfHidden()
	}, { flush: 'post' })
	// #endif
	onBeforeUnmount(() => {
		cancelPresence()
		fx?.dispose()
	})
	return { mark, content, pill, plus, hiddenStart, fallbackStyle, setHidden }
}
