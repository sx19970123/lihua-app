import type { CheckboxDirection, CheckboxSize } from '@/components/app-checkbox/types'

export const CHECKBOX_GROUP_KEY = 'app-checkbox-group'

export type CheckboxGroupContext = {
	includes : (value : string) => boolean
	toggle : (value : string) => void
	isDisabled : () => boolean
	isReadonly : () => boolean
	size : () => CheckboxSize
	direction : () => CheckboxDirection
}
