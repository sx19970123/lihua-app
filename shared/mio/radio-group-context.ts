import type { RadioValue } from '@/components/mio-radio/types'
import type { ChoiceGroup } from './choice'

export const RADIO_GROUP_KEY = 'mio-radio-group'

// 选项标识需要支持严格相等比较，保留空字符串和数字零。
export function isRadioValue(value?: RadioValue | null): value is RadioValue {
	return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

export type RadioGroupContext = ChoiceGroup & {
	isSelected: (value: RadioValue) => boolean
	select: (value: RadioValue) => void
}
