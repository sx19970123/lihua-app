import type { StyleValue } from 'vue'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { mioGlyphs } from './glyphs'

export type IconsType = keyof typeof mioGlyphs
// 支持内置图标名和 family:name 格式的扩展图标名。
export type IconName = IconsType | `${string}:${string}`
export type IconFlip = 'horizontal' | 'vertical' | 'both'

export interface IconFamily {
	/** @font-face 中声明的字体名。 */
	fontFamily: string
	/** iOS 登记的 PostScript 名与页面字体别名不同时指定。 */
	iosFontName?: string
	/** 图标名到该字体的 Unicode 字符映射。 */
	glyphs: Readonly<Record<string, string>>
}

export interface IconProps {
	// 两个样式属性作用于渲染图标字形的 text 节点。
	rootClass?: string
	rootStyle?: StyleValue
	// 从内置映射提供名称补全，同时接受自定义字库及业务动态字符串。
	name?: (string & IconName) | (string & NonNullable<unknown>)
	// 显式指定的图标库优先于名称前缀。
	family?: string
	// 图标字号，单位 px。
	size?: number
	// 图标字形颜色。
	color?: string
	/** 静态旋转角度，正数顺时针，单位为度。 */
	rotate?: number
	/** 在图标自身坐标中翻转，再应用 rotate。 */
	flip?: IconFlip
	/** 通过 Mio Motion 每秒顺时针旋转一圈。 */
	spin?: boolean
	// 按内置字形的面积重心自动对齐，默认开启。
	opticalAlignment?: boolean
}

export interface IconConfig extends Pick<IconProps, 'opticalAlignment'>,
	Pick<MioGlobalConfig, 'motion' | 'frameRate'> {}
