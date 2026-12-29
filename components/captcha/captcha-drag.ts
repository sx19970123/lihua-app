// 验证码手势。POW 只看松手位置，图形题的轨迹逐条来自实际触摸或鼠标事件。
import { watch, type Ref } from 'vue'
import type { DragHandle, MotionScene, MotionValue, Playback } from '@/shared/mio/motion/index'
import { solvePow } from './pow/index'
import type { CaptchaContext } from './captcha-context'

export type CaptchaDrag = {
	bind : () => void
	dispose : () => void
	onDragStart : (e : any) => void
	onDragMove : (e : any) => void
	onDragEnd : (e : any) => void
	onDragCancel : (e : any) => void
	onMaskTap : (e : any) => void
}

const RETURN_MS = 200

export const createCaptchaDrag = (ctx : CaptchaContext, hidden : Readonly<Ref<boolean>>) : CaptchaDrag => {
	const { fx, DRAG_END } = ctx
	let scene : MotionScene | DragHandle | undefined
	let position : MotionValue | undefined
	let press : Playback | undefined
	let finger : number | 'mouse' | null = null
	let startX = 0
	let lastX = 0

	// 缩放只作用于圆钮，热区与图块坐标保持不变。
	const hold = (down : boolean) => {
		ctx.dragging.value = down
		const thumb = ctx.thumbEl.value
		if (!thumb || ctx.instant.value) return
		press = fx.to(thumb, { scale: down ? 1.06 : 1, duration: 110, ease: 'ease-out', frameRate: ctx.frameRate() })
	}

	const dispose = () => {
		scene?.dispose()
		scene = undefined
		position?.stop()
		position = undefined
		press?.cancel()
		press = undefined
		finger = null
		ctx.dragging.value = false
	}

	const failed = () => {
		dispose()
		ctx.loadingError.value = '验证码拖动不可用'
	}

	// 减少动效时单轴跟手即可。bindDrag 取消时同步复原，没有额外的回弹帧。
	const bindInstant = (area : UniElement, unit : UniElement, fill : UniElement) => {
		const drag = fx.bindDrag(area, {
			// #ifdef MP-WEIXIN
			onView: command => { ctx.dragCommand.value = command },
			// #endif
			axis: 'x', range: [0, DRAG_END], frameRate: ctx.frameRate(),
			bindings: [
				{ target: unit, property: 'x', output: [0, DRAG_END] },
				{ target: fill, property: 'x', output: [0, DRAG_END] }
			],
			onStart: () => hold(true),
			onCancel: () => hold(false),
			onComplete(x) {
				hold(false)
				if (x < DRAG_END) return drag.set(0)
				drag.dispose()
				startPowMining()
			}
		})
		return drag
	}

	// 拖动与松手共用同一个场景。回弹途中再抓取，由执行端从当前帧继续。
	const bind = () => {
		dispose()
		const type = ctx.type.value
		if (hidden.value || type === 'WORD_IMAGE_CLICK') return
		const unit = ctx.unitEl.value
		const fill = ctx.fillEl.value
		if (!unit || !fill) return failed()
		const area = ctx.powHit.value
		try {
			if (type === 'POW' && area && ctx.instant.value) {
				scene = bindInstant(area, unit, fill)
				return
			}
			scene = fx.scene(s => {
				if (type === 'POW') {
					if (!area) throw new Error('缺少滑动热区')
					const pan = s.pan(area, {
						// #ifdef MP-WEIXIN
						onView: command => { ctx.panCommand.value = command }
						// #endif
					})
					const full = pan.x.gte(DRAG_END)
					const x = pan.x.clamp(0, DRAG_END)
					s.bind(unit, { x })
					s.bind(fill, { x })
					s.on(pan.dragging, 'enter', () => hold(true))
					s.on(pan.dragging, 'leave', () => hold(false))
					pan.release({
						cases: [{ when: full, key: 'verify', to: { x: DRAG_END, y: 0 }, duration: 0, lock: true }],
						fallback: { key: 'reset', to: { x: 0, y: 0 }, duration: RETURN_MS, ease: 'ease' }
					})
					pan.on('release', event => {
						if (event.key === 'verify' && ctx.powPhase.value === 'slide') startPowMining()
					})
					return
				}
				const piece = ctx.sliderEl.value
				if (!piece) throw new Error('缺少验证图块')
				position = fx.value(0)
				const x = position.clamp(0, DRAG_END)
				s.bind(unit, { x })
				s.bind(fill, { x })
				if (type === 'ROTATE') s.bind(piece, { rotate: x.map([0, DRAG_END], [0, 360]) })
				else s.bind(piece, { x })
			}, { frameRate: ctx.frameRate(), onError: failed })
		} catch {
			failed()
		}
	}

	// 离页时不依赖系统补发 touchcancel。回到当前题目再绑定，不打断在途校验。
	watch([ctx.instant, hidden], ([instant, away], [, wasAway]) => {
		if (!ctx.visible.value || ctx.optsHold.value || ctx.loadingError.value || ctx.verifying.value ||
			ctx.powPhase.value !== 'slide' || ctx.type.value === 'WORD_IMAGE_CLICK') return
		if (instant && press) {
			press.cancel()
			if (ctx.thumbEl.value) fx.set(ctx.thumbEl.value, { scale: 1 })
		}
		if (away) {
			if (finger !== null) ctx.trackArr.value = []
			dispose()
		} else if (wasAway || ctx.type.value === 'POW') {
			bind()
		} else if (instant && position?.target != null) {
			position.set(0)
		}
	}, { flush: 'post' })

	// 滑到最右才触发计算（滑动为纯前端感知层，后端只校验 nonce）
	const startPowMining = async () => {
		// 离线示例只演练滑到底和结果反馈，不启动计算。
		if (ctx.preview) {
			ctx.stopTime.value = Date.now()
			return submitTrack()
		}
		const id = ctx.captchaId.value
		const param = ctx.powParam.value
		if (!id || !param) {
			dispose()
			ctx.loadingError.value = '验证码配置缺失'
			return
		}
		ctx.powPhase.value = 'mining'
		ctx.startTime.value = Date.now()
		// 挖矿超 1s 才显示进度括号（快路径零打扰）；timer 走 verifyTimer 由 stopJobs 统一清理
		ctx.verifyTimer = setTimeout(() => {
			ctx.verifyTimer = undefined
			ctx.powShowProgress.value = true
		}, 1000)
		let cancelCurrent : (() => void) | undefined
		try {
			const handle = solvePow(id, param, (solved, total) => {
				ctx.powProgress.value = Math.round(solved / total * 100)
			})
			cancelCurrent = handle.cancel
			ctx.cancelPowMining = cancelCurrent
			const customData = await handle.result
			if (ctx.cancelPowMining !== handle.cancel) return
			ctx.cancelPowMining = undefined
			// 快路径（<1s）时超时显示 timer 尚未触发，先清防与结果倒计时互覆
			if (ctx.verifyTimer !== undefined) {
				clearTimeout(ctx.verifyTimer)
				ctx.verifyTimer = undefined
			}
			// 空解=取消；代际不符=已刷新换码，丢弃过期解
			if (!customData || ctx.captchaId.value !== id) {
				return
			}
			ctx.stopTime.value = Date.now()
			ctx.flow.submitCaptcha(id, {
				bgImageWidth : ctx.CONTENT_WIDTH,
				bgImageHeight : ctx.IMAGE_HEIGHT,
				startTime : ctx.startTime.value,
				stopTime : ctx.stopTime.value,
				trackList : [{ x : 0, y : 0, type : '', t : 0 }],
				data : customData
			})
		} catch (err) {
			console.error(err)
			if (ctx.captchaId.value !== id || (cancelCurrent && ctx.cancelPowMining !== cancelCurrent)) return
			ctx.card.stopJobs()
			ctx.powPhase.value = 'slide'
			ctx.loadingError.value = err instanceof Error ? err.message : '验证码计算失败'
		}
	}

	// 图形验证只接受起始指。副指的移动和抬起不能写入或结束本次轨迹。
	const touch = (list : any) => {
		for (let i = 0; i < list.length; i++) {
			if (list[i].identifier === finger) return list[i]
		}
		return null
	}

	// Web 只为鼠标补充指针事件。触屏仍以 touch 为准，两路输入不能接管彼此的轨迹。
	const contact = (e : any, start : boolean) => {
		// #ifdef WEB
		if (e.pointerType != null) {
			if (e.pointerType !== 'mouse') return null
			if (!start) return finger === 'mouse' ? e : null
			if (e.button !== 0) return null
			e.currentTarget.setPointerCapture(e.pointerId)
			return e
		}
		// #endif
		if (start) return e.touches.length === 1 ? e.touches[0] : null
		return touch(e.changedTouches.length ? e.changedTouches : e.touches)
	}

	const coordinate = (point : any) => finger === 'mouse' ? point.clientX : point.screenX ?? point.clientX

	const onDragStart = (e : any) => {
		if (!position || finger !== null || ctx.optsHold.value || ctx.verifying.value) return
		const p = contact(e, true)
		if (!p) return
		// 系统取消后重试是一条全新轨迹，视觉与上报坐标同从零开始。
		position.set(0)
		finger = e.pointerType === 'mouse' ? 'mouse' : p.identifier
		startX = coordinate(p)
		lastX = 0
		ctx.startTime.value = Date.now()
		ctx.trackArr.value = [{ x: 0, y: 0, type: 'down', t: 0 }]
		hold(true)
	}

	const onDragMove = (e : any) => {
		if (!position || finger === null) return
		const p = contact(e, false)
		if (!p) return
		lastX = Math.max(0, Math.min(DRAG_END, coordinate(p) - startX))
		ctx.trackArr.value.push({ x: lastX, y: 0, type: 'move', t: Date.now() - ctx.startTime.value })
		position.set(lastX)
	}

	const ended = (e : any) => {
		if (finger === null) return false
		// #ifdef WEB
		if (e?.pointerType != null) return finger === 'mouse' && e.pointerType === 'mouse'
		if (finger === 'mouse') return false
		// #endif
		return e?.changedTouches?.length ? !!touch(e.changedTouches) : !e?.touches?.length || !touch(e.touches)
	}

	const onDragEnd = (e : any) => {
		if (!ended(e)) return
		finger = null
		ctx.stopTime.value = Date.now()
		ctx.trackArr.value.push({ x: lastX, y: 0, type: 'up', t: ctx.stopTime.value - ctx.startTime.value })
		hold(false)
		submitTrack()
	}

	const onDragCancel = (e : any) => {
		if (!ended(e)) return
		finger = null
		ctx.trackArr.value = []
		hold(false)
		if (ctx.instant.value) position?.set(0)
		else if (lastX > 0) position?.to(0, { duration: RETURN_MS, ease: 'ease' })
	}

	// 点选：坐标换算到图片容器系（蒙层位置打开时量测）
	const onMaskTap = (e : any) => {
		e.stopPropagation()
		const point = e.changedTouches?.[0] ?? (e.pointerType === 'mouse' && e.button === 0 ? e : null)
		if (!point || ctx.optsHold.value || ctx.verifying.value || ctx.clickCount.value >= 4) {
			return
		}
		if (ctx.clickCount.value === 0) {
			ctx.startTime.value = Date.now()
		}
		ctx.clickCount.value++
		ctx.stopTime.value = Date.now()
		ctx.trackArr.value.push({
			x : Math.round(point.clientX - ctx.maskRect.left),
			y : Math.round(point.clientY - ctx.maskRect.top),
			type : 'click',
			t : ctx.stopTime.value - ctx.startTime.value
		})
		if (ctx.clickCount.value === 4) {
			submitTrack()
		}
	}

	const submitTrack = () => {
		const id = ctx.captchaId.value
		if (!id) {
			return
		}
		// 旋转以拖满量程为分母（与显示角度同坐标系），其余类型以背景宽为分母
		const bgWidth = ctx.type.value === 'ROTATE' ? ctx.DRAG_END : ctx.CONTENT_WIDTH
		ctx.flow.submitCaptcha(id, {
			bgImageWidth : bgWidth,
			bgImageHeight : ctx.IMAGE_HEIGHT,
			startTime : ctx.startTime.value,
			stopTime : ctx.stopTime.value,
			trackList : ctx.trackArr.value
		})
	}

	return { bind, dispose, onDragStart, onDragMove, onDragEnd, onDragCancel, onMaskTap }
}
