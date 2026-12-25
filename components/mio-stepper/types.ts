import type { StyleValue } from 'vue'

export type StepperVariant = 'split' | 'pill' | 'collapsible'
export type StepperShape = 'default' | 'round'
export type StepperSize = 'small' | 'default' | 'large'

export interface StepperProps {
	/** 当前数值。未绑定时从最小值开始。 */
	modelValue?: number
	/** 下限和步长的起点，默认 0。 */
	min?: number
	/** 上限，默认最大安全整数。 */
	max?: number
	/** 每次增减的间隔，默认 1。 */
	step?: number
	/** 数值在前、一体式或零值收起，默认 split。 */
	variant?: StepperVariant
	/** 仅一体式使用。默认圆角三段式，round 为两端内嵌同心圆钮的胶囊。 */
	shape?: StepperShape
	/** 按键、数字和图标的尺寸档位。 */
	size?: StepperSize
	/** 数值右侧的单位，不参与输入或逐位滚动。 */
	unit?: string
	/** 加减键的主题色，支持语义色、预设色和十六进制颜色。胶囊圆钮的图标默认与数字同色。 */
	color?: string
	/** 允许点击数字原位编辑，默认关闭。 */
	editable?: boolean
	/** 数值变化时逐位滚动，默认开启。 */
	animated?: boolean
	/** 保持正常外观，禁止编辑和加减。 */
	readonly?: boolean
	/** 整组置灰并停止交互。 */
	disabled?: boolean
	/** 作用于包含数值和两个按键的整组外壳。 */
	rootClass?: string
	/** 与 rootClass 作用于同一外壳。 */
	rootStyle?: StyleValue
}

export type StepperEmit = {
	/** 每次有效步进或编辑提交后同步数值。 */
	(e: 'update:modelValue', value: number): void
	/** 一次点按、长按或编辑完成且值有变化时触发一次。 */
	(e: 'change', value: number): void
	/** 原位输入获得焦点。 */
	(e: 'focus'): void
	/** 结束本次输入。 */
	(e: 'blur'): void
}
