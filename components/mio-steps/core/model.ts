import { MIO_GAP_XS, MIO_HIT_SIZE, MIO_HIT_SIZE_COMPACT } from '@/utils/mio/tokens'
import { darkPalette, lightPalette, resolveColors, solidLabelColors, textLabelColor } from '@/utils/mio/components/color'
import type { MioSize } from '@/shared/mio/config/types/base'
import type { MioStepsProps, StepsClickEvent, StepsStatus, StepsVariant } from '../types'

export interface StepEntry extends StepsClickEvent {
	key: string
	duplicate: boolean
}

/** 将字符串和显式标识归一为相同的点选信息，渲染键区分数字与同名字符串。 */
export function stepEntries(items: MioStepsProps['items']): StepEntry[] {
	const seen = new Set<string>()
	return (items ?? []).map((input, index) => {
		const item = typeof input === 'string' ? { title: input } : input
		const value = item.value ?? index
		const id = typeof value + ':' + value
		const duplicate = seen.has(id)
		if (duplicate && process.env.NODE_ENV !== 'production') console.warn('[mio-steps] 重复的步骤标识', value)
		seen.add(id)
		return { item, index, value, duplicate, key: duplicate ? 'duplicate:' + index + ':' + id : id }
	})
}

/** 显式 null 和未匹配的值都保持无当前项，换源后仍按原值查找。 */
export function currentIndex(entries: StepEntry[], current: MioStepsProps['current']) {
	if (current === undefined) return entries.length ? 0 : -1
	return entries.findIndex(entry => entry.value === current)
}

/** 单项状态只影响节点，不改变连线经过的位置。 */
export function stepStatus(entry: StepEntry, current: number, status?: StepsStatus): StepsStatus {
	return entry.item.status ?? (entry.index === current ? status ?? 'process' : entry.index < current ? 'finish' : 'wait')
}

const diameters = {
	number: { small: 24, medium: 28, large: 32 },
	dot: { small: 8, medium: 10, large: 12 },
	avatar: { small: 32, medium: 36, large: 44 }
}

/** 用同一个中心点定位连线、节点、外环和触区。 */
export function stepMetrics(variant: StepsVariant, size: MioSize, clickable: boolean) {
	const diameter = diameters[variant][size]
	const ringDiameter = diameter + 2 * MIO_GAP_XS
	const hit = Math.max(ringDiameter, clickable ? MIO_HIT_SIZE : MIO_HIT_SIZE_COMPACT)
	// 为当前外环和环外留白各留一档间距，切换状态时线头保持不动。
	const inset = ringDiameter / 2 + MIO_GAP_XS
	return { diameter, ringDiameter, hit, inset, variant }
}

/** 节点沿用实底按钮的色对，标题沿用文字按钮，外环使用同色板的选中描边。 */
export function stepColors(color: string | undefined, dark: boolean) {
	const theme = dark ? darkPalette : lightPalette
	const input = color ?? 'primary'
	const custom = resolveColors(input, dark)
	const name = custom?.base ? input : 'primary'
	const palette = custom?.base ? custom : resolveColors('primary', dark)!
	const solid = solidLabelColors(name, palette, dark)
	const error = resolveColors('danger', dark)!
	const danger = solidLabelColors('danger', error, dark)
	return {
		wait: theme.secondaryBg, muted: theme.secondaryColor, dot: theme.inactiveBg,
		accent: solid.background, foreground: solid.text, ring: palette.tintBorder,
		title: textLabelColor(name, palette.text, dark),
		danger: danger.background, errorForeground: danger.text, errorRing: error.tintBorder
	}
}

export type StepMetrics = ReturnType<typeof stepMetrics>
export type StepColors = ReturnType<typeof stepColors>
