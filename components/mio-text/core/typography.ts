import type { lightPalette } from '@/utils/mio/components/color'
import type { MioTextProps, MioTextSize, MioTextVariant } from '../types'

interface TextPreset {
	size: MioTextSize
	weight: 400 | 600 | 700
	color?: string
}

/** 角色只选现有档位，间距和对齐由调用方决定。 */
const presets: Record<MioTextVariant, TextPreset> = {
	h1: { size: '2xl', weight: 700 },
	h2: { size: 'xl', weight: 700 },
	h3: { size: 'lg', weight: 700 },
	h4: { size: 'base', weight: 600 },
	h5: { size: 'sm', weight: 600 },
	h6: { size: 'sm', weight: 600, color: 'secondary' },
	body: { size: 'lg', weight: 400 },
	caption: { size: 'sm', weight: 400, color: 'secondary' },
	footnote: { size: '2xs', weight: 400, color: 'secondary' }
}

/** 一次解析实例排版，不依赖文案。量测只跟踪包含字形和代码内距的 font。 */
export function textStyle(props: MioTextProps) {
	const preset = props.variant ? presets[props.variant] : undefined
	const size = props.size ?? preset?.size ?? 'base'
	const weight = props.strong === undefined ? preset?.weight : props.strong ? 600 : 400
	const color = props.color || preset?.color
	let font = 'mio-t-' + size
	if (weight === 700) font += ' mio-w-bold'
	if (weight === 600) font += ' mio-text-strong'
	if (props.italic) font += ' mio-text-italic'
	if (props.code) font += ' mio-text-code'

	const align = props.align === 'center' || props.align === 'end' ? props.align : 'start'
	const decoration = props.decoration === 'underline' || props.decoration === 'line-through'
		? 'mio-text-' + props.decoration : ''
	return {
		size, font, decoration, color, colorStyle: color ? 'color:' + textColor(color) + ';' : '',
		align: align === 'start' ? '' : 'mio-text-' + align,
		box: props.code ? 'mio-text-fit mio-text-fit-' + align : 'mio-text-static',
		mark: props.mark === true && !props.code
	}
}

/** 静态文字跟随 CSS 变量，绘制字形时用同一语义的实际色值。 */
export function textColor(value: string, palette?: typeof lightPalette): string {
	switch (value) {
		case 'emphasis': return palette?.emphasisColor ?? 'var(--mio-emphasis-color)'
		case 'secondary': return palette?.secondaryColor ?? 'var(--mio-secondary-color)'
		case 'tertiary': return palette?.tertiaryColor ?? 'var(--mio-tertiary-color)'
		case 'fourth': return palette?.fourthColor ?? 'var(--mio-fourth-color)'
		case 'disabled': return palette?.disabledColor ?? 'var(--mio-disabled-color)'
		case 'primary': return palette?.primaryText ?? 'var(--mio-primary-text)'
		case 'success': return palette?.successText ?? 'var(--mio-success-text)'
		case 'warning': return palette?.warningText ?? 'var(--mio-warning-text)'
		case 'danger': return palette?.dangerText ?? 'var(--mio-danger-text)'
		default: return value
	}
}
