// 验证码·卡片开关：打开与关闭、状态复位、在途任务清理
import type { CaptchaContext } from './captcha-context'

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

export const createCaptchaCard = (ctx : CaptchaContext) : CaptchaCard => {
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
		ctx.visible.value = true
		ctx.flow.getCaptcha()
	}

	const close = (emitId ?: string) => {
		if (!ctx.visible.value) return
		ctx.session++
		stopJobs()
		ctx.visible.value = false
		if (!ctx.rendered.value) resetState()
		if (emitId !== undefined) {
			ctx.emit('success', emitId)
		}
	}

	const finishClose = () => {
		if (ctx.visible.value) return
		ctx.rendered.value = false
		resetState()
	}

	const resetState = () => {
		ctx.slidePhase.value = 'idle'
		ctx.contentAnim.value = false
		ctx.optsHold.value = false
		ctx.heightAnim.value = ''
		ctx.type.value = undefined
		ctx.captchaId.value = ''
		ctx.trackArr.value = []
		ctx.clickCount.value = 0
		ctx.dragX.value = 0
		ctx.powX.value = 0
		ctx.showResult.value = false
		ctx.verifying.value = false
		ctx.powPhase.value = 'slide'
		ctx.loadingError.value = undefined
	}

	const stopJobs = () => {
		if (ctx.verifyTimer !== undefined) {
			clearTimeout(ctx.verifyTimer)
			ctx.verifyTimer = undefined
		}
		ctx.cancelPowMining?.()
		ctx.cancelPowMining = undefined
	}

	return { open, close, finishClose, stopJobs }
}
