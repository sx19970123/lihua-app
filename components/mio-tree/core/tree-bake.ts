import { computed, nextTick, onScopeDispose, ref, watch, type ComputedRef } from 'vue'
import { MIO_GAP_SM, MIO_LEADING_SM, MIO_ROW_HEIGHT } from '@/utils/mio/tokens'
import type { TreeContext, TreeState } from '../tree-context'

const EMPTY_HEIGHT = MIO_LEADING_SM + MIO_GAP_SM * 2
const DEFAULT_MAX_HEIGHT = 210
// 与行的收展动画同长，容器晚一帧起步，避免先裁掉正在收起的内容。
const ROW_ANIM_MS = 180
const FRAME = 16
const ANIM_HOLD_MS = 220
const SETTLE_DELAY = 260

export type TreeBake = {
	visibleCount: ComputedRef<number>
	scrollHeight: ComputedRef<number>
}

/** 收展结束切回静态类，避免页面恢复时重播。 */
function settle(state: TreeState) {
	state.nodeCls = state.shown ? 'mio-tree-node' : 'mio-tree-node mio-tree-node-collapsed'
	state.animUntil = 0
}

/** 仅可见性变化的行进入动画。连续操作共享一次收尾，换序后以当前节点为准。 */
function useRowAnimation(ctx: TreeContext) {
	const pending = new Set<TreeState>()
	let timer: ReturnType<typeof setTimeout> | undefined

	/** 收尾只处理仍在动画中的行。 */
	function finish() {
		timer = undefined
		for (const state of pending) settle(state)
		pending.clear()
	}

	watch([ctx.allStates, ctx.filter.rows, ctx.filter.titles, ctx.keyword], ([states, rows], [lastStates, lastRows]) => {
		const now = Date.now()
		let changed = false

		/** 同一行中途反向时刷新保持期，收尾队列只保留一份。 */
		function animate(state: TreeState, shown: boolean) {
			state.shown = shown
			state.nodeCls = shown ? 'mio-tree-node mio-tree-node-entering' : 'mio-tree-node mio-tree-node-collapsed-anim'
			state.animUntil = now + ANIM_HOLD_MS
			pending.add(state)
			changed = true
		}

		if (!lastRows || states !== lastStates) {
			// 换树或重排时按键恢复状态，新行直接落到稳态。
			pending.clear()
			for (const state of states) {
				const shown = rows.indices.has(state.key)
				if (!state.nodeCls) {
					state.shown = shown
					settle(state)
				} else if (state.shown !== shown) animate(state, shown)
				else if (state.animUntil) pending.add(state)
			}
		} else if (rows !== lastRows) {
			// 两份可见下标都已排序，跳过共同项，只访问显隐改变的节点。
			const before = lastRows.positions
			const after = rows.positions
			let i = 0, j = 0
			while (i < before.length || j < after.length) {
				const old = before[i] ?? Infinity
				const next = after[j] ?? Infinity
				if (old !== next) animate(states[Math.min(old, next)], next < old)
				if (old <= next) i++
				if (next <= old) j++
			}
		}

		for (const state of pending) {
			if (state.animUntil > now) continue
			settle(state)
			pending.delete(state)
		}
		if (changed || !pending.size) {
			if (timer != null) clearTimeout(timer)
			timer = changed ? setTimeout(finish, SETTLE_DELAY) : undefined
		}
	}, { immediate: true })

	onScopeDispose(() => { if (timer != null) clearTimeout(timer) })
}

/** 行负责内容动画，容器仅在可见高度变化时同步外层。 */
export const createTreeBake = (ctx: TreeContext): TreeBake => {
	useRowAnimation(ctx)
	const visibleCount = computed(() => ctx.filter.rows.value.positions.length)
	const targetHeight = computed(() => visibleCount.value ? visibleCount.value * MIO_ROW_HEIGHT : EMPTY_HEIGHT)
	const height = ref(targetHeight.value)
	const limit = computed(() => {
		const max = ctx.props.maxHeight ?? DEFAULT_MAX_HEIGHT
		return Number.isFinite(max) ? Math.max(0, max) : DEFAULT_MAX_HEIGHT
	})
	const scrollHeight = computed(() => Math.min(height.value, limit.value))

	/** 展开立即到位，收起逐帧向 ResizeTransition 报告实际高度差。 */
	function commit(value: number, duration: number) {
		const before = scrollHeight.value
		height.value = value
		const delta = scrollHeight.value - before
		if (delta) ctx.notifyResize(delta, duration)
	}

	watch(targetHeight, (target, _, cleanup) => {
		const from = height.value
		if (target >= from - 0.01) return commit(target, ROW_ANIM_MS)

		let stopped = false
		let timer: ReturnType<typeof setTimeout> | undefined
		let resume: (() => void) | undefined
		cleanup(() => {
			stopped = true
			if (timer != null) clearTimeout(timer)
			resume?.()
		})

		// 等行动画类提交后再开始计时。超过上限的收起不启动帧循环。
		nextTick(() => {
			if (stopped) return
			const start = Date.now() + FRAME
			/** 已过时间以容器晚起步的那一帧为零点。 */
			function sample(elapsed: number) {
				if (elapsed <= 0) return from
				if (elapsed >= ROW_ANIM_MS) return target
				return from + (target - from) * Math.sin(elapsed / ROW_ANIM_MS * Math.PI / 2)
			}

			/** 高度按 easeOutSine 变化，保持原有帧间距。 */
			function tick() {
				if (stopped) return
				const elapsed = Date.now() - start
				commit(sample(elapsed), 0)
				if (elapsed < ROW_ANIM_MS) timer = setTimeout(tick, FRAME)
			}
			if (target < limit.value) tick()
			else {
				// 中途改上限或再次收展时，沿原曲线接续到当前帧。
				const stop = watch(limit, () => {
					if (target >= limit.value) return
					resume?.()
				})
				resume = () => {
					stop()
					resume = undefined
					const elapsed = Date.now() - start
					const frame = Math.floor(elapsed / FRAME) * FRAME
					height.value = sample(frame)
					if (!stopped && frame < ROW_ANIM_MS) timer = setTimeout(tick, frame + FRAME - elapsed)
				}
			}
		})
	})

	return { visibleCount, scrollHeight }
}
