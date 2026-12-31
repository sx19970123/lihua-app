import { MIO_DIGIT_WIDTH_EM } from '@/shared/mio/number-style'
import { resolveColors, solidLabelColors } from '@/utils/mio/components/color'
import { MIO_GAP_XS, MIO_ON_COLOR, MIO_TEXT_2XS } from '@/utils/mio/tokens'
import type { useMioComponentConfig } from '@/shared/mio/config/use-config'
import type { MioBadgeProps } from '../types'

export type BadgeContent = { kind: 'custom' } | { kind: 'dot' } | { kind: 'text', text: string }
	| { kind: 'number', amount: number, plus: boolean }

const dot: BadgeContent = { kind: 'dot' }
const custom: BadgeContent = { kind: 'custom' }
export const DOT_SIZE = 8
export const PILL_HEIGHT = 18
export const MIN_LABEL_WIDTH = PILL_HEIGHT - 2 * MIO_GAP_XS
export const PLUS_WIDTH = Math.ceil(MIO_TEXT_2XS * MIO_DIGIT_WIDTH_EM)

/** 先裁到实际可见的内容。封顶后连续收到消息仍复用原对象。 */
export function resolveBadge(props: MioBadgeProps, hasSlot: boolean,
	config: ReturnType<typeof useMioComponentConfig<'badge'>>, previous?: BadgeContent | null): BadgeContent | null {
	if (hasSlot) return custom
	if (props.dot) return dot
	const value = props.value
	if (typeof value === 'string') {
		if (!value.trim()) return null
		return previous?.kind === 'text' && previous.text === value ? previous : { kind: 'text', text: value }
	}
	if (value == null || !Number.isFinite(value) || value < 0) return null
	if (value === 0 && !(props.showZero ?? config.get('showZero'))) return null
	const max = props.max ?? config.get('max') ?? 99
	const limit = Number.isFinite(max) && max >= 0 ? Math.floor(max) : 99
	const amount = Math.min(value, limit)
	const plus = value > limit
	return previous?.kind === 'number' && previous.amount === amount && previous.plus === plus
		? previous : { kind: 'number', amount, plus }
}

/** 偏移使用屏幕坐标，切换到左下角时正值依然向右、向下。 */
export function badgePosition(position: MioBadgeProps['position'], offset: MioBadgeProps['offset']) {
	const left = position === 'top-left' || position === 'bottom-left'
	const bottom = position === 'bottom-left' || position === 'bottom-right'
	const x = offset && Number.isFinite(offset[0]) ? offset[0] : 0
	const y = offset && Number.isFinite(offset[1]) ? offset[1] : 0
	return {
		[left ? 'left' : 'right']: ((left ? x : -x) - DOT_SIZE / 2) + 'px',
		[bottom ? 'bottom' : 'top']: ((bottom ? -y : y) - DOT_SIZE / 2) + 'px'
	}
}

/** 只在圆点展开或收起时限制内容宽度，静止与滚动期间由实际字形撑开。 */
export function badgeClipWidth(content: BadgeContent | null) {
	if (!content || content.kind === 'dot' || content.kind === 'custom') return 0
	const width = content.kind === 'text' ? content.text.length * MIO_TEXT_2XS
		: Math.ceil(String(content.amount).length * MIO_TEXT_2XS * MIO_DIGIT_WIDTH_EM) + (content.plus ? PLUS_WIDTH : 0)
	return Math.max(MIN_LABEL_WIDTH, width)
}

/** 默认使用组件主题色。浅色实底和渐变按 Mio 的对比度规则选择文字色。 */
export function badgeColors(input: string | undefined, dark: boolean) {
	const color = input?.trim() ?? ''
	const palette = resolveColors(color, dark)
	if (!palette) return { background: {}, ink: MIO_ON_COLOR }
	if (palette.backgroundImage) return { background: { backgroundImage: palette.backgroundImage }, ink: palette.text }
	const solid = solidLabelColors(color, palette, dark)
	return { background: { backgroundColor: solid.background }, ink: solid.text }
}
