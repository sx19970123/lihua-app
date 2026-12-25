import { alpha } from '@/utils/mio/components/color'

export type WaveKind = 'prepare' | 'pulse' | 'finish'
export type Mist = 'head' | 'tail'
export type Plane = Mist | 'light'

// Web、微信和原生纹理使用同一组椭圆。半径和圆心相对于当前填充段，末项为中心不透明度。
export const clouds = {
	head: [
		[14, 77, 86, 59, .4627], [19, 95, 76, 12, .4118],
		[23, 85, 65, 91, .3176], [43, 165, 54, 48, .251]
	],
	tail: [
		[15, 82, 84, 86, .3333], [24, 95, 60, 20, .3216], [34, 120, 39, 91, .1961]
	]
} as const

/** 准备时两团雾错开半周，脉冲只沿实际填充前进，收尾末段放慢。基础档始终只有一层。 */
export function wavePlan(kind: WaveKind, full: boolean) {
	const duration = kind === 'prepare' ? 2400 : kind === 'finish' ? 1900 : 1650
	const planes: { name: Plane, delay: number, flip: boolean }[] = []
	if (full) {
		const lag = kind === 'finish' ? 100 : 90
		planes.push({ name: 'head', delay: 0, flip: false }, { name: 'tail', delay: lag, flip: false })
		if (kind === 'prepare') {
			planes.push({ name: 'head', delay: -duration / 2, flip: true }, { name: 'tail', delay: lag - duration / 2, flip: true })
		}
	} else {
		planes.push({ name: 'light', delay: 0, flip: false })
	}
	return { duration, planes }
}

/** 单层扫光把亮度分散到较宽的中段，前后缘逐渐淡出。 */
export function lightGradient(color: string) {
	const clear = alpha(color, 0)
	const stops = [
		clear, alpha(color, .03) + ' 8%', alpha(color, .14) + ' 22%',
		alpha(color, .22) + ' 36%', alpha(color, .26) + ' 54%', alpha(color, .25) + ' 67%',
		alpha(color, .19) + ' 78%', alpha(color, .05) + ' 92%', clear
	]
	return 'linear-gradient(to right, ' + stops.join(', ') + ')'
}

// #ifndef APP
/** 让前沿在不同高度先后到达，避免一道竖直亮边。 */
export function mistGradient(color: string, name: Mist) {
	return clouds[name].map(([w, h, x, y, strength]) =>
		'radial-gradient(ellipse ' + w + '% ' + h + '% at ' + x + '% ' + y + '%, ' + alpha(color, strength) + ', transparent)'
	).join(', ')
}
// #endif
