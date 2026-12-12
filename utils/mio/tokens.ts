// 尺度 token 的 JS 侧镜像（与 tokens.scss 同名同值，改值两处成对改）：供 @keyframes 与 TS 算式使用

// 正文行盒
export const MIO_LEADING_LG = 22
// 列表行纵向内距
export const MIO_LIST_PAD_Y = 15
export const MIO_LIST_PAD_X = 16
export const MIO_LIST_ICON_GAP = 12
// 列表行/树节点高度 = 行盒 + 留白×2（消费：mio-tree 滚动区算高）
export const MIO_ROW_HEIGHT = MIO_LEADING_LG + MIO_LIST_PAD_Y * 2

// Tag 图标字号与行高（对应 --mio-text-*）
export const MIO_TEXT_2XS = 11
export const MIO_TEXT_SM = 13
export const MIO_TEXT_BASE = 15

// 按钮和日历的图标共用三档尺寸。
export const MIO_ICON_SIZE = { small: 16, default: 18, large: 20 } as const

// 小字行盒
export const MIO_LEADING_SM = 17
// 树空态纵向内距（与 .mio-tree-empty 的 padding 同值）
export const MIO_TREE_EMPTY_PAD_Y = 8
// 树空态高度 = sm 行盒 + 留白×2（消费：mio-tree 空态槽高）
export const MIO_TREE_EMPTY_HEIGHT = MIO_LEADING_SM + MIO_TREE_EMPTY_PAD_Y * 2

// 遮罩不透明度（与 --mio-mask 的 alpha 同值；原生条带的透明度只能由 JS 下发）
export const MIO_MASK_ALPHA = 0.35

// 主圆角（与 --mio-radius 同值；消费：贴屏卡片读不到屏幕圆角时的兜底半径）
export const MIO_RADIUS = 20
export const MIO_RADIUS_MD = 8
export const MIO_GAP_XS = 4
export const MIO_GAP_SM = 8
export const MIO_GAP_MD = 12
export const MIO_GAP_LG = 16
export const MIO_GAP_XL = 20
export const MIO_ON_COLOR = '#ffffff'
export const MIO_LEADING_2XS = 13
export const MIO_LEADING_BASE = 20
export const MIO_TEXT_LG = 17
export const MIO_TEXT_XL = 22
export const MIO_TEXT_2XL = 28
export const MIO_TEXT_3XL = 34
export const MIO_LEADING_XL = 27
export const MIO_LEADING_2XL = 33
export const MIO_LEADING_3XL = 39
export const MIO_CONTROL_PAD_Y_SM = 6.5
export const MIO_CONTROL_PAD_Y = 11
export const MIO_CONTROL_PAD_Y_LG = 14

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
// @mio:standard
export const MIO_SHEET_GLASS_TINT = lightPalette.sheetGlass
// @mio:end
// @mio:standard
export const MIO_SHEET_GLASS_TINT_DARK = darkPalette.sheetGlass
// @mio:end
export const MIO_PRIMARY_DARK = darkPalette.primary
export const MIO_DANGER_DARK = darkPalette.danger

// 原生 hover 的松手保留时长。
export const MIO_HOVER_STAY_MS = 100

// 与 styles/mio/motion.scss 的淡入、淡出时长保持一致。
export const MIO_FADE_ENTER_MS = 200
export const MIO_FADE_LEAVE_MS = 180
