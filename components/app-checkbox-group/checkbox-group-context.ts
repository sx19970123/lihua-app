import type { CheckboxSize } from '@/components/app-checkbox/types'

export const CHECKBOX_GROUP_KEY = 'app-checkbox-group'

export type CheckboxGroupContext = {
	includes : (value : string) => boolean
	toggle : (value : string) => void
	size : () => CheckboxSize
}
