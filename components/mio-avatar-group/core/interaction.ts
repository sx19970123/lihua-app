import { createAxisInput } from '@/shared/mio/motion/gesture/axis-input'
import { clock } from '@/shared/mio/motion/core/clock'
import type { ElementBox } from '@/utils/mio/components/measure'
import type { GroupContext } from '../avatar-group-context'
import { focusAt, focusStretch, hitCell, type Cell, type Member } from './layout'
import { createGroupScroll } from './scroll'

interface Actions {
	measure: () => Promise<ElementBox | null>
	placeTip: (box?: ElementBox) => void
	preview: (index: number, stretch: number) => void
	release: () => void
	activate: (cell: Cell) => void
	closeDetail: () => void
	change: (member: Member | null) => void
}

interface Press {
	x: number
	index: number
	time: number
	delta: number
	along: boolean
	released: boolean
	box: ElementBox | null
}

/** 命中基于静止坐标，焦点变化不依赖 Motion 的可用性。 */
export function createGroupInteraction(ctx: GroupContext, actions: Actions) {
	const scroll = createGroupScroll(ctx)
	let press: Press | null = null
	let ignoreUntil = 0
	let down: Cell | null = null
	let browsing = false
	// #ifdef WEB
	let mouseOrigin: number | null = null
	// #endif
	let pressTurn = 0

	function preview(index: number, stretch = 0, box?: ElementBox) {
		const member = ctx.layout.value.cells[Math.round(index)]?.member
		if (!member) return
		const starting = !ctx.focused.value
		if (ctx.focused.value?.id !== member.id) {
			ctx.focused.value = member
			if (starting) actions.placeTip(box)
			actions.change(member)
		}
		actions.preview(index, stretch)
	}

	function release() {
		pressTurn++
		if (!ctx.focused.value) return
		ctx.focused.value = null
		actions.change(null)
		actions.release()
	}

	function cancel() {
		if (press || browsing) ignoreUntil = clock.now() + 500
		browsing = false
		down = null
		press = null
		release()
	}

	function update(p: Press) {
		if (press !== p || !p.box) return
		const layout = ctx.layout.value
		const x = p.x - p.box.left
		const start = layout.cells[p.index]
		if (p.released) {
			press = null
			if (!start || p.along || clock.now() - p.time >= 450) { release(); return }
			if (!start.member || ctx.trigger.value !== 'click' || ctx.canDetail.value) release()
			tap(start, false, p.box)
		} else if (start?.member && (p.along || ctx.trigger.value === 'press')) {
			// 按下时锁定实际节点。从重叠区起拖，在到达相邻中心前逐渐消除起点偏差。
			const bias = start.x + layout.diameter / 2 - x
			const travel = layout.pitch + Math.sign(p.delta) * bias
			const remaining = travel > 0 ? Math.max(0, 1 - Math.abs(p.delta) / travel) : 0
			const index = p.along ? focusAt(layout, x + p.delta + bias * remaining) : p.index
			preview(index, p.along ? focusStretch(layout, x, p.delta) : 0, p.box)
		}
	}

	/** 子节点先标记此次命中的头像，父节点统一仲裁手势，不必等异步量测。 */
	function markCell(cell: Cell) {
		down = cell
	}

	function previewPressed(cell: Cell | null, x: number, y: number) {
		const layout = ctx.layout.value
		const show = (target: Cell | null, box?: ElementBox) => {
			if (!target?.member) return
			const index = layout.cells.findIndex(c => c.id === target.id)
			if (index >= 0) preview(index, 0, box)
		}
		if (cell) { show(cell); return }
		// 部分端只收到外层事件，换算为静止轨道坐标。滑动、松手或换代后丢弃迟到的结果。
		const turn = ++pressTurn
		actions.measure().then(box => {
			if (!box || turn !== pressTurn || !browsing) return
			const local = x - box.left
			const right = layout.cells[layout.memberCount]?.x ?? layout.port
			if (local < 0 || local >= right) return
			show(hitCell(layout, local + ctx.scrollLeft + scroll.overshoot, y - box.top), box)
		})
	}

	const input = createAxisInput({
		slop: 5, windowMs: 80, filterRelease: true,
		start(x, y) {
			// #ifdef WEB
			mouseOrigin = null
			// #endif
			const cell = down
			down = null
			if (ctx.hidden || ctx.detailId.value != null) return false
			// 收展时按钮仍在移动，让实际被点中的节点响应，避免按折叠终点误选成员。
			if (ctx.folding.value) {
				ignoreUntil = 0
				return false
			}
			const layout = ctx.layout.value
			if (scroll.native.value || layout.expandedFocus || (ctx.canDetail.value && !layout.focus)) {
				browsing = true
				ignoreUntil = 0
				if (layout.expandedFocus && ctx.trigger.value === 'press') previewPressed(cell, x, y)
				return true
			}
			if (!layout.focus) return false
			const p: Press = { x, index: -1, time: clock.now(), delta: 0, along: false, released: false, box: null }
			press = p
			actions.measure().then(box => {
				if (press !== p) return
				if (!box) {
					press = null
					ignoreUntil = 0
					return
				}
				p.box = box
				const target = cell ?? hitCell(layout, x - box.left, y - box.top)
				if (target) p.index = layout.cells.findIndex(entry => entry.id === target.id)
				update(p)
			})
			return true
		},
		sample(frame) {
			if (browsing) {
				if (frame.along || (frame.released && ctx.trigger.value === 'press')) release()
				if (frame.along) ignoreUntil = clock.now() + 400
				// #ifdef WEB
				if (frame.along && mouseOrigin != null) scroll.dragMouse(mouseOrigin - frame.delta)
				// #endif
				if (frame.released) browsing = false
				// 只仲裁点击和预览，保留横滚与外层页面纵滚的默认行为。
				return false
			}
			if (!press) return false
			press.delta = frame.delta
			press.along = frame.along
			press.released = frame.released
			if (frame.released) ignoreUntil = clock.now() + 500
			update(press)
			return frame.along
		},
		cancel
	})

	function reset() {
		input.reset()
		cancel()
	}

	/** 合成鼠标事件、次触点被单轴输入忽略时，不把它们的命中留给下一次按压。 */
	function touchStart(event: UniTouchEvent) {
		input.touchStart(event)
		down = null
	}

	function touchEnd(event: UniTouchEvent, cancelled: boolean) {
		const current = press
		input.touchEnd(event, cancelled)
		// #ifdef WEB
		// 折叠组在松手时直接打开名片，浏览器补发的 click 会落到刚挂载的遮罩上。
		// 展开组和普通点击仍由节点 click 打开，保留它们的默认事件。
		if (current?.released && !current.along && ctx.canDetail.value) event.preventDefault()
		// #endif
	}

	function mouseDown(event: MouseEvent) {
		input.mouseDown(event)
		// #ifdef WEB
		if (browsing && scroll.native.value) mouseOrigin = ctx.scrollLeft
		// #endif
		down = null
	}

	/** 点击模式无详情插槽时可点按切换昵称，键盘确认同样可用。 */
	function tap(cell: Cell, keyboard = false, box?: ElementBox) {
		if (ctx.hidden) return
		const layout = ctx.layout.value
		const toggleTip = ctx.trigger.value === 'click' && !ctx.canDetail.value && (layout.focus || layout.expandedFocus)
		if (cell.member && !ctx.folding.value && (toggleTip || (keyboard && layout.expandedFocus))) {
			const index = layout.cells.findIndex(current => current.id === cell.id)
			if (index < 0) return
			if (ctx.focused.value?.id === cell.id) release()
			else preview(index, 0, box)
		}
		actions.activate(cell)
	}

	function click(cell: Cell) {
		if (!press && !browsing && clock.now() >= ignoreUntil) tap(cell)
	}

	function onScroll(event: UniScrollEvent) {
		const before = ctx.scrollLeft + scroll.overshoot
		scroll.onScroll(event)
		if (ctx.scrollLeft + scroll.overshoot !== before) {
			if (browsing) ignoreUntil = clock.now() + 400
			release()
			actions.closeDetail()
		}
	}

	function keydown(event: { key: string, preventDefault: () => void }) {
		const layout = ctx.layout.value
		if (event.key === 'Escape' && (ctx.focused.value || ctx.detailId.value != null)) {
			reset()
			actions.closeDetail()
			event.preventDefault()
			return
		}
		if (!layout.focus) return
		const last = layout.memberCount - 1
		const index = layout.cells.findIndex(cell => cell.id === ctx.focused.value?.id)
		switch (event.key) {
			case 'Home': preview(0); break
			case 'End': preview(last); break
			case 'ArrowLeft': preview(index < 0 ? last : Math.max(0, index - 1)); break
			case 'ArrowRight': preview(Math.min(last, index + 1)); break
			case 'Enter':
			case ' ':
				if (index >= 0) actions.activate(layout.cells[index])
				break
			default: return
		}
		event.preventDefault()
	}

	return { ...input, touchStart, touchEnd, mouseDown, reset, markCell, click, tap, keydown, scroll, onScroll }
}
