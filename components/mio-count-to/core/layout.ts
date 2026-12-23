import { computed, type Ref } from 'vue'
import { VALUE_BLUR_PX, valueShadow } from '@/shared/mio/track/readout'
// #ifdef APP
import { darkPalette, lightPalette } from '@/utils/mio/components/color'
import { useMioTheme } from '@/utils/mio/theme'
// #endif
import { MIO_DIGIT_WIDTH_EM, MIO_SIGN_WIDTH_EM, MIO_POINT_WIDTH_EM, type numberStyle } from '@/shared/mio/number-style'
import type { Column } from './roll'
import { LIGHT_BLUR, type Pose } from './trajectory'

type Style = Record<string, string | number>
type Typography = ReturnType<typeof numberStyle>
type Glyph = { id: string, char: string, style: Style, soft?: Style, deep?: Style }
type WindowStyle = { width: string, height: string }

/** 数字等宽，分隔符按实际字符估算占位，单位为字号。 */
function columnWidth(key: string, char: string) {
	if (key === 'sign') return MIO_SIGN_WIDTH_EM
	if (key.startsWith('i') || key.startsWith('f')) return MIO_DIGIT_WIDTH_EM
	let em = 0
	for (const c of char) em += /[.,'\s]/.test(c) ? MIO_POINT_WIDTH_EM : c.charCodeAt(0) < 128 ? .65 : 1
	return em
}

function blurRadius(size: number) {
	return Math.min(12, Math.max(VALUE_BLUR_PX, Math.round(size * .16)))
}

type Masks = { soft: Style, deep: Style, moving: (blur: number) => Style }

// #ifdef APP
/** 单次滚动准备两档轮廓。连发复用同一个文字节点，按速度选取柔化半径。 */
function glyphMasks(style: Typography, dark: boolean): Masks {
	const palette = dark ? darkPalette : lightPalette
	let color = String(style.text.color ?? palette.emphasisColor)
	const token = /^var\(--mio-([a-z-]+)\)$/.exec(color)
	if (token) {
		const key = token[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase())
		color = palette[key as keyof typeof palette] ?? color
	}
	// iOS 文字透明时阴影也消失。把实字放到裁切窗口外，窗口内只画同位的柔化字形。
	const radius = blurRadius(style.size)
	const offset = Math.ceil(style.height * 1.5)
	const box = {
		color, top: -offset + 'px', height: offset + style.height + radius + 'px',
		paddingBottom: offset + radius + 'px'
	}
	const ink = (blur: number) => ({ ...box, textShadow: valueShadow(color, radius * blur, offset) })
	const levels: Style[] = []
	function moving(blur: number) {
		const index = Math.round(blur * 12)
		if (!index) return {}
		return levels[index] ??= ink(index / 12)
	}
	return { soft: ink(LIGHT_BLUR), deep: ink(1), moving }
}

export type Plane = 'main' | 'soft' | 'deep'

/** 单次滚动只在相邻两档之间过渡，深虚化时实字完全退出。 */
export function project(pose: Pose, style: Typography, plane: Plane) {
	const blur = pose.blur ?? 0
	const sharp = Math.max(0, 1 - blur / LIGHT_BLUR)
	const deep = Math.max(0, (blur - LIGHT_BLUR) / (1 - LIGHT_BLUR))
	const weight = plane === 'main' ? sharp : plane === 'deep' ? deep : Math.max(0, 1 - sharp - deep)
	return { y: pose.y * style.height, opacity: (pose.opacity ?? 1) * weight }
}
// #endif

function placement({ y, opacity }: { y: number, opacity: number }, width: number) {
	return { transform: 'translateY(' + y + 'px)', opacity: width * opacity }
}

// 逐帧保留未变数位的样式对象。字形、排版或横向位置变化时重建。
const stationary = new WeakMap<Column, { style: Typography, x: number, glyph: Glyph }>()

/** 同一字位的进出层共用绘制框，窗口只跟随实际占位变化。 */
function layoutColumns(columns: Column[], style: Typography, masks?: Readonly<Ref<Masks>>, previous?: WindowStyle) {
	const { text, size, height } = style
	const glyphs: Glyph[] = []
	let x = 0
	for (const column of columns) {
		const { key, width, layers } = column
		const char = layers[0]?.char ?? ''
		const advance = columnWidth(key, char) * size * width
		const still = width === 1 && layers.length === 1 && layers[0].opacity == null
		const known = still ? stationary.get(column) : undefined
		if (known && known.style === style && known.x === x) {
			glyphs.push(known.glyph)
			x += advance
			continue
		}
		const box = size * Math.max(1, char.length)
		const base = { ...text, width: box + 'px', left: x + (advance - box) / 2 + 'px' }
		for (const layer of layers) {
			// 静止和连发共用同一个节点。只有普通滚动需按字符区分同时存在的进出层。
			const id = !still && !layer.single && layer.blur != null ? key + '-' + layer.char : key + '-slot'
			const glyph: Glyph = { id, char: layer.char, style: base }
			if (still) stationary.set(column, { style, x, glyph })
			else {
				// #ifdef APP
				if (!layer.single && layer.blur != null && masks) {
					glyph.style = { ...base, ...placement(project(layer, style, 'main'), width) }
					glyph.soft = { ...base, ...masks.value.soft, ...placement(project(layer, style, 'soft'), width) }
					if (layer.prepareDeep || layer.blur > LIGHT_BLUR) {
						glyph.deep = { ...base, ...masks.value.deep, ...placement(project(layer, style, 'deep'), width) }
					}
				} else {
					const ink = layer.blur && masks ? masks.value.moving(layer.blur) : undefined
					glyph.style = { ...base, ...ink, ...placement({ y: layer.y * height, opacity: layer.opacity ?? 1 }, width) }
				}
				// #endif
				// #ifndef APP
				glyph.style = { ...base, ...placement({ y: layer.y * height, opacity: layer.opacity ?? 1 }, width) }
				// 单字前景滤镜直接柔化笔画，只对移动中的字形生效。
				if (layer.blur) glyph.style.filter = 'blur(' + blurRadius(size) * .5 * layer.blur + 'px)'
				// #endif
			}
			glyphs.push(glyph)
		}
		x += advance
	}
	const width = Math.ceil(x) + 'px', line = height + 'px'
	const window = previous?.width === width && previous.height === line ? previous : { width, height: line }
	return { glyphs, window }
}

/** 复用同一排版下的字形样式，静止时不计算虚化。 */
export function useRollLayout(columns: Readonly<Ref<Column[]>>, style: () => Typography) {
	let masks: Readonly<Ref<Masks>> | undefined
	// #ifdef APP
	const theme = useMioTheme()
	masks = computed(() => glyphMasks(style(), theme.isDark))
	// #endif
	return computed<ReturnType<typeof layoutColumns>>(previous =>
		layoutColumns(columns.value, style(), masks, previous?.window))
}
