import type { lihuaGlyphs } from './glyphs'

export type IconsType = keyof typeof lihuaGlyphs
// 支持内置图标名和 family:name 格式的扩展图标名。
export type IconName = IconsType | `${string}:${string}`

export interface IconFamily {
	/** @font-face 中声明的字体名。 */
	fontFamily: string
	/** 图标名到该字体的 Unicode 字符映射。 */
	glyphs: Readonly<Record<string, string>>
}
