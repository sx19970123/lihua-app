// styles/mio/tokens.scss 的数值镜像，供布局计算与原生属性使用，单位 px。
export const MIO_TEXT_2XS = 11
export const MIO_TEXT_SM = 13
export const MIO_TEXT_BASE = 15
export const MIO_TEXT_LG = 17
export const MIO_TEXT_XL = 22
export const MIO_TEXT_2XL = 28
export const MIO_TEXT_3XL = 34

export const MIO_LEADING_2XS = 13
export const MIO_LEADING_SM = 17
export const MIO_LEADING_BASE = 20
export const MIO_LEADING_LG = 22
export const MIO_LEADING_XL = 27
export const MIO_LEADING_2XL = 33
export const MIO_LEADING_3XL = 39

export const MIO_ICON_SIZE = { small: 16, default: 18, large: 20 } as const
export const MIO_ICON_XL = 24

export const MIO_PAGE_MARGIN_X = 16
export const MIO_SECTION_GAP = 32
export const MIO_HIT_SIZE = 44
export const MIO_HIT_SIZE_COMPACT = 32
export const MIO_ROW_PAD_Y = 15
export const MIO_ROW_HEIGHT = MIO_LEADING_LG + MIO_ROW_PAD_Y * 2
export const MIO_CONTROL_PAD_Y_SM = 6.5
export const MIO_CONTROL_PAD_Y = 11
export const MIO_CONTROL_PAD_Y_LG = 14

export const MIO_RADIUS = 20
export const MIO_RADIUS_MD = 8
export const MIO_RADIUS_SM = 6
export const MIO_RADIUS_FULL = 9999

export const MIO_GAP_XS = 4
export const MIO_GAP_SM = 8
export const MIO_GAP_MD = 12
export const MIO_GAP_LG = 16
export const MIO_GAP_XL = 20
export const MIO_GAP_2XL = 24
export const MIO_GAP_3XL = 32

export const MIO_ON_COLOR = '#ffffff'
// 与 --mio-mask 的 alpha 同步，原生条带的透明度只能由 JS 下发。
export const MIO_MASK_ALPHA = 0.35

// 原生属性需要实际颜色字符串，和样式层共享同一套派生结果。
import { lightPalette, darkPalette } from './components/color'
export { MIO_PRIMARY, MIO_SUCCESS, MIO_WARNING, MIO_DANGER } from './components/color'
// @mio:standard
export const MIO_GLASS_TINT = 'transparent'
// @mio:end
export const MIO_EMPHASIS = lightPalette.emphasisColor
export const MIO_EMPHASIS_DARK = darkPalette.emphasisColor
export const MIO_EMPHASIS_BG = lightPalette.emphasisBg
export const MIO_EMPHASIS_BG_DARK = darkPalette.emphasisBg
export const MIO_TERTIARY_COLOR = lightPalette.tertiaryColor
export const MIO_TERTIARY_COLOR_DARK = darkPalette.tertiaryColor
export const MIO_ROW_RIPPLE_COLOR = lightPalette.rowRippleColor
export const MIO_ROW_RIPPLE_COLOR_DARK = darkPalette.rowRippleColor
export const MIO_PRIMARY_DARK = darkPalette.primary
export const MIO_DANGER_DARK = darkPalette.danger

// 原生 hover 的松手保留时长。
export const MIO_HOVER_STAY_MS = 100

// 与 styles/mio/motion.scss 的淡入、淡出时长保持一致。
export const MIO_FADE_ENTER_MS = 200
export const MIO_FADE_LEAVE_MS = 180
