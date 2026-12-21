import { ref, shallowReactive } from 'vue'
import { mioGlyphs, mioLeftBearings } from './glyphs'
import { mioOpticalOffsets } from './optical-offsets'
import type { IconFamily } from './types'

export type { IconFamily, IconFlip, IconName, IconsType } from './types'

// mio 是内置库名称，字形来自随组件交付的自有字体。
const builtinName = 'mio'
// 兼容业务数据中已保存的 lihua:icon 格式。
function isBuiltinFamily(name: string): boolean {
	return name === builtinName || name === 'lihua'
}
const builtinFamily: IconFamily = { fontFamily: 'LihuaUiIconsR3', glyphs: mioGlyphs }
// 按库名订阅，注册其他字体时不重新解析已有图标。
const families = shallowReactive(new Map<string, IconFamily>())
const defaultFamily = ref(builtinName)

/** 注册或更新自定义图标库。字体由调用方通过 @font-face 声明。 */
export function registerIconFamily(name: string, family: IconFamily): void {
	if (name === '' || name.includes(':') || isBuiltinFamily(name)) {
		throw new Error(`Invalid icon family name: ${name}`)
	}
	families.set(name, { ...family, glyphs: { ...family.glyphs } })
}

/** 设置未指定 family 时优先查找的图标库。 */
export function setDefaultIconFamily(name: string): void {
	if (!isBuiltinFamily(name) && !families.has(name)) {
		throw new Error(`Unknown icon family: ${name}`)
	}
	defaultFamily.value = name
}

interface ResolvedIcon {
	glyph: string
	fontFamily: string
	iosFontName?: string
	builtin: boolean
}

/** 把图标字符和它所属的字体一起交给渲染层。 */
function resolveGlyph(name: string, family: IconFamily | undefined): ResolvedIcon | undefined {
	const glyph = family?.glyphs[name]
	if (family == null || typeof glyph !== 'string' || !glyph) return undefined
	const icon = { glyph, fontFamily: family.fontFamily, builtin: family === builtinFamily }
	if (family.iosFontName) return { ...icon, iosFontName: family.iosFontName }
	return icon
}

/** 支持 family 属性和 family:name 简写，属性优先。 */
export function resolveIcon(name: string, family?: string) {
	const separator = name.indexOf(':')
	const iconName = separator < 0 ? name : name.slice(separator + 1)
	const explicitFamily = family ?? (separator < 0 ? undefined : name.slice(0, separator))
	const familyName = explicitFamily ?? defaultFamily.value
	const source = isBuiltinFamily(familyName) ? builtinFamily : families.get(familyName)
	const icon = resolveGlyph(iconName, source)
	// 只有未显式选库时，才用内置库补齐缺失图标。
	return icon ?? (explicitFamily == null && source !== builtinFamily ? resolveGlyph(iconName, builtinFamily) : undefined)
}

/** 图标是否出自内置图标库：内置库随组件交付字体文件，其余图标库的字体只有声明方知道。 */
export function isBuiltinIcon(icon: ResolvedIcon | undefined): boolean {
	return icon?.builtin === true
}

// 仅渲染入口报告缺失，允许 Avatar、Empty 等调用方静默探测并回退。
const missingIcons = new Set<string>()
export function warnMissingIcon(name: string, family?: string): void {
	if (process.env.NODE_ENV === 'production' || !name.trim()) return
	const separator = name.indexOf(':')
	const library = family ?? (separator < 0 ? defaultFamily.value : name.slice(0, separator))
	const key = library + ':' + name.slice(separator + 1)
	if (missingIcons.has(key)) return
	missingIcons.add(key)
	console.warn('[mio-icon] 未找到图标 ' + key + '，请检查图标名和字库注册。')
}

/** 内置图标直接传字符，自定义图标携带字体名。空串表示没有可用字形。 */
export function resolveNativeIcon(name?: string): string {
	if (!name) return ''
	const icon = resolveIcon(name)
	if (icon == null || Array.from(icon.glyph).length !== 1) return ''
	if (isBuiltinIcon(icon)) return icon.glyph
	const font = icon.iosFontName?.trim() || icon.fontFamily.trim()
	return font ? JSON.stringify([font, icon.glyph]) : ''
}

/** 读取生成字典中的横纵偏移，调用方先根据注册来源排除自定义库。 */
export function iconOpticalShift(glyph: string, fontFamily: string) {
	return fontFamily === builtinFamily.fontFamily ? mioOpticalOffsets[glyph] : undefined
}

/** 保留水平读取接口，供胶囊按钮计算左侧留白。 */
export function iconOpticalOffset(glyph: string, fontFamily: string): number {
	return iconOpticalShift(glyph, fontFamily)?.x ?? 0
}

/** 按实际字号折算字形左侧留白，计入光学平移。 */
export function iconLeadingBlank(name: string, size: number): number {
	const icon = resolveIcon(name)
	if (!icon?.builtin) return 0
	const bearing = mioLeftBearings[icon.glyph] ?? 0
	return size * (bearing / 1200 + iconOpticalOffset(icon.glyph, icon.fontFamily))
}
