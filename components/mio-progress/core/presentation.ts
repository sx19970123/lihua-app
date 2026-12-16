import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { createSliderPlayback } from '@/utils/mio/slider-motion'
import { alpha, darkPalette, lightPalette, mix, pickTextOn, readableColorOn, resolveColors, solidLabelColors } from '@/utils/mio/components/color'
import { MIO_ON_COLOR } from '@/utils/mio/tokens'
import type { MioProgressPhase, MioProgressProps } from '../types'

const phaseText = { preparing: '准备中', finishing: '收尾中', completed: '已完成', failed: '失败' }
const MAX_FILL_MS = 220

/** 仅显式进入收尾或完成才强制满格。失败按调用方保留的数值展示。 */
function progressValue(value: number | undefined, phase: MioProgressPhase) {
	if (phase === 'preparing') return 0
	if (phase === 'finishing' || phase === 'completed') return 100
	return value != null && Number.isFinite(value) ? Math.max(0, Math.min(value, 100)) : 0
}

/** 速度按每毫秒走过的百分点计算。单次变更只有缓出段，连续上报先从当前速度平滑衔接。 */
function planFill(from: number, target: number, velocity: number, interval: number) {
	const distance = target - from
	// 给下一次上报留一帧余量。旧速度过快时限制接续速度，避免在下一次上报前提前停住。
	const follow = interval >= 0 && interval <= MAX_FILL_MS
		? Math.min(200, Math.max(32, interval + 16))
		: 0
	const initial = follow > 0 && Math.abs(velocity * follow) > Math.abs(distance) ? distance / follow : velocity
	// 停更后用最多 64ms 减速，单次改值沿用原本的 90–220ms 缓出。
	const brake = follow ? Math.min(64, MAX_FILL_MS - follow) : 90 + 130 * Math.sqrt(Math.abs(distance) / 100)
	// 前段从 initial 匀变速到 speed，后段由 speed 减到零。两段速度曲线的面积恰好等于剩余距离。
	const speed = (2 * distance - initial * follow) / (follow + brake)
	return { from, target, initial, speed, follow, brake }
}

/** 同向上报接续上一帧的速度，反向、切阶段和离屏时清空惯性。 */
export function useProgressFill(value: Readonly<Ref<number>>, phase: Readonly<Ref<MioProgressPhase>>, visible: Readonly<Ref<boolean>>) {
	const fill = ref(value.value)
	const player = createSliderPlayback()
	let lastFrame: number | null = null
	let lastReport = 0
	let velocity = 0
	let start = 0
	let run: ReturnType<typeof planFill> | null = null

	function draw(ms: number) {
		if (!run) return true
		const { from, target, initial, speed, follow, brake } = run
		const elapsed = ms - start
		if (elapsed >= follow + brake) {
			lastFrame = null
			velocity = 0
			fill.value = target
			return true
		}
		lastFrame = ms
		if (elapsed <= 0) return false
		if (elapsed < follow) {
			velocity = initial + (speed - initial) * elapsed / follow
			fill.value = from + (initial + velocity) * elapsed / 2
		} else {
			const remaining = follow + brake - elapsed
			velocity = speed * remaining / brake
			fill.value = target - velocity * remaining / 2
		}
		return false
	}

	watch([value, phase, visible], ([target, state, shown], [, previous, wasShown]) => {
		if (!shown || !wasShown || state !== 'running' || previous !== 'running' || target === fill.value) {
			player.cancel()
			lastFrame = null
			run = null
			velocity = 0
			fill.value = target
			return
		}
		const now = Date.now()
		const sameDirection = run && (target - fill.value) * (run.target - run.from) > 0
		if (!sameDirection) velocity = 0
		run = planFill(fill.value, target, velocity, sameDirection ? now - lastReport : Infinity)
		lastReport = now
		// 多次改值共用已排队的下一帧，按上次绘制时间接续。
		start = lastFrame ?? 0
		if (lastFrame == null) player.play(draw)
	})
	onBeforeUnmount(player.cancel)
	return fill
}

/** 读数和持续动效由真实进度决定，不受填充动画或轨道是否离屏影响。 */
export function useProgressValue(props: MioProgressProps, visible: Ref<boolean>) {
	const phase = computed(() => props.phase ?? 'running')
	const value = computed(() => progressValue(props.value, phase.value))
	const text = computed(() => {
		if (props.showValue === false) return ''
		if (props.valueFormatter) return props.valueFormatter(value.value, phase.value)
		if (phase.value !== 'running') return phaseText[phase.value]
		// 小数按真实比例填充，接近两端时避免提前显示为零或满格。
		if (value.value > 0 && value.value < 1) return '<1%'
		if (value.value > 99 && value.value < 100) return '>99%'
		return Math.round(value.value) + '%'
	})
	const effect = computed(() => {
		if (!visible.value) return ''
		if (phase.value === 'preparing') return 'prepare'
		if (phase.value === 'finishing') return 'finish'
		return phase.value === 'running' && props.pulse && value.value > 0 ? 'pulse' : ''
	})
	// 没有循环动效时，连续收到两次改值才开始观察。离屏后仍按上报节奏决定何时停止观察。
	const streaming = ref(false)
	let lastChange = -Infinity
	watch(() => visible.value && phase.value === 'running' && !props.pulse ? value.value : null, (next, prev) => {
		const now = Date.now()
		const changed = next != null && prev != null
		streaming.value = changed && now - lastChange <= MAX_FILL_MS
		lastChange = changed ? now : -Infinity
	})
	// 连续更新只维护一个计时器，避免每收到一个值就重新排队。
	watch(streaming, (active, _, cleanup) => {
		if (!active) return
		function checkIdle() {
			const remaining = MAX_FILL_MS - (Date.now() - lastChange)
			if (remaining > 0) timer = setTimeout(checkIdle, remaining)
			else streaming.value = false
		}
		let timer = setTimeout(checkIdle, MAX_FILL_MS)
		cleanup(() => clearTimeout(timer))
	})
	const tracking = computed(() => !!effect.value || streaming.value)
	return { value, phase, text, effect, tracking }
}

/** 有读数的实底沿用按钮的色对，底轨与填充分开选字。 */
function progressColors(props: MioProgressProps, dark: boolean) {
	const palette = dark ? darkPalette : lightPalette
	const input = props.phase === 'failed' ? 'danger' : props.color ?? 'primary'
	const tint = resolveColors(input, dark)
	const fill = tint ? solidLabelColors(input, tint, dark) : { background: palette.primarySolid, text: MIO_ON_COLOR }
	const trackColor = props.trackColor ?? ''
	// 尚无填充时用浅危险色标记底轨，避免为提示失败而虚构一段进度。
	const emptyFailure = props.phase === 'failed' && progressValue(props.value, props.phase) === 0
	const rail = emptyFailure ? null : resolveColors(trackColor, dark)
	const track = emptyFailure && tint?.tintBorder
		? { background: tint.tintBorder, text: readableColorOn(palette.danger, tint.tintBorder) }
		: rail?.base ? solidLabelColors(trackColor, rail, dark)
		: { background: palette.secondaryActiveBg, text: pickTextOn(palette.secondaryActiveBg) ?? palette.emphasisColor }
	const shine = props.phase === 'finishing'
	const light = alpha(MIO_ON_COLOR, shine ? .64 : .43)
	const clear = alpha(MIO_ON_COLOR, 0)
	return {
		track: track.background, trackInk: track.text, fill: fill.background, fillInk: fill.text,
		graphicTrack: rail?.base ?? track.background, graphicFill: tint ? tint.base ?? fill.background : palette.primary,
		gradient: tint?.backgroundImage ? { backgroundImage: tint.backgroundImage } : null,
		sheen: 'linear-gradient(to right,' + clear + ',' + light + (shine ? ' 54%,' : ' 83%,') + clear + ')'
	}
}

/** 细轨保持图形色，在读数淡入前过渡到白字所需的实底色。 */
export function useProgressColors(props: MioProgressProps, theme: { isDark: boolean }, reveal: Readonly<Ref<number>>) {
	const palette = computed(() => progressColors(props, theme.isDark))
	return computed(() => {
		const colors = palette.value
		const t = reveal.value
		if (t >= 1 || (colors.fill === colors.graphicFill && colors.track === colors.graphicTrack)) return colors
		return {
			...colors,
			fill: mix(colors.graphicFill, colors.fill, t * 100),
			track: mix(colors.graphicTrack, colors.track, t * 100)
		}
	})
}
