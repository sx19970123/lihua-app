import type { StyleValue } from 'vue'
// @mio:standard
import type { GlassOptions } from '@/utils/mio/components/glass'
// @mio:end

export type SliderSize = 'small' | 'default' | 'large'
export type SliderValue = number | [number, number]

export interface SliderMark {
	/** 标记在数轴上的位置，不改变步长。 */
	value: number
	/** 省略时显示该位置的数值。 */
	label?: string
}

export interface SliderProps {
	/** 单值或升序区间。省略时由组件保存当前值。 */
	modelValue?: SliderValue
	/** 单把手或允许交叉的双把手。 */
	mode?: 'single' | 'range'
	/** 最小值，也是步长的起点。 */
	min?: number
	/** 最大值，最后一段不足一步时仍可选中。 */
	max?: number
	/** 正数步长，支持小数。 */
	step?: number
	/** 默认从左向右增大，竖向从下向上增大。 */
	vertical?: boolean
	/** 反转轨道方向，区间值仍按升序输出。 */
	reverse?: boolean
	/** 禁用交互并显示灰色。 */
	disabled?: boolean
	/** 禁用交互，保留正常外观。 */
	readonly?: boolean
	/** Motion 默认自动选路。script 固定使用通用手势，跳过 iOS、Android 和鸿蒙手势、Web 指针和微信 WXS。 */
	motionDriver?: 'auto' | 'script'
	/** 自绘时按住显示轨内数值，默认开启。 */
	showValue?: boolean
	/** 自绘轨道内的短文本，不影响模型值。 */
	valueFormatter?: (value: number) => string
	/** 自绘时到达端点或拖过间距较大的刻度时轻震。 */
	haptic?: boolean
	/** 自绘把手尺寸与默认轨道粗细。 */
	size?: SliderSize
	/** 自绘把手默认胶囊形，竖向时长边沿轨道。 */
	thumbShape?: 'capsule' | 'circle'
	/** 选中段的主题色、预设色、HEX 或渐变。 */
	color?: string
	/** 未选轨道单色。 */
	trackColor?: string
	/** 默认把手单色。 */
	thumbColor?: string
	// @mio:standard
	/** iOS 26+ 优先使用系统横向单值滑块。轨内数值、形状和轻震等自绘选项不影响原生选择。 */
	useNative?: boolean
	/** iOS 26+ 自绘默认把手使用液态玻璃。系统控件和自定义把手优先。 */
	glass?: Pick<GlassOptions, 'enabled'>
	// @mio:end
	/** 自绘轨道粗细，单位 px。 */
	trackSize?: number
	/** 沿步长显示刻度点，过密时自动隐藏。 */
	showStops?: boolean
	/** 标记与步长相互独立，超出范围的标记忽略。 */
	marks?: SliderMark[]
	/** 作用于包含轨道、把手和标记的外壳。 */
	rootClass?: string
	/** 作用于同一外壳，可指定横向宽度或竖向高度。 */
	rootStyle?: StyleValue
}

export interface SliderThumb {
	/** 当前把手的数值。 */
	value: number
	/** 固定绘制编号，1 在 0 上方，交叉时不换号。 */
	index: number
	/** 当前手势是否正在拖动此把手。 */
	dragging: boolean
	/** 此把手的按压进度，静止为 0，完全按下为 1，松手后随形变复原。 */
	press: number
	/** 已按主题、禁用状态和 thumbColor 解析的默认把手颜色。 */
	color: string
	/** 含 px 单位的可见宽高，随按压、方向和端点拉伸变化。 */
	width: string
	height: string
}

export interface SliderMarkSlot {
	value: number
	label: string
	active: boolean
}

export type SliderEmit = {
	/** 实时数值变化，区间为新建的升序数组。 */
	(e: 'update:modelValue', value: SliderValue): void
	/** 点选或滑行结束且最终值有变化时提交一次。 */
	(e: 'change', value: SliderValue): void
	/** 方向确认后报告起始值。 */
	(e: 'drag-start', value: SliderValue): void
	/** 拖动结束或取消后报告收尾值。 */
	(e: 'drag-end', value: SliderValue): void
}
