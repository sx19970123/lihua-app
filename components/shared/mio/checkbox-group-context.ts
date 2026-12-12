import type { CheckboxDirection, CheckboxSize } from '@/components/mio-checkbox/types'

export const CHECKBOX_GROUP_KEY = 'mio-checkbox-group'

export type CheckboxGroupContext = {
	includes : (value : string) => boolean
	toggle : (value : string) => void
	isDisabled : () => boolean
	isReadonly : () => boolean
	size : () => CheckboxSize
	direction : () => CheckboxDirection
}
