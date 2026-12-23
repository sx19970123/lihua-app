import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useMioComponentConfig } from '@/shared/mio/config/use-config'
import type { Motion } from '@/shared/mio/motion/index'
import { useProgressVisibility } from '@/shared/mio/progress/visibility'
import { readElementRect, validBox } from '@/utils/mio/components/measure'
import { useReducedMotion } from '@/utils/mio/components/reduced-motion'
import {
	MIO_LEADING_2XS, MIO_LEADING_SM, MIO_LEADING_BASE, MIO_LEADING_LG,
	MIO_LEADING_XL, MIO_LEADING_2XL, MIO_LEADING_3XL
} from '@/utils/mio/tokens'
import type { MioTextSize, MioTextTransition } from '../types'
import type { useTextInk } from './ink'
import type { MotionLineProps } from './line'
import { useTextPage } from './loop'
import { watchTextSize } from './size'
import { createTextTrack, type TextPlane } from './switch-motion'

const leading = {
	'2xs': MIO_LEADING_2XS, sm: MIO_LEADING_SM, base: MIO_LEADING_BASE, lg: MIO_LEADING_LG,
	xl: MIO_LEADING_XL, '2xl': MIO_LEADING_2XL, '3xl': MIO_LEADING_3XL
}

// 异步量测最多占用一部分退场时间，给新文案留出淡入时间。
const MEASURE_LIMIT = 80
// 连续四次短间隔输入视为流式更新，给普通的 A → B → C 打断留出空间。
const RAPID_INTERVAL = 130
const RAPID_COUNT = 4
const QUIET_INTERVAL = 240

export interface SwitchProps extends MotionLineProps {
	/** 换文方式，外层只在启用过渡时挂载。 */
	transition: MioTextTransition
	/** 是否允许整段扫光。 */
	shimmer: boolean
	/** 只显示一行，超宽时在末尾省略。 */
	single: boolean
	/** 换文期间让标记跟随各自的文字。 */
	mark?: boolean
	/** 文字与行高档位。 */
	size: MioTextSize
	/** 自定义字色。 */
	color?: string
}

/** 只读取已经排版的目标文字。多行或无法取得尺寸时按整段淡入。 */
function lineRatio(label: UniElement, size: MioTextSize) {
	const limit = leading[size] * 1.5
	// #ifdef WEB
	// 这里只需要估算渐显行程，使用布局像素即可，无需读取计算样式。
	const width = label.offsetWidth, height = label.offsetHeight
	if (width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)) {
		return height < limit ? width / height : 0
	}
	// #endif
	return readElementRect(label).then(rect => validBox(rect) && rect.height < limit ? rect.width / rect.height : 0)
}

/** 两个固定文字层轮流占位。下一条文案始终从 props 取，不排队重放过期内容。 */
export function useTextSwitch(props: SwitchProps, ink: ReturnType<typeof useTextInk>, create: () => Motion) {
	const viewport = shallowRef<UniElement | null>(null)
	const hosts = shallowRef<UniElement[]>([])
	const labels = shallowRef<UniElement[]>([])
	const surfaces = shallowRef<UniElement[]>([])
	const texts = ref([props.text, ''])
	const current = ref(0)
	const entering = ref(false)
	const leaving = ref(false)
	const looping = ref(false)
	const burst = ref(false)
	const config = useMioComponentConfig('text')
	const reduced = useReducedMotion()
	const enabled = computed(() => props.active && !reduced.value && config.get('motion') !== 'essential')
	const { page, visible } = useTextPage(enabled)
	const awake = computed(() => enabled.value && visible.value && !burst.value)
	const busy = computed(() => entering.value || leaving.value)
	// Web 和微信靠视口通知，屏外连续更新也不需要先创建动画。App 通过量测检查，只在播放期间启用。
	const tracking = computed(() => enabled.value && visible.value
		// #ifdef APP
		&& (busy.value || looping.value)
		// #endif
	)
	const inView = useProgressVisibility(viewport, tracking, getCurrentInstance()?.proxy, '.mio-text-switch',
		// #ifdef WEB
		{ waitForWebEntry: true }
		// #endif
	)
	const shine = computed(() => awake.value && ink.canShine.value && !!props.text.trim() && !/[\r\n]/.test(props.text))
	// 清空文案时让原层保留占位，直到淡出完成。
	const flow = computed(() => leaving.value && !texts.value[current.value] ? 1 - current.value : current.value)
	let fx: Motion | undefined
	let alive = true
	let revision = 0
	let preparing = false
	let resized = false
	let deadline: ReturnType<typeof setTimeout> | undefined
	let lastChange = 0
	let streak = 0
	let quiet: ReturnType<typeof setTimeout> | undefined

	/** 首次实际播放时才创建 Motion，两个文字层共用同一实例。 */
	const makeTrack = () => createTextTrack(() => fx ??= create(), () => config.get('frameRate'), ink, settle)
	const tracks = [makeTrack(), makeTrack()]

	/** 固定顺序的节点只换文字，不在过渡中增删。 */
	function plane(index: number): TextPlane | null {
		const host = hosts.value[index], label = labels.value[index]
		return host && label ? { host, label, surface: surfaces.value[index] } : null
	}

	/** 停播、播放失败或高频输入时立即落到最新文案，取消未返回的量测。 */
	function settle() {
		revision++
		clearTimeout(deadline)
		preparing = resized = false
		const index = current.value
		const changing = busy.value
		entering.value = leaving.value = false
		looping.value = !inView.value && shine.value
		for (const track of tracks) track.release()
		texts.value[index] = props.text
		texts.value[1 - index] = ''
		if (changing && alive && hosts.value[index]) fx?.set(hosts.value[index], { opacity: 1 })
	}

	/** 首次展示、换行和恢复可见时只校验扫光，不重放换文。 */
	async function checkLight() {
		if (!alive || !inView.value || !shine.value) return
		if (busy.value) {
			resized = true
			return
		}
		const request = ++revision
		await nextTick()
		if (request !== revision) return
		const target = plane(current.value)
		if (!target) return
		const track = tracks[current.value]
		try {
			const ratio = await lineRatio(target.label, props.size)
			if (request !== revision || !inView.value || !shine.value) return
			if (!ratio) track.release()
			else if (!track.lit) track.shine(target)
			looping.value = track.lit
		} catch {
			if (request === revision) settle()
		}
	}

	/** 新文在首帧之前保持透明。未显现时收到下一条可直接复用这一层。 */
	async function stage(index: number, overlap: boolean) {
		const request = ++revision
		clearTimeout(deadline)
		const track = tracks[index]
		track.release()
		texts.value[index] = props.text
		entering.value = preparing = !!props.text
		looping.value = resized = false
		if (!preparing) {
			// 空层可能刚从上一次退场复用。保持可见，下一条即使跳过动效也能直接写入。
			const host = hosts.value[index]
			if (host) fx?.set(host, { opacity: 1 })
			return
		}
		const target = plane(index)
		if (!target) return settle()
		try {
			fx ??= create()
			fx.set(target.host, { opacity: 0 })
			await nextTick()
			if (request !== revision) return
			const reveal = props.transition === 'reveal' && !/[\r\n]/.test(props.text)
			const result = reveal || shine.value ? lineRatio(target.label, props.size) : 0
			const ratio = typeof result === 'number' ? result : await Promise.race([
				result, new Promise<number>(resolve => { deadline = setTimeout(() => resolve(0), MEASURE_LIMIT) })
			])
			if (request !== revision) return
			clearTimeout(deadline)
			preparing = false
			track.enter(target, ratio, reveal, shine.value, overlap, () => {
				entering.value = false
				looping.value = track.lit
				if (track.lit) track.loop()
				if (resized) checkLight()
			})
		} catch {
			if (request === revision) settle()
		}
	}

	/** 两层都可见时冻结正在显现的字形。旧层退完即可接上最新值。 */
	function change() {
		const index = current.value
		const track = tracks[index]
		if (texts.value[index] === props.text) {
			track.resume()
			return
		}
		if (!texts.value[index] || preparing || (entering.value && track.waiting)) {
			stage(index, false)
			return
		}
		if (leaving.value) {
			track.pause()
			return
		}
		const old = hosts.value[index]
		if (!old || !plane(1 - index)) return settle()
		leaving.value = true
		current.value = 1 - index
		stage(current.value, true)
		if (!leaving.value) return
		track.leave(old, () => {
			track.release()
			texts.value[index] = ''
			leaving.value = false
			if (texts.value[current.value] !== props.text) change()
		})
	}

	/** 不回放高频输入，停播和离屏时也取消等待。 */
	function resetBurst() {
		clearTimeout(quiet)
		quiet = undefined
		streak = 0
		burst.value = false
	}

	/** 连续快速写入只更新一个节点。只有需要恢复扫光时才安排定时器。 */
	function rapid() {
		const now = Date.now()
		const interval = now - lastChange
		if (burst.value && interval >= QUIET_INTERVAL) resetBurst()
		streak = interval < RAPID_INTERVAL ? streak + 1 : 1
		lastChange = now
		if (burst.value) return true
		if (streak < RAPID_COUNT) return false
		burst.value = true
		settle()
		if (!ink.canShine.value) return true
		/** 安静一段时间后恢复后续过渡，当前文字只恢复扫光。 */
		function resume() {
			const remaining = QUIET_INTERVAL - (Date.now() - lastChange)
			if (remaining > 0) {
				quiet = setTimeout(resume, remaining)
				return
			}
			resetBurst()
			checkLight()
		}
		quiet = setTimeout(resume, QUIET_INTERVAL)
		return true
	}

	watch(() => props.text, () => {
		if (!enabled.value || !visible.value || !inView.value) {
			settle()
		} else if (rapid()) texts.value[current.value] = props.text
		else change()
	})
	watch([enabled, () => props.transition, () => props.fontClass, () => props.single, () => props.shimmer,
		ink.base, () => props.shimmer ? ink.glint.value : ''], () => {
		resetBurst()
		settle()
		checkLight()
	})
	watch([visible, inView], () => {
		const track = tracks[current.value]
		if (!visible.value || !inView.value) {
			resetBurst()
			if (busy.value) settle()
			else track.pause()
		} else if (track.lit) track.resume()
		else checkLight()
	})
	watchTextSize(() => inView.value && shine.value ? viewport.value : null,
		[() => props.windowClass, () => props.windowStyle, () => props.copyable], checkLight)
	onMounted(checkLight)
	onBeforeUnmount(() => {
		alive = false
		revision++
		clearTimeout(deadline)
		clearTimeout(quiet)
		for (const track of tracks) track.release()
		fx?.dispose()
	})
	return { viewport, hosts, labels, surfaces, texts, current, flow, page, checkLight }
}
