// 尺度 token 的 JS 侧镜像（与 styles/tokens-std.scss 同名同值，改值两处成对改）：供 @keyframes 与 TS 算式使用

// 正文行盒
export const STD_LEADING_LG = 22
// 列表行纵向内距
export const STD_LIST_PAD_Y = 15
export const STD_LIST_PAD_X = 16
export const STD_LIST_ICON_GAP = 12
// 列表行/树节点高度 = 行盒 + 留白×2（消费：app-tree 滚动区算高）
export const STD_ROW_HEIGHT = STD_LEADING_LG + STD_LIST_PAD_Y * 2

// Tag 图标字号与行高（对应 --std-text-*）
export const STD_TEXT_2XS = 11
export const STD_TEXT_SM = 13
export const STD_TEXT_BASE = 15

// 小字行盒
export const STD_LEADING_SM = 17
// 树空态纵向内距（与 .app-tree-empty 的 padding 同值）
export const STD_TREE_EMPTY_PAD_Y = 8
// 树空态高度 = sm 行盒 + 留白×2（消费：app-tree 空态槽高）
export const STD_TREE_EMPTY_HEIGHT = STD_LEADING_SM + STD_TREE_EMPTY_PAD_Y * 2

// 遮罩不透明度（与 --std-mask 的 alpha 同值；原生条带的透明度只能由 JS 下发）
export const STD_MASK_ALPHA = 0.35

// 主圆角（与 --std-radius 同值；消费：贴屏卡片读不到屏幕圆角时的兜底半径）
export const STD_RADIUS = 20
export const STD_RADIUS_MD = 8
export const STD_GAP_XS = 4
export const STD_GAP_SM = 8
export const STD_LEADING_2XS = 13
export const STD_LEADING_BASE = 20
export const STD_TEXT_LG = 17
export const STD_TEXT_XL = 22
export const STD_TEXT_2XL = 28
export const STD_TEXT_3XL = 34
export const STD_LEADING_XL = 27
export const STD_LEADING_2XL = 33
export const STD_LEADING_3XL = 39
export const STD_CONTROL_PAD_Y_SM = 6.5
export const STD_CONTROL_PAD_Y = 11
export const STD_CONTROL_PAD_Y_LG = 14

// 原生属性需要实际颜色字符串，和样式层共享同一套派生结果。
import { lightPalette, darkPalette } from './components/color'
export { STD_PRIMARY, STD_SUCCESS, STD_WARNING, STD_DANGER } from './components/color'
export const STD_GLASS_TINT = 'transparent'
export const STD_EMPHASIS = lightPalette.emphasisColor
export const STD_EMPHASIS_DARK = darkPalette.emphasisColor
export const STD_EMPHASIS_BG = lightPalette.emphasisBg
export const STD_EMPHASIS_BG_DARK = darkPalette.emphasisBg
export const STD_TERTIARY_COLOR = lightPalette.tertiaryColor
export const STD_TERTIARY_COLOR_DARK = darkPalette.tertiaryColor
export const STD_ROW_RIPPLE_COLOR = lightPalette.rowRippleColor
export const STD_ROW_RIPPLE_COLOR_DARK = darkPalette.rowRippleColor
export const STD_SHEET_GLASS_TINT = lightPalette.sheetGlass
export const STD_SHEET_GLASS_TINT_DARK = darkPalette.sheetGlass
export const STD_PRIMARY_DARK = darkPalette.primary
export const STD_DANGER_DARK = darkPalette.danger
