import type { RadioDirection, RadioSize, RadioValue } from '@/components/app-radio/types'

export const RADIO_GROUP_KEY = 'app-radio-group'

export type RadioGroupContext = {
	isSelected: (value: RadioValue) => boolean
	select: (value: RadioValue) => void
	isDisabled: () => boolean
	isReadonly: () => boolean
	size: () => RadioSize
	direction: () => RadioDirection
}
