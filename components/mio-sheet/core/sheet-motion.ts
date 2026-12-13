// 运动：面板位移的唯一写口、帧循环与弹簧、相位状态机、开合与回位
import { nextTick } from 'vue'
import { createSpringControl } from '@/utils/mio/spring'
import type { SheetContext } from '../sheet-context'

// 帧间隔（ms）
const FRAME_MS = 16
// 入场时长（ms）：非露头模式从关闭位滑到展开位，行程较短时等比缩短（下限四分之一）；露头面板进场固定用全长
const ENTER_MS = 360
// 到位判定：距目标的位移不超过该值（px）视为已到达
const SETTLE_X = 0.5
// 松手回位：带速度松手（速度超过 SPRING_V，px/ms）走物理弹簧，停顿后松手走缓出补间；程序开合走 PANEL 曲线。
// 补间与程序开合时长同为 PANEL_MS（ms）
const SPRING_V = 0.3
const PANEL_MS = 300
const PANEL_AX = 0.22
const PANEL_AY = 0.8
const PANEL_BX = 0.28
const PANEL_BY = 1

export type SheetMotion = {
	// 唯一写口：面板位移、遮罩进度同帧下发
	writeY : (y : number) => void
	// 遮罩重新挂载时同步当前位置。
	syncMask : () => void
	// 是否有动画在跑（补间、进场或弹簧）
	animating : () => boolean
	stopAnims : () => void
	// 面板走到展开位或关闭位；enter=非露头模式从关闭位的入场；v=松手速度（px/ms，正值向下）；handOff=手指松手
	slideTo : (open : boolean, enter ?: boolean, v ?: number, handOff ?: boolean) => void
	// 露头面板进场：整块面板从屏幕外升到关闭位
	slideIn : () => void
	// 关闭位变化后重新对位
	realign : () => void
	// 切换目标并通知外部；返回是否有变化
	setOpened : (next : boolean) => boolean
	// 展开到全开；从关闭位展开时按入场处理
	open : () => void
	// 收起到关闭位
	close : () => void
}

export const createSheetMotion = (ctx : SheetContext) : SheetMotion => {
	let animTimer : number | null = null
	// #ifdef APP-IOS
	let frameId : number | null = null
	let frameGeneration = 0
	// #endif
	// 松手回位的物理弹簧：初速承接松手末速度；springing=弹簧在跑
	const settleSpring = createSpringControl()
	// 上提回位行程短，用更硬的弹簧；最后不到 1px 时直接落位。
	const liftSpring = createSpringControl(360, 34, 0.8, 40, true)
	let springing = false

	// 是否有动画在跑（补间、进场或弹簧）
	const animating = () : boolean => {
		// #ifdef APP-IOS
		return frameId != null || springing
		// #endif
		// #ifndef APP-IOS
		return animTimer != null || springing
		// #endif
	}

	// 遮罩透明度取关闭位到展开位之间的进度。
	const syncMask = () => {
		const beyond = ctx.panelH.value - ctx.sheetY - ctx.closedH
		const span = ctx.panelH.value - ctx.closedH
		const p = span > 0 ? Math.max(0, Math.min(1, beyond / span)) : 1
		if (ctx.stack != null) {
			ctx.stackEntry.progress.value = p
			if (ctx.phase === 'drag' && p > 0 && ctx.stackIndex.value < 0 && !ctx.stackCovered.value) {
				ctx.stack.add(ctx.stackEntry)
			}
		}
		ctx.maskEl.value?.setProgress(p)
	}

	// 位移和遮罩进度同帧下发，只有静止位需要同步平台落点。
	const writeY = (y : number) => {
		ctx.sheetY = y
		ctx.platform.move(y)
		if (!animating() && ctx.mode !== 'sheet') {
			ctx.platform.rest(y)
		}
		if (ctx.peek.value) ctx.peekShadowVisible.value = y >= ctx.layout.yClosed()
		syncMask()
	}

	// 取消当前帧循环和回位弹簧。
	const stopAnims = () => {
		settleSpring.cancel()
		liftSpring.cancel()
		springing = false
		// #ifdef APP-IOS
		frameGeneration++
		if (frameId != null) cancelAnimationFrame(frameId)
		frameId = null
		// #endif
		if (animTimer != null) {
			clearInterval(animTimer)
			animTimer = null
		}
	}

	// 帧循环：各段动画共用一个定时器，每帧送入自首帧起流逝的毫秒数（首帧记 FRAME_MS）
	const startFrames = (frame : (ms : number) => void) => {
		stopAnims()
		let t0 = -1
		// #ifdef APP-IOS
		const generation = frameGeneration
		const tick = () => {
			const now = Date.now()
			if (t0 < 0) t0 = now - FRAME_MS
			frame(now - t0)
			if (generation === frameGeneration) frameId = requestAnimationFrame(tick)
		}
		frameId = requestAnimationFrame(tick)
		// #endif
		// #ifndef APP-IOS
		animTimer = setInterval(() => {
			const now = Date.now()
			if (t0 < 0) {
				t0 = now - FRAME_MS
			}
			frame(now - t0)
		}, FRAME_MS)
		// #endif
	}

	// 缓动曲线 cubic-bezier(ax, ay, bx, by)：入参为时间比例，返回走过的行程比例。
	// 贝塞尔的横坐标不是时间：先用牛顿迭代由横坐标反解参数，再取纵坐标
	const ease = (x : number, ax : number, ay : number, bx : number, by : number) : number => {
		let t = x
		for (let i = 0; i < 4; i++) {
			const o = 1 - t
			const cx = 3 * o * o * t * ax + 3 * o * t * t * bx + t * t * t - x
			const dx = 3 * o * o * ax + 6 * o * t * (bx - ax) + 3 * t * t * (1 - bx)
			if (dx == 0) {
				break
			}
			t = t - cx / dx
		}
		t = Math.max(0, Math.min(1, t))
		const o = 1 - t
		return 3 * o * o * t * ay + 3 * o * t * t * by + t * t * t
	}

	// 停顿后松手的补间（缓出）：入参为时间比例，返回剩余行程比例
	const tweenRest = (x : number) : number => (1 - x) * (1 - x)

	// 入场曲线：速度线性升到峰值后按平方衰减；入参为时间比例，返回剩余行程比例
	const enterRest = (x : number) : number => (1 - x) * (1 - x) * (1 - x) * (1 + 3 * x)

	// 只保留最近一次开合目标的完成事件，反向时覆盖。
	let pendingCompletion : 'open' | 'close' | null = null

	// 到达展开位
	const finishOpen = () => {
		ctx.phase = 'open'
		// 动画期间的内容变化收尾后补量
		if (ctx.fitPending) {
			ctx.fitPending = false
			ctx.content.fitLayout()
		}
		if (pendingCompletion === 'open') {
			pendingCompletion = null
			ctx.gesture.scroll.measure()
			ctx.emit('open')
		}
	}

	// 到达关闭位并通知外部；露头模式面板常驻
	const finishClose = () => {
		writeY(ctx.layout.yClosed())
		ctx.phase = 'closed'
		ctx.stack?.remove(ctx.stackEntry)
		if (ctx.stack != null) ctx.stackEntry.leaving.value = false
		if (!ctx.form.value.peek) {
			ctx.shown.value = false
			// 面板已隐藏：按住未松的触摸不再带动面板
			ctx.dragTouchId = null
			ctx.mode = 'none'
		}
		// 动画期间的内容变化收尾后补量；收起后隐藏的面板不量
		if (ctx.fitPending) {
			ctx.fitPending = false
			if (ctx.form.value.peek) {
				ctx.content.fitLayout()
			}
		}
		if (pendingCompletion === 'close') {
			pendingCompletion = null
			ctx.emit('close')
		}
	}

	// 物理弹簧走到 to：v0=初速（px/s）。面板不越过展开位；终帧落到位再收尾
	const springTo = (to : number, v0 : number, done : () => void) => {
		stopAnims()
		springing = true
		settleSpring.run(ctx.sheetY, to, v0, (x : number) => {
			writeY(x < 0 ? 0 : x)
		}, () => {
			springing = false
			writeY(to)
			done()
		})
	}

	// 面板走到展开位或关闭位。带速度松手走物理弹簧，停顿后松手走缓出补间；
	// 程序开合（按钮、外部改 visible、点按回到当前目标）走 PANEL 曲线。
	// enter=非露头模式从关闭位的入场，走入场曲线（行程越短越快，下限 ENTER_MS/4）。已在目标则直接收尾
	const slideTo = (open : boolean, enter : boolean = false, v : number = 0, handOff : boolean = false) => {
		stopAnims()
		if (ctx.stack != null) ctx.stackEntry.leaving.value = !open
		if (open && ctx.lift.value > 0) {
			ctx.phase = 'settle'
			springing = true
			const finishLift = () => {
				liftSpring.cancel()
				ctx.liftOffset.value = 0
				springing = false
				writeY(0)
				finishOpen()
			}
			liftSpring.run(ctx.lift.value, 0, -v * 1000, (x : number) => {
				ctx.liftOffset.value = Math.max(0, Math.min(ctx.liftLimit.value * 0.99, x))
			}, finishLift)
			return
		}
		ctx.liftOffset.value = 0
		const to = open ? 0 : ctx.layout.yClosed()
		const from = ctx.sheetY
		if (!open) {
			ctx.phase = 'leave'
			// 已在关闭位或更靠下（拖出屏外）直接收尾
			if (from >= to - SETTLE_X) {
				finishClose()
				return
			}
		} else {
			ctx.phase = enter ? 'enter' : 'settle'
			if (Math.abs(from - to) <= SETTLE_X) {
				writeY(to)
				finishOpen()
				return
			}
		}
		const done = () => {
			if (open) {
				finishOpen()
			} else {
				finishClose()
			}
		}
		if (enter && !ctx.form.value.peek) {
			const travel = Math.abs(from - to)
			const full = Math.max(ENTER_MS / 4, ENTER_MS * travel / ctx.panelH.value)
			const ms = ctx.form.value.enterCap ? Math.min(ENTER_MS, full) : full
			startFrames((t : number) => {
				const x = Math.min(1, t / ms)
				if (x >= 1) {
					stopAnims()
					writeY(to)
					done()
					return
				}
				writeY(to + (from - to) * enterRest(x))
			})
			return
		}
		if (handOff && Math.abs(v) > SPRING_V) {
			springTo(to, v * 1000, done)
			return
		}
		startFrames((t : number) => {
			const x = Math.min(1, t / PANEL_MS)
			if (x >= 1) {
				stopAnims()
				writeY(to)
				done()
				return
			}
			writeY(to + (from - to) * (handOff ? tweenRest(x) : 1 - ease(x, PANEL_AX, PANEL_AY, PANEL_BX, PANEL_BY)))
		})
	}

	// 露头面板进场：整块面板从屏幕外升到关闭位，走入场曲线、时长用全长；期间仍是关闭态
	const slideIn = () => {
		const from = ctx.sheetY
		const to = ctx.layout.yClosed()
		if (from <= to) {
			writeY(to)
			return
		}
		startFrames((t : number) => {
			const x = Math.min(1, t / ENTER_MS)
			if (x >= 1) {
				stopAnims()
				writeY(to)
				return
			}
			writeY(to + (from - to) * enterRest(x))
		})
	}

	// 关闭位变化后重新对位：静止的直接落到当前目标，运动中的从当前位置重走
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
			writeY(0)
		} else if (ctx.phase === 'enter' || ctx.phase === 'settle' || ctx.phase === 'leave') {
			slideTo(ctx.opened.value)
		}
	}

	// 切换目标并通知外部；返回是否有变化
	const setOpened = (next : boolean) : boolean => {
		if (next === ctx.opened.value) {
			return false
		}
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
		return true
	}

	// 外部开合目标优先，旧手势的 end/cancel 不再提交。
	const releaseDrag = () => {
		if (ctx.phase === 'drag') {
			ctx.dragTouchId = null
			ctx.mode = 'none'
		}
	}

	// 展开到全开；从关闭位展开时按入场处理
	const open = () => {
		releaseDrag()
		// 自动高度量取中：本次打开已受理，等量完再入场
		if (ctx.opened.value && ctx.phase === 'closed') {
			return
		}
		const enter = ctx.phase === 'closed'
		ctx.preparingPeek.value = false
		if (enter) {
			ctx.layout.measure()
			writeY(ctx.layout.yClosed())
			ctx.mounted.value = true
			ctx.shown.value = true
		}
		if (ctx.phase === 'open' && ctx.opened.value) {
			return
		}
		setOpened(true)
		if (enter) {
			const revision = ctx.visibilityRevision
			if (ctx.autoFit.value) {
				// 先量内容再入场：面板此时停在关闭位，量定高度后从这里展开
				nextTick(() => {
					if (revision !== ctx.visibilityRevision) {
						return
					}
					ctx.content.fitLayout(true, () => {
						if (!ctx.opened.value || !ctx.shown.value) {
							return
						}
						writeY(ctx.layout.yClosed())
						slideTo(true, true)
					})
				})
				return
			}
			nextTick(() => {
				if (revision === ctx.visibilityRevision) {
					ctx.content.fitLayout(true)
				}
			})
			slideTo(true, true)
			return
		}
		slideTo(true, false)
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
