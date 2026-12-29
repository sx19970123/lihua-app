// 运动：面板位移、遮罩与堆叠共用同一次采样。手势和开合状态决定目标。
import { nextTick, watch } from 'vue'
import { createNumberTrack } from '@/shared/mio/motion/core/number-track'
import type { SheetContext } from '../sheet-context'

// 点击关闭直接缓出，入场和中途重新展开保留渐进起步。
const ENTER_MS = 360
const REOPEN_MS = 300
const CLOSE_MS = 220
// 必要动效只保留从当前位置到目标的短缓出，不改变松手选档。
const ESSENTIAL_MS = 140
const enterRest = (t : number) => (1 - t) * (1 - t) * (1 - t) * (1 + 3 * t)
const closeRest = (t : number) => (1 - t) * (1 - t)
const SETTLE_X = 0.5
// 松手初速以 px/s 计。弹簧按距离和速度停稳，长时间未收到帧时直接落位。
const STIFFNESS = 360
const DAMPING = 34
const MAX_SPEED = 2000
const SPRING_LIMIT_MS = 1000

export type SheetMotion = {
	// 唯一写口：面板位移、遮罩进度同帧下发
	writeY : (y : number) => void
	// 新挂载的遮罩即使进度未变也要同步当前位置。
	syncMask : (force ?: boolean) => void
	// 是否有动画在跑（补间、进场或弹簧）
	animating : () => boolean
	stopAnims : () => void
	dispose : () => void
	// 完整动效下用松手速度（px/ms，向下为正）接续弹簧，停顿后松手传 0。
	slideTo : (open : boolean, velocity ?: number) => void
	// 露头面板进场：整块面板从屏幕外升到关闭位
	slideIn : () => void
	// 关闭位变化后重新对位
	realign : (previousTop ?: number, animatePeek ?: boolean) => void
	// 同轮更新模型和档位配置时只提交一次目标。
	syncModel : (open : boolean, anchor ?: number, relayout ?: boolean) => void
	// 切换目标并通知外部
	setOpened : (next : boolean, anchor ?: number) => void
	// 展开到目标档位，从关闭位展开时按入场处理
	open : (anchor ?: number) => void
	// 收起到关闭位
	close : () => void
}

export const createSheetMotion = (ctx : SheetContext) : SheetMotion => {
	// 开合、换档和上提回弹互斥。每个面板只持有自己的轨道，帧请求由 Motion 合并。
	const track = createNumberTrack()
	let disposed = false
	let playing = false
	let targetY = 0
	const animating = () => playing

	// 露头进场时面板在移动，独立遮罩的进度始终为 0。
	let maskProgress = -1
	const syncMask = (force : boolean = false) => {
		const mask = ctx.maskEl.value
		if (ctx.stack == null && mask == null) return
		const beyond = ctx.panelH.value - ctx.sheetY - ctx.closedH
		// 抽屉第一档达到最大暗度。浮动面板在收起位至最高档之间连续渐变。
		const full = ctx.peek.value ? ctx.panelH.value : (ctx.anchors.firstHeight ?? ctx.panelH.value)
		const span = full - ctx.closedH
		const collapsed = ctx.peek.value && ctx.phase === 'closed'
		const p = collapsed || span <= 0 ? 0 : Math.max(0, Math.min(1, beyond / span))
		if (ctx.stack != null) ctx.stackEntry.progress.value = p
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
		if (ctx.peek.value) ctx.peekShadowVisible.value = ctx.closedH > 0 && y >= ctx.layout.yClosed() && y < ctx.panelH.value
		syncMask()
	}

	// 接管时保留最后一次已显示的位置，手指移动直接走 writeY。
	const stopAnims = () => {
		playing = false
		track.cancel()
	}

	// 外部开合目标优先，旧手势的 end/cancel 不再提交。
	const releaseDrag = () => {
		ctx.dragTouchId = null
		ctx.mode = 'none'
	}

	// 轨道同步提交的起点已在屏幕上。只采样中间帧，结束时精确写入落点。
	const tweenTo = (to : number, duration : number, rest : (t : number) => number, done : () => void) => {
		const from = ctx.sheetY
		playing = true
		track.play(duration, elapsed => {
			if (elapsed > 0 && elapsed < duration) writeY(to + (from - to) * rest(elapsed / duration))
		}, () => {
			playing = false
			writeY(to)
			done()
		})
	}

	// 半隐式欧拉步进保留松手速度与阻尼手感。长帧最多推进 40ms，避免回弹越过稳定范围。
	const springTo = (from : number, to : number, speed : number, write : (x : number) => void, done : () => void) => {
		let x = from
		let v = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed))
		let last = 0
		playing = true
		track.play(SPRING_LIMIT_MS, elapsed => {
			const dt = Math.min(0.04, (elapsed - last) / 1000)
			last = elapsed
			v += (-STIFFNESS * (x - to) - DAMPING * v) * dt
			x += v * dt
			if (elapsed < SPRING_LIMIT_MS && (Math.abs(x - to) >= 0.8 || Math.abs(v) >= 40)) {
				write(x)
				return
			}
			track.cancel()
			write(to)
			playing = false
			done()
		})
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
			if (!measuring && !ctx.pageHidden.value) ctx.gesture.scroll.measure()
			ctx.host.open?.()
		}
		ctx.host.settled?.(ctx.anchors.current.value)
	}

	// 到达关闭位并通知外部；露头模式面板常驻
	const finishClose = () => {
		ctx.phase = 'closed'
		ctx.anchors.reset()
		ctx.stack?.remove(ctx.stackEntry)
		if (ctx.stack != null) ctx.stackEntry.leaving.value = false
		if (!ctx.form.value.peek) {
			ctx.shown.value = false
			releaseDrag()
		}
		flushFit()
		if (pendingCompletion === 'close') {
			pendingCompletion = null
			ctx.host.close?.()
		}
		ctx.host.settled?.(0)
	}

	const slideTo = (open : boolean, velocity ?: number) => {
		stopAnims()
		if (ctx.stack != null) ctx.stackEntry.leaving.value = !open
		// 上提部分由独立的形变承载，回弹时不移动面板的底边。
		targetY = open ? ctx.anchors.offset() : ctx.layout.yClosed()
		if (!ctx.pageHidden.value && open && ctx.lift.value > 0 && targetY === 0) {
			ctx.phase = 'settle'
			springTo(ctx.lift.value, 0, -(velocity ?? 0) * 1000, (x : number) => {
				ctx.liftOffset.value = Math.max(0, Math.min(ctx.liftLimit.value * 0.99, x))
			}, () => {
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
		if (ctx.pageHidden.value || Math.abs(ctx.sheetY - to) <= SETTLE_X || (!open && ctx.sheetY > to)) {
			writeY(to)
			done()
			return
		}
		if (ctx.essential.value) {
			tweenTo(to, ESSENTIAL_MS, closeRest, done)
			return
		}
		if (velocity == null) {
			if (open) tweenTo(to, entering ? ENTER_MS : REOPEN_MS, enterRest, done)
			else tweenTo(to, CLOSE_MS, closeRest, done)
			return
		}
		springTo(ctx.sheetY, to, velocity * 1000, (y : number) => {
			// 快甩越过边界时，弹簧继续收敛，面板只在可见位置变化时更新。
			const next = Math.max(0, Math.min(ctx.layout.yClosed(), y))
			if (next !== ctx.sheetY) writeY(next)
		}, () => {
			// 即使提前到达边界，也要在结束时同步平台落点。
			ctx.platform.rest(to)
			done()
		})
	}

	// 首次露头或修改收起高度时，保持收起态并从当前像素位置过渡。
	const slideIn = () => {
		stopAnims()
		const to = ctx.layout.yClosed()
		if (ctx.pageHidden.value || Math.abs(ctx.sheetY - to) <= SETTLE_X) {
			writeY(to)
			flushFit()
		} else if (ctx.essential.value) {
			tweenTo(to, ESSENTIAL_MS, closeRest, flushFit)
		} else if (ctx.sheetY > to) {
			tweenTo(to, ENTER_MS, enterRest, flushFit)
		} else {
			tweenTo(to, CLOSE_MS, closeRest, flushFit)
		}
	}

	// 保持已提交的目标，按当前动效偏好或页面可见性继续。
	const resumeTarget = () => {
		if (ctx.phase === 'closed') slideIn()
		else slideTo(ctx.opened.value)
	}
	watch([ctx.essential, () => ctx.props.liftEnabled], ([essential, enabled], [wasEssential]) => {
		const reduce = essential && !wasEssential
		const cancelLift = enabled === false && ctx.liftOffset.value > 0
		if (!reduce && !cancelLift) return
		ctx.liftOffset.value = 0
		if (playing) resumeTarget()
	}, { flush: 'sync' })

	// 旧的拖动基准已失效，按屏幕上当前顶边换算新行程内的起点。
	const rebase = (previousTop : number, bottom : number = ctx.layout.yClosed()) => {
		releaseDrag()
		const y = ctx.sheetY + previousTop - ctx.panelTop.value
		if (y > 0) ctx.liftOffset.value = 0
		writeY(Math.max(0, Math.min(bottom, y)))
	}

	// 窗口和档位变化后，以新的关闭位或目标展开位为准。
	const realign = (previousTop : number = ctx.panelTop.value, animatePeek : boolean = false) => {
		const shifted = previousTop !== ctx.panelTop.value
		if (ctx.preparingPeek.value) {
			writeY(ctx.panelH.value)
		} else if (ctx.phase === 'closed') {
			// 自然高度尚未量好时仍在关闭位。只有露头进场和露出高度变化需要过渡。
			if (playing || animatePeek) {
				if (shifted) rebase(previousTop, ctx.panelH.value)
				slideIn()
			} else {
				writeY(ctx.layout.yClosed())
			}
		} else if (ctx.phase === 'drag' || (playing && shifted)) {
			rebase(previousTop)
			slideTo(ctx.opened.value)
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
		// 浮动面板收起后仍挂载，未完成的头部量测仍适用。
		if (!ctx.peek.value) ctx.visibilityRevision++
		ctx.opened.value = next
		pendingCompletion = next ? 'open' : 'close'
		if (next) {
			if (ctx.stack != null) {
				ctx.stackEntry.leaving.value = false
				ctx.stack.add(ctx.stackEntry)
			}
			if (ctx.props.visible !== true) {
				ctx.host.visible?.(true)
			}
		} else {
			ctx.host.visible?.(false)
		}
	}

	// 离页时撤销未提交的拖动，已提交的开合和换档直接落位。
	watch(ctx.pageHidden, hidden => {
		if (!hidden) return
		releaseDrag()
		if (playing || ctx.phase === 'drag') resumeTarget()
	}, { flush: 'sync' })

	// 展开到目标档位，从关闭位展开时按入场处理
	const open = (anchor ?: number) => {
		if (disposed) return
		// 手势提交后 v-model 会回写同一目标，保留在途的弹簧和量测。
		if (ctx.opened.value && ctx.phase !== 'drag') {
			if (anchor != null && ctx.anchors.select(true, anchor)) {
				releaseDrag()
				slideTo(true)
			}
			return
		}
		releaseDrag()
		const enter = ctx.phase === 'closed'
		ctx.preparingPeek.value = false
		if (enter) {
			// 露头仍在移动时按屏幕上的可见高度接续，避免跳到尚未到达的收起位。
			const visibleH = ctx.peek.value && playing ? ctx.panelH.value - ctx.sheetY : null
			ctx.layout.measure()
			writeY(visibleH == null ? ctx.layout.yClosed() : Math.max(0, ctx.panelH.value - visibleH))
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
		if (disposed) return
		releaseDrag()
		if (!ctx.opened.value && (ctx.phase === 'closed' || ctx.phase === 'leave')) return
		setOpened(false)
		slideTo(false)
	}

	// 删除旧档时先按新行程换算当前位置，避免就近落入中间档或提前发出关闭事件。
	const syncModel = (next : boolean, anchor ?: number, relayout : boolean = false) => {
		if (relayout && ctx.phase !== 'closed') {
			const top = ctx.panelTop.value
			if (ctx.layout.prepareTarget()) {
				rebase(top)
				setOpened(next, anchor)
				slideTo(next)
				return
			}
		} else if (relayout && (!next || ctx.opened.value)) {
			// 从收起位展开由 open 量窗。收起或仍在等首次量测时才需单独刷新。
			ctx.layout.refresh(true)
		}
		if (next) open(anchor)
		else close()
	}

	// 业务侧保留的旧方法在组件卸载后不应再启动轨道或发事件。
	const dispose = () => {
		disposed = true
		pendingCompletion = null
		releaseDrag()
		stopAnims()
	}
	return { writeY, syncMask, animating, stopAnims, slideTo, slideIn, realign, syncModel, setOpened, open, close, dispose }
}
