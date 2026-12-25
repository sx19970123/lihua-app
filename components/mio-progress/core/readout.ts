import { MIO_GAP_MD, MIO_GAP_XS, MIO_LEADING_2XS, MIO_LEADING_SM, MIO_TEXT_2XS, MIO_TEXT_SM } from '@/utils/mio/tokens'

/** 两端速度归零，反向时沿同一轨迹折返。 */
function smooth(value: number) {
	const t = Math.max(0, Math.min(value, 1))
	return t * t * (3 - 2 * t)
}

/** 读数沿短弧随轨道展开，半程时最靠右，落点与起点左对齐。 */
export function progressPose(time: number, full: boolean) {
	if (!full) return { open: time, rise: time, x: 0 }
	const open = smooth(time)
	const x = open === 1 ? 0 : 10 * Math.sin(Math.PI * open)
	return { open, rise: smooth(open), x }
}

/** 窄轨先减留白再缩小字号，不截断百分比。自定义插槽自行处理内部排版。 */
export function progressLabel(text: string, length: number, custom: boolean) {
	if (custom) return { inset: MIO_GAP_MD, small: false, hidden: false, height: MIO_LEADING_SM }
	const width = length || Infinity
	const numeric = /^(?:[<>]=?|[≤≥])?\s*[+\-−]?\d+(?:[.,]\d+)?\s*[%％]?$/.test(text)
	const units = numeric ? text.replace(/[0-9.,+\-−]/g, '').length : text.length
	const em = units + (text.length - units) * .65
	const minimum = Math.ceil(em * MIO_TEXT_2XS)
	const normal = Math.ceil(em * MIO_TEXT_SM)
	const available = width - 2 * MIO_GAP_XS
	const small = normal > available
	const hidden = (numeric ? minimum : 2 * MIO_TEXT_2XS) > available
	const inset = (small ? minimum : normal) + 2 * MIO_GAP_MD > width ? MIO_GAP_XS : MIO_GAP_MD
	const height = small ? MIO_LEADING_2XS : MIO_LEADING_SM
	return { inset, small, hidden, height }
}
