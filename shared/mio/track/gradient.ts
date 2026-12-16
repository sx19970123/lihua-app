import { MIO_HIT_SIZE } from '@/utils/mio/tokens'

// iOS 的内外两层若恰好同高，按压时可能各自舍入到相邻的物理像素。
export const GRADIENT_BLEED = 0.5

/** 渐变只扣掉未选中的行程，拉伸量由轨道统一提供。贴边的一端交给轨道裁圆，避免重复抗锯齿。 */
export function gradientClip(low: number, high: number, length: number, breadth: number, vertical: boolean,
	bleed = 0) {
	const cross = -bleed + 'px'
	const inset = (ratio: number) => length > 0 ? ratio * length + 'px' : ratio * 100 + '%'
	const start = inset(low)
	const end = inset(1 - high)
	return {
		left: vertical ? cross : start, right: vertical ? cross : end,
		top: vertical ? start : cross, bottom: vertical ? end : cross,
		...trackCorners(low === 0, high === 1, breadth, vertical)
	}
}

/** 外侧圆角交给整条轨道裁切，填充层只裁内侧的圆头。 */
export function trackCorners(atStart: boolean, atEnd: boolean, breadth: number, vertical: boolean) {
	const radius = breadth / 2 + 'px'
	const first = atStart ? '0px' : radius
	const last = atEnd ? '0px' : radius
	return {
		borderTopLeftRadius: first, borderBottomRightRadius: last,
		borderTopRightRadius: vertical ? first : last, borderBottomLeftRadius: vertical ? last : first
	}
}

/** iOS 固定渐变原图尺寸，形变只缩放颜色。裁切框与原图在短轴各多铺半个像素。 */
export function scaledGradient(backgroundImage: string, base: number, span: number, breadth: number, vertical: boolean) {
	const offset = -GRADIENT_BLEED + 'px'
	const along = (span + 2 * GRADIENT_BLEED) / base
	const across = (breadth + 4 * GRADIENT_BLEED) / MIO_HIT_SIZE
	const x = vertical ? across : along
	const y = vertical ? along : across
	return {
		top: offset, left: offset, backgroundImage,
		width: (vertical ? MIO_HIT_SIZE : base) + 'px',
		height: (vertical ? base : MIO_HIT_SIZE) + 'px', transform: 'scale(' + x + ', ' + y + ')'
	}
}

/** 底色只铺未选区和进度圆头背后，避免按压时在整段渐变下沿露出亮线。 */
export function gradientTails(low: number, high: number, length: number, breadth: number, vertical: boolean, color: string) {
	function tail(start: boolean, gap: number) {
		// 以轨道外端为基准，伸到内侧圆头的圆心。按压和拉伸增加的长度已计入进度。
		const size = gap * length + breadth / 2 + GRADIENT_BLEED + 'px'
		const anchor = start ? { top: '0px', left: '0px' } : { bottom: '0px', right: '0px' }
		const bounds = vertical ? { width: '100%', height: size } : { width: size, height: '100%' }
		return { side: start ? 'start' : 'end', style: { ...anchor, ...bounds, backgroundColor: color } }
	}
	const tails = []
	if (low > 0) tails.push(tail(true, low))
	if (high < 1) tails.push(tail(false, 1 - high))
	return tails
}
