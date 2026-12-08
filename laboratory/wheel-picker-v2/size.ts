import { STD_CONTROL_PAD_Y, STD_CONTROL_PAD_Y_LG, STD_CONTROL_PAD_Y_SM, STD_LEADING_BASE, STD_LEADING_LG, STD_LEADING_SM, STD_TEXT_BASE, STD_TEXT_LG, STD_TEXT_SM } from '@/utils/tokens-std'

// 竖向滚轮的尺寸档。
export type WheelSize = 'small' | 'default' | 'large'

/** 各档的文本档位（app-t-*，字号与行盒成对）、字号与行高，单位为 px；三档字号各不同，行高 = 行盒 + 纵向内距 × 2。 */
export function wheelMetrics(size : WheelSize) {
	const small = size === 'small'
	const large = size === 'large'
	const text = (small ? 'sm' : large ? 'lg' : 'base') as 'sm' | 'base' | 'lg'
	const fontSize = small ? STD_TEXT_SM : large ? STD_TEXT_LG : STD_TEXT_BASE
	const leading = small ? STD_LEADING_SM : large ? STD_LEADING_LG : STD_LEADING_BASE
	const padY = small ? STD_CONTROL_PAD_Y_SM : large ? STD_CONTROL_PAD_Y_LG : STD_CONTROL_PAD_Y
	return { text, fontSize, rowHeight: leading + padY * 2 }
}
