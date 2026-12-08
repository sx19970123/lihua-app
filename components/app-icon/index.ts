import { ref, shallowRef } from 'vue'
import { lihuaGlyphs, lihuaLeftBearings } from './glyphs'
import type { IconFamily } from './types'

export type { IconFamily, IconName, IconsType } from './types'

// lihua 是内置库名称，字形来自随组件交付的自有字体。
const builtinName = 'lihua'
const builtinFamily: IconFamily = { fontFamily: 'LihuaUiIconsR3', glyphs: lihuaGlyphs }
const families = shallowRef(new Map<string, IconFamily>())
const defaultFamily = ref(builtinName)

/** 注册或更新自定义图标库。字体由调用方通过 @font-face 声明。 */
export function registerIconFamily(name: string, family: IconFamily): void {
	if (name === '' || name.includes(':') || name === builtinName) {
		throw new Error(`Invalid icon family name: ${name}`)
	}
	// 替换 shallowRef 的值，让已渲染的图标也能响应注册更新。
	const next = new Map(families.value)
	next.set(name, { fontFamily: family.fontFamily, glyphs: { ...family.glyphs } })
	families.value = next
}

/** 设置未指定 family 时优先查找的图标库。 */
export function setDefaultIconFamily(name: string): void {
	if (name !== builtinName && !families.value.has(name)) {
		throw new Error(`Unknown icon family: ${name}`)
	}
	defaultFamily.value = name
}

// 把图标字符和它所属的字体一起交给渲染层。
function resolveGlyph(name: string, family: IconFamily | undefined) {
	const glyph = family?.glyphs[name]
	return family != null && typeof glyph === 'string' && glyph !== ''
		? { glyph, fontFamily: family.fontFamily }
		: undefined
}

/** 支持 family 属性和 family:name 简写，属性优先。 */
export function resolveIcon(name: string, family?: string) {
	const separator = name.indexOf(':')
	const iconName = separator < 0 ? name : name.slice(separator + 1)
	const explicitFamily = family ?? (separator < 0 ? undefined : name.slice(0, separator))
	const familyName = explicitFamily ?? defaultFamily.value
	const source = familyName === builtinName ? builtinFamily : families.value.get(familyName)
	const icon = resolveGlyph(iconName, source)
	// 只有未显式选库时，才用内置库补齐缺失图标。
	return icon ?? (explicitFamily == null && familyName !== builtinName ? resolveGlyph(iconName, builtinFamily) : undefined)
}

/** 图标是否出自内置图标库：内置库随组件交付字体文件，其余图标库的字体只有声明方知道。 */
export function isBuiltinIcon(icon: ReturnType<typeof resolveIcon>) : boolean {
	return icon != null && icon.fontFamily === builtinFamily.fontFamily
}

export function iconOpticalOffset(glyph: string, fontFamily: string): number {
	if (fontFamily !== builtinFamily.fontFamily) return 0
	if (glyph === lihuaGlyphs['chevron-left']) return 0.034
	if (glyph === lihuaGlyphs['chevron-right']) return -0.029
	return 0
}

export function iconLeadingBlank(name: string, size: number): number {
	const icon = resolveIcon(name)
	if (icon == null || icon.fontFamily !== builtinFamily.fontFamily) return 0
	const bearing = lihuaLeftBearings[icon.glyph] ?? 0
	return size * (bearing / 1200 + iconOpticalOffset(icon.glyph, icon.fontFamily))
}
