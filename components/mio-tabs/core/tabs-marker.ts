import { computed, ref, watch } from 'vue'
import type { ComputedRef } from 'vue'
import { MIO_GAP_XS } from '@/utils/mio/tokens'
import type { TabsVariant, TabOption } from '../types'

export const DEFAULT_INDICATOR_WIDTH = 20
export const DEFAULT_INDICATOR_HEIGHT = 3
const PILL_INSET_X = 2
const PILL_INSET_Y = 6
const REBOUND_MS = 100
const MOVE_MS = 180

type Cell = { center:number, width:number }

type MarkerProps = {
	variant?: TabsVariant
	disabled?: boolean
	indicatorWidth?: number
	indicatorHeight?: number
}

// 将连续进度映射到实际标题中心并推进指示器动画。
export function createTabsMarker(
	props: MarkerProps, pages: ComputedRef<TabOption[]>,
	position: ComputedRef<number>, followsProgress: ComputedRef<boolean>
) {
	const cells = ref(new Map<string, Cell>())
	function dimension(value: number | undefined, fallback: number) {
		return value != null && Number.isFinite(value) ? Math.max(0, value) : fallback
	}
	const markerWidth = computed(() => dimension(props.indicatorWidth, DEFAULT_INDICATOR_WIDTH))
	const markerHeight = computed(() => dimension(props.indicatorHeight, DEFAULT_INDICATOR_HEIGHT))
	function baseWidth(width: number) {
		return props.variant === 'pill' ? Math.max(0, width - PILL_INSET_X * 2) : markerWidth.value
	}
	const frame = computed(() => {
		const p = position.value
		if (p < 0) return null
		const a = cells.value.get(pages.value[Math.floor(p)].value)
		const b = cells.value.get(pages.value[Math.ceil(p)].value)
		if (!a || !b) return null
		const t = p-Math.floor(p)
		return {center:a.center+(b.center-a.center)*t, width:a.width+(b.width-a.width)*t}
	})
	// 两端经过同一段距离，中途前端先行，落定时恢复原宽。
	function stretchWidth(distance:number, progress:number, width:number):number {
		return Math.min(Math.abs(distance)*0.42,width*0.54,27)*Math.sin(Math.PI*progress)**2
	}
	type MarkerFrame = Cell & { stretch:number }
	const movingMarker = ref<MarkerFrame|null>(null)
	// App/Web 与屏幕刷新同步，小程序使用定时器推进。
	let cancelMarkerFrame:(()=>void)|null = null
	// 登记下一帧，并保留取消入口。
	function nextMarkerFrame(tick:()=>void) {
		// #ifdef APP || WEB
		const frameId = requestAnimationFrame(tick)
		cancelMarkerFrame = () => cancelAnimationFrame(frameId)
		// #endif
		// #ifndef APP || WEB
		const timer = setTimeout(tick,16)
		cancelMarkerFrame = () => clearTimeout(timer)
		// #endif
	}
	// 新点选、外部进度和卸载都可接管当前动画。
	function stopMarker() {
		cancelMarkerFrame?.()
		cancelMarkerFrame = null
		movingMarker.value = null
	}
	// 落位后沿移动方向轻微越过中心，再衰减回到目标位置。
	function rebound(target:Cell, distance:number) {
		const amplitude = Math.sign(distance)*Math.min(1.5,Math.abs(distance)*0.018)
		if (Math.abs(amplitude) < 0.25) { stopMarker(); return }
		const started = Date.now()
		function tick() {
			const t = Math.min(1,(Date.now()-started)/REBOUND_MS)
			if (t >= 1) { stopMarker(); return }
			const offset = amplitude*4*t*(1-t)**2
			movingMarker.value = {center:target.center+offset,width:target.width,stretch:0}
			nextMarkerFrame(tick)
		}
		tick()
	}
	// 每次反向都从转向点重新累计轮播实际带动的像素。
	let travel = 0
	// 独立点选在已有的 180ms 内完成拉伸与收拢。
	watch([frame,position],([to,p],[from,previous]) => {
		if (to && from && p === previous && to.center === from.center && to.width === from.width) return
		const start = movingMarker.value ?? from
		cancelMarkerFrame?.()
		cancelMarkerFrame = null
		if (!to || !start || props.variant === 'text') { stopMarker(); travel = 0; return }
		if (followsProgress.value) {
			movingMarker.value = null
			if (!from || previous < 0 || p === previous) { travel = 0; return }
			const step = to.center-from.center
			if (step*travel < 0) travel = 0
			travel += step
			if (Number.isInteger(p)) { rebound(to,travel); travel = 0 }
			return
		}
		travel = 0
		if (previous < 0 || p === previous) { stopMarker(); return }
		const distance = to.center-start.center
		if (distance === 0 && start.width === to.width) { stopMarker(); return }
		let started:number|null = null
		const initialStretch = 'stretch' in start ? Number(start.stretch) : 0
		function tick() {
			const now = Date.now()
			if (started == null) started = now
			const elapsed = Math.min(1,(now-started)/MOVE_MS)
			if (elapsed >= 1) { rebound(to!,distance); return }
			const t = 1-(1-elapsed)**2
			const w = start!.width+(to!.width-start!.width)*t
			const base = baseWidth(w)
			movingMarker.value = {center:start!.center+distance*t,width:w,stretch:initialStretch*(1-t)+stretchWidth(distance,t,base)}
			nextMarkerFrame(tick)
		}
		// 先锁定画面上的位置，再由下一次绘制启动位移。
		movingMarker.value = {center:start.center,width:start.width,stretch:initialStretch}
		nextMarkerFrame(tick)
	},{flush:'pre'})
	const markerBounds = computed(() => {
		const f = movingMarker.value ?? frame.value
		if (!f) return null
		const w = baseWidth(f.width)
		const p = position.value
		const first = pages.value[Math.floor(p)]
		const last = pages.value[Math.ceil(p)]
		const distance = first && last ? (cells.value.get(last.value)?.center ?? 0)-(cells.value.get(first.value)?.center ?? 0) : 0
		const stretched = w+(movingMarker.value?.stretch ?? stretchWidth(distance,p-Math.floor(p),w))
		return {center:f.center,width:stretched}
	})
	const markerStyle = computed(() => {
		const bounds = markerBounds.value
		if (!bounds) return ''
		const vertical = props.variant === 'pill'
			? 'top:'+PILL_INSET_Y+'px;bottom:'+PILL_INSET_Y+'px;'
			: 'bottom:'+MIO_GAP_XS+'px;height:'+markerHeight.value+'px;'
		return 'left:'+(bounds.center-bounds.width/2)+'px;width:'+bounds.width+'px;'+vertical+(props.disabled?'opacity:0.35;':'')
	})

	return { cells, frame, markerStyle, stopMarker }
}
