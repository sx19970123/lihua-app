// 验证码·卡片开关：打开与关闭、状态复位、在途任务清理
import { GRAPHIC_HEIGHT, type CaptchaContext, type CaptchaPreview } from './captcha-context'

export type CaptchaCard = {
	// 打开：收起键盘并加载新验证码
	open : () => void
	// 关闭：取消在途任务并启动退场，带 id 时发 success
	close : (emitId ?: string) => void
	// 退场后卸载浮层并复位状态
	finishClose : () => void
	// 清掉校验结果倒计时并取消在途挖矿（关闭、刷新、卸载时调）
	stopJobs : () => void
}

/** 管理一次打开到退场结束之间的任务与视图。 */
export const createCaptchaCard = (ctx : CaptchaContext,
	getPreview : (() => CaptchaPreview | null) | null = null) : CaptchaCard => {
	// 打开：收起键盘并加载新验证码
	const open = () => {
		if (ctx.visible.value) {
			return
		}
		// uni.hideKeyboard 属内置模块 uni-keyboard：旧自定义基座未编入时抛错，此时键盘不自动收起，不阻断打开
		try {
			uni.hideKeyboard()
		} catch (err) {
			console.warn('uni.hideKeyboard 不可用：需重打含 uni-keyboard 模块的自定义基座')
		}
		resetState()
		ctx.preview = getPreview?.() ?? null
		// 退场折返复用同一卡片。中断高度轨道后，即使绑定值没变也要恢复加载高度。
		if (ctx.rendered.value && ctx.cardEl.value) ctx.fx.set(ctx.cardEl.value, { height: ctx.cardHeight.value })
		ctx.visible.value = true
		ctx.flow.getCaptcha()
	}

	// 成功通知只在发起关闭时发出一次。
	const close = (emitId ?: string) => {
		if (!ctx.visible.value) return
		const receipt = ctx.preview ? undefined : emitId
		ctx.session++
		stopJobs()
		ctx.visible.value = false
		if (!ctx.rendered.value) resetState()
		if (receipt !== undefined) {
			ctx.emit('success', receipt)
		}
	}

	// 折返后忽略上一轮的退场通知。
	const finishClose = () => {
		if (ctx.visible.value) return
		ctx.rendered.value = false
		resetState()
	}

	// 只在完整退场或开始新一轮时清空题面。
	const resetState = () => {
		ctx.preview = null
		ctx.cardHeight.value = GRAPHIC_HEIGHT
		ctx.slidePhase.value = 'idle'
		ctx.optsHold.value = false
		ctx.type.value = undefined
		ctx.captchaId.value = ''
		ctx.trackArr.value = []
		ctx.clickCount.value = 0
		ctx.dragging.value = false
		ctx.showResult.value = false
		ctx.resultMsg.value = ''
		ctx.captchaLoading.value = false
		ctx.verifying.value = false
		ctx.powPhase.value = 'slide'
		ctx.loadingError.value = undefined
	}

	// 停止当前题目的动画等待和结果倒计时。
	const stopJobs = () => {
		ctx.drag.dispose()
		ctx.fx.dispose()
		if (ctx.verifyTimer !== undefined) {
			clearTimeout(ctx.verifyTimer)
			ctx.verifyTimer = undefined
		}
		ctx.cancelPowMining?.()
		ctx.cancelPowMining = undefined
	}

	return { open, close, finishClose, stopJobs }
}
