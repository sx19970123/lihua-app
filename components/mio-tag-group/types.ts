import type { StyleValue } from 'vue'
import type { MioSpaceProps } from '../mio-space/types'
import type { MioTagProps } from '../mio-tag/types'

export type TagValue = string | number
export type TagGroupValue = TagValue | TagValue[] | null

/** 单项可以覆盖组外观，禁用和只读只能叠加。 */
type TagPreferences = Pick<MioTagProps, 'size' | 'variant' | 'round' | 'color' | 'showCheck' | 'disabled' | 'readonly'>

export interface TagOption extends TagPreferences, Pick<MioTagProps, 'icon' | 'wrap'> {
	/** 标签正文，超长时默认单行省略。 */
	label: string
	/** 跨页稳定的标识，同值选项仅展示第一项。 */
	value: TagValue
}

export interface MioTagGroupProps extends TagPreferences, Pick<MioSpaceProps, 'gap' | 'justify'>, Pick<MioTagProps, 'glass'> {
	/** 整组外壳的样式类。 */
	rootClass?: string
	/** 整组外壳的内联样式。 */
	rootStyle?: StyleValue
	/** 当前页可见选项。 */
	options: TagOption[]
	/** 单选传一个标识或 null，多选传含其他页选项的完整集合。 */
	modelValue?: TagGroupValue
	/** 允许同时选中多项。 */
	multiple?: boolean
	/** 单选时允许再次点按已选项来清空。 */
	allowDeselect?: boolean
	/** 多选下限，默认 0。 */
	min?: number
	/** 多选上限，默认不限，0 表示禁止新增选择。 */
	max?: number
}
