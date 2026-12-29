// 验证码·量测：点选题蒙层位置、图块宽度兜底
import type { CaptchaContext } from './captcha-context'

type MaskOrigin = { left : number, top : number }

export type CaptchaMeasure = {
	// 读取点选蒙层的当前屏幕坐标。
	measureMask : () => Promise<MaskOrigin | null>
	// 图块宽度兜底：响应缺 templateImageWidth/Height 时（部分类型不返回），用加载后自然比例算
	onPieceLoad : (e : any) => void
}

/** 收集题面几何信息，是否采用量测结果由当前题目决定。 */
export const createCaptchaMeasure = (ctx : CaptchaContext) : CaptchaMeasure => {
	// 图块宽度兜底：响应缺 templateImageWidth/Height 时（部分类型不返回），用加载后自然比例算
	const onPieceLoad = (e : any) => {
		if (ctx.pieceWidth.value > 0) {
			return
		}
		const d = e.detail
		if (d && d.width > 0 && d.height > 0) {
			ctx.pieceWidth.value = Math.round(ctx.IMAGE_HEIGHT * d.width / d.height)
		}
	}

	// App 和 Web 读取当前页面节点，微信使用组件作用域内的查询。
	const measureMask = async () : Promise<MaskOrigin | null> => {
		try {
			const el = ctx.ownerPage?.getElementById('lh-cap-click-mask')
			if (el) return await el.getBoundingClientRectAsync()
			return await new Promise<MaskOrigin | null>(resolve => {
				uni.createSelectorQuery().in(ctx.ownerInstance).select('.lh-cap-click-mask').boundingClientRect()
					.exec(ret => resolve(ret?.[0] as MaskOrigin | null))
			})
		} catch {
			return null
		}
	}

	return { measureMask, onPieceLoad }
}
