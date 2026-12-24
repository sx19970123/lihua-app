import { iconLeadingBlank } from '@/components/mio-icon/index'
import { pillBalancedTextInset, pillIconInset, pillTextInset } from '@/utils/mio/components/pill-layout'
import {
	MIO_TEXT_SM, MIO_TEXT_BASE, MIO_TEXT_LG, MIO_LEADING_SM, MIO_LEADING_BASE, MIO_LEADING_LG,
	MIO_GAP_XS, MIO_GAP_SM
} from '@/utils/mio/tokens'
import type { TagSize } from '../types'

type TagLayoutOptions = {
	size: TagSize
	icon: string
	text: string
	checkable: boolean
	closable: boolean
	opticalAlignment: boolean
}

const MIN_TARGET = 28
const BORDER = 1

// 标签和关闭按钮的点击区域都在描边内，非交互标签沿用自然高度。
export function resolveTagLayout(props: TagLayoutOptions) {
	const { size, icon, text, checkable, closable } = props
	const iconSize = size === 'large' ? MIO_TEXT_LG : size === 'small' ? MIO_TEXT_SM : MIO_TEXT_BASE
	const line = size === 'large' ? MIO_LEADING_LG : size === 'small' ? MIO_LEADING_SM : MIO_LEADING_BASE
	const naturalHeight = line + 2 * MIO_GAP_XS
	const height = checkable || closable ? Math.max(MIN_TARGET + 2 * BORDER, naturalHeight) : naturalHeight
	const pad = (height - line) / 2 - BORDER
	const vertical = height === naturalHeight ? '' : 'padding-top:' + pad + 'px;padding-bottom:' + pad + 'px;'
	const minimum = checkable ? MIN_TARGET : 0
	const customBody = vertical + (checkable ? 'min-width:' + minimum + 'px' : '')
	// 空文字和短插槽也保留一行。最小高度放在无内距的内容层，避免 App 重复计入内距。
	const content = 'min-height:' + line + 'px;'
	const closeInset = Math.max(MIO_GAP_XS, MIN_TARGET - iconSize - MIO_GAP_SM)
	const closeTarget = 'padding-left:' + closeInset + 'px'
	if (!props.opticalAlignment) {
		return { iconSize, content, customBody, body: customBody, closeTarget, prefix: '', close: '' }
	}

	const left = icon !== '' ? pillIconInset(height, iconSize) : pillTextInset(height, text, iconSize, false)
	const right = icon !== ''
		? pillBalancedTextInset(left, iconLeadingBlank(icon, iconSize), text, iconSize)
		: pillTextInset(height, text, iconSize, true)
	const minWidth = closable ? minimum : height - 2 * BORDER
	const body = vertical + 'padding-left:' + (left - BORDER) + 'px;padding-right:'
		+ (closable ? 0 : right - BORDER) + 'px;min-width:' + minWidth + 'px'
	const prefix = 'width:' + iconSize + 'px'
	const offset = MIO_GAP_SM + BORDER - pillIconInset(height, iconSize)
	const close = prefix + ';transform:translateX(' + offset + 'px)'
	return { iconSize, content, customBody, body, closeTarget, prefix, close }
}
