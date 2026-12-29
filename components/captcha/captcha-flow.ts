// 验证码·流程：取码与滑切换码、校验提交与结果编排、刷新
import { nextTick, watch } from 'vue'
import { getCaptchaData, check } from '@/api/system/captcha/captcha'
import type { CaptchaRequestData } from '@/api/system/captcha/type/captcha-type'
import type { MotionProps, Playback, Tween } from '@/shared/mio/motion/index'
import { GRAPHIC_HEIGHT, POW_HEIGHT, type CaptchaContext } from './captcha-context'

export type CaptchaFlow = {
	// slide=true 走滑切流：旧内容向右滑出与请求并行 → 换数据（:key 重建容器）→ 新内容从左滑入；false 走全卡 loading
	getCaptcha : (slide ?: boolean) => Promise<void>
	// 提交校验并编排结果：成功先出结果态再带 id 关闭，失败停留后刷新重取
	submitCaptcha : (id : string, data : CaptchaRequestData['data']) => void
	// 刷新：清掉在途任务；已有内容时走滑切流，首开/错误重试走全卡 loading
	refresh : () => void
}

/** 让取题、提交和反馈共享同一个有效轮次。 */
export const createCaptchaFlow = (ctx : CaptchaContext) : CaptchaFlow => {
	const playing = new Set<Playback>()

	// 首次打开时，原生平移与卡片高度可以同时播放。关闭和卸载由 fx.dispose() 解除等待。
	const play = (node : UniElement | null, from : MotionProps, to : Tween) : Promise<void> => {
		if (!node || ctx.still.value) return Promise.resolve()
		return new Promise(resolve => {
			let job : Playback | undefined
			const done = () => {
				if (job) playing.delete(job)
				resolve()
			}
			try {
				job = ctx.fx.fromTo(node, from, {
					...to, frameRate: ctx.frameRate(), onComplete: done, onCancel: done, onError: done
				})
				if (job.state === 'running') playing.add(job)
				else done()
			} catch {
				// 动效不可用时仍由模板提交题目的最终高度和位置。
				done()
			}
		})
	}

	watch(ctx.instant, instant => {
		if (!instant) return
		ctx.still.value = true
		playing.forEach(job => job.finish())
	})

	// 微信同一分支的 key 不保证换节点，先提交移除，再挂下一题和手势。
	const afterRender = async () => {
		// #ifdef MP-WEIXIN
		await Promise.resolve()
		await (ctx.ownerInstance?.$nextTick?.() ?? nextTick())
		// #endif
		// #ifndef MP-WEIXIN
		await nextTick()
		// #endif
	}

	const slideOut = async (session : number, pending : () => boolean) => {
		await play(ctx.contentEl.value, { x: 0 }, { x: ctx.CONTENT_WIDTH, duration: 300, ease: 'ease-out' })
		if (session !== ctx.session || ctx.slidePhase.value !== 'out') return
		// 切换节点也需要一帧，仅当请求还未返回时才显示加载提示。
		ctx.captchaLoading.value = pending()
		ctx.slidePhase.value = 'waiting'
		await afterRender()
	}

	const draw = async () => {
		if (ctx.preview) return ctx.preview.load()
		const resp = await getCaptchaData()
		if (resp.code !== 200 || !resp.data) throw new Error(`code=${resp.code}`)
		return resp.data
	}

	// 旧题滑出与请求同时开始。两者都完成后再调高度，挂载新题并滑入。
	const getCaptcha = async (slide : boolean = false) => {
		const session = ++ctx.session
		ctx.still.value = ctx.instant.value
		ctx.optsHold.value = true
		ctx.slidePhase.value = slide ? 'out' : 'idle'
		ctx.captchaLoading.value = !slide && !ctx.preview
		ctx.loadingError.value = undefined
		try {
			let pending = true
			const request = draw().then(data => {
				pending = false
				return data
			})
			const [d] = await Promise.all([request, slide ? slideOut(session, () => pending) : afterRender()])
			if (session !== ctx.session) return
			if (!d) {
				ctx.loadingError.value = '验证码加载失败'
				return
			}
			const height = d.type === 'POW' ? POW_HEIGHT : GRAPHIC_HEIGHT
			const resize = async (duration : number) => {
				if (height === ctx.cardHeight.value) return
				await play(ctx.cardEl.value, { height: ctx.cardHeight.value }, { height, duration, ease: 'ease' })
				if (session === ctx.session) ctx.cardHeight.value = height
			}
			const crossHeight = slide && height !== ctx.cardHeight.value
			if (crossHeight) {
				await resize(100)
				if (session !== ctx.session) return
			}
			ctx.slidePhase.value = 'in'
			ctx.type.value = d.type
			ctx.captchaId.value = d.id
			ctx.backgroundImage.value = d.backgroundImage ?? ''
			ctx.sliderImage.value = d.templateImage ?? ''
			ctx.powParam.value = d.type === 'POW' ? d.data?.POW : undefined
			// CONCAT 窗口高 =（原图高 - randomY）/ 原图高 × 图区高
			if (d.type === 'CONCAT' && d.backgroundImageHeight && d.data?.randomY != null) {
				ctx.concatHeight.value = Math.round((d.backgroundImageHeight - d.data.randomY) / d.backgroundImageHeight * ctx.IMAGE_HEIGHT)
			} else {
				ctx.concatHeight.value = 0
			}
			ctx.pieceWidth.value = d.templateImageWidth && d.templateImageHeight
				? Math.round(ctx.IMAGE_HEIGHT * d.templateImageWidth / d.templateImageHeight) : 0
			ctx.startTime.value = Date.now()
			ctx.trackArr.value = []
			ctx.clickCount.value = 0
			ctx.powPhase.value = 'slide'
			ctx.powProgress.value = 0
			ctx.powShowProgress.value = false
			ctx.showResult.value = false
			ctx.resultOk.value = false
			ctx.resultMsg.value = ''
			ctx.verifying.value = false
			ctx.captchaLoading.value = false
			await afterRender()
			if (session !== ctx.session) return
			// 原版 iOS 的关键帧与 transform 过渡叠加。首开和换题共用实测位移曲线。
			// 挂载后在左侧准备 32ms，跨题型先等 100ms 调高结束，再补足原来的 20ms 间隔。
			const enter = play(ctx.contentEl.value, { x: -ctx.CONTENT_WIDTH, opacity: 1 }, {
				x: 0, opacity: 1, delay: crossHeight ? 52 : 32, duration: 380, ease: [.22, .06, .51, 1]
			})
			await Promise.all([enter, resize(300)])
			if (session !== ctx.session) return
			ctx.drag.bind()
		} catch (err) {
			if (session !== ctx.session) return
			playing.forEach(job => job.cancel())
			console.error('验证码取码失败', err)
			ctx.loadingError.value = '验证码加载失败'
		} finally {
			if (session === ctx.session) {
				if (ctx.loadingError.value) ctx.cardHeight.value = GRAPHIC_HEIGHT
				ctx.captchaLoading.value = false
				ctx.slidePhase.value = 'idle'
				ctx.optsHold.value = false
			}
		}
	}

	// 同一题只接受一次在途提交，结果保留到关闭或刷新。
	const submitCaptcha = (id : string, data : CaptchaRequestData['data']) => {
		if (!ctx.visible.value || ctx.verifying.value || ctx.optsHold.value || ctx.captchaId.value !== id) return
		const session = ctx.session
		ctx.verifying.value = true
		const preview = ctx.preview
		const feedback = (ok : boolean, error ?: string, receipt ?: string) => {
			if (session !== ctx.session) return
			ctx.drag.dispose()
			ctx.resultOk.value = ok
			ctx.resultMsg.value = ok ? '验证成功' : (error || '验证失败，请重试')
			ctx.showResult.value = true
			if (ctx.type.value === 'POW') ctx.powPhase.value = ok ? 'success' : 'fail'
			ctx.verifyTimer = setTimeout(() => {
				if (session !== ctx.session) return
				ctx.verifyTimer = undefined
				if (!ok) return refresh()
				ctx.card.close(receipt)
				preview?.passed()
			}, ok ? 1000 : 1200)
		}

		// 本地题目同样走结果、换题和取消流程，但不发请求，也不传递 success 凭证。
		if (preview) {
			const ok = preview.check(data.trackList)
			const respond = () => feedback(ok)
			if (preview.delay > 0) ctx.verifyTimer = setTimeout(respond, preview.delay)
			else respond()
			return
		}
		check({ id, data }).then(resp => {
			const error = resp.code === 4001 ? '验证失败，请重试' : resp.code === 4000 ? '验证码已失效，请重试' : resp.msg
			feedback(resp.code === 200 && !!resp.success, error, resp.data?.id ?? id)
		}).catch(err => {
			if (session !== ctx.session) return
			console.error(err)
			ctx.verifying.value = false
			refresh()
		})
	}

	// 换题前停止本轮任务，滑切中拒绝重复刷新。
	const refresh = () => {
		if (!ctx.visible.value || ctx.captchaLoading.value || ctx.slidePhase.value !== 'idle') return
		if (ctx.optsHold.value && !ctx.loadingError.value) return
		ctx.card.stopJobs()
		ctx.verifying.value = false
		getCaptcha(ctx.type.value !== undefined && !ctx.loadingError.value)
	}

	return { getCaptcha, submitCaptcha, refresh }
}
