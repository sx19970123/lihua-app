import type { ChoiceGroup } from './choice'

export const CHECKBOX_GROUP_KEY = 'mio-checkbox-group'

export type CheckboxGroupContext = ChoiceGroup & {
	includes: (value: string) => boolean
	toggle: (value: string) => void
}
