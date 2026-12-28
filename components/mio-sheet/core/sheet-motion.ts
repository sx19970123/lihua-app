// 运动：面板位移的唯一写口、帧循环与弹簧、相位状态机、开合与回位
import { nextTick } from 'vue'
import { createSpringControl } from '@/utils/mio/spring'
import type { SheetContext } from '../sheet-context'

// 不支持帧回调时的定时器间隔，也作为首次采样的默认步长（ms）。
const FRAME_MS = 16
// 点击关闭直接缓出，入场和中途重新展开保留渐进起步。
const ENTER_MS = 360
const REOPEN_MS = 300
const CLOSE_MS = 220
const enterRest = (t : number) => (1 - t) * (1 - t) * (1 - t) * (1 + 3 * t)
const closeRest = (t : number) => (1 - t) * (1 - t)
const SETTLE_X = 0.5

export type SheetMotion = {
	// 唯一写口：面板位移、遮罩进度同帧下发
	writeY : (y : number) => void
	// 新挂载的遮罩即使进度未变也要同步当前位置。
	syncMask : (force ?: boolean) => void
	// 是否有动画在跑（补间、进场或弹簧）
	animating : () => boolean
	stopAnims : () => void
	// 传入松手速度（px/ms，向下为正）时由弹簧接手，停顿后松手传 0。
	slideTo : (open : boolean, velocity ?: number) => void
	// 露头面板进场：整块面板从屏幕外升到关闭位
	slideIn : () => void
	// 关闭位变化后重新对位
	realign : () => void
	// 切换目标并通知外部
	setOpened : (next : boolean, anchor ?: number) => void
	// 展开到目标档位，从关闭位展开时按入场处理
	open : (anchor ?: number) => void
	// 收起到关闭位
	close : () => void
}

export const createSheetMotion = (ctx : SheetContext) : SheetMotion => {
	let frameId : number | null = null
	// 补间只在开合期间逐帧申请。微信与未验证的基座仍走原调度。
	// #ifdef APP-IOS || APP-ANDROID || WEB
	const useFrames = typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function'
	// #endif
	// 取消前排队的旧帧不能再写回上一个档位。
	let frameGeneration = 0
	// 面板位移和上提回弹互斥，共用同一个弹簧。
	const spring = createSpringControl(360, 34, 0.8, 40, true)
	let springing = false
	let targetY = 0
	const animating = () => frameId != null || springing

	// 露头进场时面板在移动，独立遮罩的进度始终为 0。
	let maskProgress = -1
	const syncMask = (force : boolean = false) => {
		const mask = ctx.maskEl.value
		if (ctx.stack == null && mask == null) return
		const beyond = ctx.panelH.value - ctx.sheetY - ctx.closedH
		const span = (ctx.anchors.firstHeight ?? ctx.panelH.value) - ctx.closedH
		const p = span > 0 ? Math.max(0, Math.min(1, beyond / span)) : 1
		if (ctx.stack != null) {
			ctx.stackEntry.progress.value = p
			if (ctx.phase === 'drag' && p > 0 && ctx.stackIndex.value < 0 && !ctx.stackCovered.value) {
				ctx.stack.add(ctx.stackEntry)
			}
		}
		if (mask != null && (force || p !== maskProgress)) {
			maskProgress = p
			mask.setProgress(p)
		}
	}

	// 位移和遮罩进度同帧下发，只有静止位需要同步平台落点。
	const writeY = (y : number) => {
		ctx.sheetY = y
		ctx.anchors.expand(y)
		ctx.platform.move(y)
		if (!animating() && ctx.mode !== 'sheet') {
			ctx.platform.rest(y)
		}
		if (ctx.peek.value) ctx.peekShadowVisible.value = y >= ctx.layout.yClosed()
		syncMask()
	}

	// 新手势或反向开合接管时，旧动画不再发送完成事件。
	const stopAnims = () => {
		spring.cancel()
		springing = false
		frameGeneration++
		if (frameId == null) return
		const id = frameId
		frameId = null
		// #ifdef APP-IOS || APP-ANDROID || WEB
		if (useFrames) {
			cancelAnimationFrame(id)
			return
		}
		// #endif
		clearInterval(id)
	}

	// 共用帧循环，曲线给出剩余行程比例。
	const tweenTo = (to : number, duration : number, rest : (t : number) => number, done : () => void) => {
		const from = ctx.sheetY
		let start = -1
		const generation = frameGeneration
		const tick = (_timestamp ?: number) => {
			if (generation !== frameGeneration) return
			const now = Date.now()
			if (start < 0) start = now - FRAME_MS
			const t = (now - start) / duration
			if (t >= 1) {
				stopAnims()
				writeY(to)
				done()
				return
			}
			writeY(to + (from - to) * rest(t))
			// #ifdef APP-IOS || APP-ANDROID || WEB
			if (useFrames && generation === frameGeneration) frameId = requestAnimationFrame(tick)
			// #endif
		}
		// #ifdef APP-IOS || APP-ANDROID || WEB
		if (useFrames) {
			frameId = requestAnimationFrame(tick)
			return
		}
		// #endif
		frameId = setInterval(tick, FRAME_MS)
	}

	// 只保留最近一次开合目标的完成事件，反向时覆盖。
	let pendingCompletion : 'open' | 'close' | null = null

	// 动画期间的内容变化只补量一次，收起后已隐藏的面板跳过。
	const flushFit = () => {
		if (!ctx.fitPending) return
		ctx.fitPending = false
		if (ctx.shown.value) ctx.content.fitLayout()
	}

	const finishOpen = () => {
		ctx.phase = 'open'
		const measuring = ctx.anchors.settle()
		flushFit()
		if (pendingCompletion === 'open') {
			pendingCompletion = null
			// 从露头直接拖到一档时，视口刚刚调整，沿用落位后排队的量测。
			if (!measuring) ctx.gesture.scroll.measure()
			ctx.emit('open')
		}
	}

	// 到达关闭位并通知外部；露头模式面板常驻
	const finishClose = () => {
		ctx.phase = 'closed'
		ctx.anchors.reset()
		ctx.stack?.remove(ctx.stackEntry)
		if (ctx.stack != null) ctx.stackEntry.leaving.value = false
		if (!ctx.form.value.peek) {
			ctx.shown.value = false
			// 面板已隐藏：按住未松的触摸不再带动面板
			ctx.dragTouchId = null
			ctx.mode = 'none'
		}
		flushFit()
		if (pendingCompletion === 'close') {
			pendingCompletion = null
			ctx.emit('close')
		}
	}

	const slideTo = (open : boolean, velocity ?: number) => {
		stopAnims()
		if (ctx.stack != null) ctx.stackEntry.leaving.value = !open
		// 上提部分由独立的形变承载，回弹时不移动面板的底边。
		targetY = open ? ctx.anchors.offset() : ctx.layout.yClosed()
		if (open && ctx.lift.value > 0 && targetY === 0) {
			ctx.phase = 'settle'
			springing = true
			spring.run(ctx.lift.value, 0, -(velocity ?? 0) * 1000, (x : number) => {
				ctx.liftOffset.value = Math.max(0, Math.min(ctx.liftLimit.value * 0.99, x))
			}, () => {
				springing = false
				writeY(0)
				finishOpen()
			})
			return
		}
		ctx.liftOffset.value = 0
		const entering = open && ctx.phase === 'closed'
		ctx.phase = !open ? 'leave' : entering ? 'enter' : 'settle'
		const to = targetY
		const done = open ? finishOpen : finishClose
		if (Math.abs(ctx.sheetY - to) <= SETTLE_X || (!open && ctx.sheetY > to)) {
			writeY(to)
			done()
			return
		}
		if (velocity == null) {
			if (open) tweenTo(to, entering ? ENTER_MS : REOPEN_MS, enterRest, done)
			else tweenTo(to, CLOSE_MS, closeRest, done)
			return
		}
		springing = true
		spring.run(ctx.sheetY, to, velocity * 1000, (y : number) => {
			// 快甩越过边界时，弹簧继续收敛，面板只在可见位置变化时更新。
			const next = Math.max(0, Math.min(ctx.layout.yClosed(), y))
			if (next !== ctx.sheetY) writeY(next)
		}, () => {
			// 即使提前到达边界，也要在结束时同步平台落点。
			springing = false
			ctx.platform.rest(to)
			done()
		})
	}

	// 露头从屏幕外滑到关闭位，期间仍是关闭态。
	const slideIn = () => {
		stopAnims()
		const to = ctx.layout.yClosed()
		if (ctx.sheetY <= to) {
			writeY(to)
			flushFit()
		} else {
			tweenTo(to, ENTER_MS, enterRest, flushFit)
		}
	}

	// 窗口和档位变化后，以新的关闭位或目标展开位为准。
	const realign = () => {
		if (ctx.preparingPeek.value) {
			writeY(ctx.panelH.value)
			return
		}
		if (ctx.phase === 'closed') {
			// 关闭位恒为 yClosed（含自动高度量取中：此时 opened 已置真，但面板仍在关闭位等入场）
			if (!animating()) {
				writeY(ctx.layout.yClosed())
			} else {
				// 进场中：从当前位置改指向新的关闭位
				slideIn()
			}
		} else if (ctx.phase === 'open') {
			writeY(ctx.anchors.offset())
			ctx.anchors.settle()
		} else if (ctx.phase === 'leave') {
			slideTo(false)
		} else if (ctx.phase === 'enter' || ctx.phase === 'settle') {
			if (targetY !== ctx.anchors.offset()) slideTo(true)
			else writeY(ctx.sheetY)
		}
	}

	// 档位之间沿用当前开合状态，只在跨过收起位时改变可见性。
	const setOpened = (next : boolean, anchor ?: number) => {
		ctx.anchors.select(next, anchor)
		if (next && ctx.phase === 'closed' && ctx.anchors.active) ctx.anchors.reset()
		if (next === ctx.opened.value) return
		ctx.visibilityRevision++
		ctx.opened.value = next
		pendingCompletion = next ? 'open' : 'close'
		if (next) {
			if (ctx.stack != null) {
				ctx.stackEntry.leaving.value = false
				ctx.stack.add(ctx.stackEntry)
			}
			if (ctx.props.visible !== true) {
				ctx.emit('update:visible', true)
			}
		} else {
			ctx.emit('update:visible', false)
		}
	}

	// 外部开合目标优先，旧手势的 end/cancel 不再提交。
	const releaseDrag = () => {
		if (ctx.phase === 'drag') {
			ctx.dragTouchId = null
			ctx.mode = 'none'
		}
	}

	// 展开到目标档位，从关闭位展开时按入场处理
	const open = (anchor ?: number) => {
		// 手势提交后 v-model 会回写同一目标，保留在途的弹簧和量测。
		if (ctx.opened.value && ctx.phase !== 'drag') {
			if (anchor != null && ctx.anchors.select(true, anchor)) slideTo(true)
			return
		}
		releaseDrag()
		const enter = ctx.phase === 'closed'
		ctx.preparingPeek.value = false
		if (enter) {
			ctx.layout.measure()
			writeY(ctx.layout.yClosed())
			ctx.mounted.value = true
			ctx.shown.value = true
		}
		setOpened(true, anchor)
		if (enter) {
			const revision = ctx.visibilityRevision
			if (ctx.autoFit.value) {
				// 自然布局完成后，按面板实际行程入场。
				nextTick(() => {
					if (revision !== ctx.visibilityRevision) {
						return
					}
					ctx.content.fitLayout(true, () => {
						if (!ctx.opened.value || !ctx.shown.value) {
							return
						}
						writeY(ctx.layout.yClosed())
						slideTo(true)
					})
				})
				return
			}
			nextTick(() => {
				if (revision === ctx.visibilityRevision) {
					ctx.content.fitLayout(true)
				}
			})
		}
		slideTo(true)
	}

	// 收起到关闭位
	const close = () => {
		if (!ctx.opened.value && (ctx.phase === 'closed' || ctx.phase === 'leave')) {
			return
		}
		releaseDrag()
		setOpened(false)
		slideTo(false)
	}

	return { writeY, syncMask, animating, stopAnims, slideTo, slideIn, realign, setOpened, open, close }
}
