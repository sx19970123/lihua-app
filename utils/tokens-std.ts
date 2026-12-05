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
export const STD_LEADING_SM = 18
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

// 主色/文本主色亮暗双值（JS 侧消费=内置 loading 不支持 CSS 变量）
export const STD_PRIMARY = '#3b82f6'
export const STD_PRIMARY_DARK = '#60a5fa'
export const STD_EMPHASIS = '#000'
export const STD_EMPHASIS_DARK = '#fff'
export const STD_TERTIARY_COLOR = '#74787c'
export const STD_TERTIARY_COLOR_DARK = '#b5b9bd'

// 与 --std-row-divider-color 同值，供 Android RippleDrawable 使用。
export const STD_ROW_DIVIDER_COLOR = '#ecedee'
export const STD_ROW_DIVIDER_COLOR_DARK = '#393c3f'

// 语义红亮暗双值（与 --std-danger 同值；JS 侧消费=动态转色漏斗的种子）
export const STD_DANGER = '#ef4444'
export const STD_DANGER_DARK = '#ff453a'

// 语义绿/琥珀亮暗双值（暂无 CSS 变量对应，此二者即权威；将来建 --std-success/--std-warning 须同值成对）
export const STD_SUCCESS = '#22c55e'
export const STD_SUCCESS_DARK = '#4ade80'
export const STD_WARNING = '#f59e0b'
export const STD_WARNING_DARK = '#fbbf24'

// 强调底色亮暗双值（与 --std-emphasis-bg 同值；JS 侧消费=安卓连续曲率底色层的填色）
export const STD_EMPHASIS_BG = '#fff'
export const STD_EMPHASIS_BG_DARK = '#242628'

// 无附加着色的原生玻璃表面
export const STD_GLASS_TINT = 'transparent'

// 分段器玻璃滑块着色亮暗双值
export const STD_SEGMENTED_THUMB_GLASS_TINT = 'rgba(255, 255, 255, 0.42)'
export const STD_SEGMENTED_THUMB_GLASS_TINT_DARK = 'rgba(255, 255, 255, 0.18)'

// Sheet 玻璃着色亮暗双值（原生 tint-color 属性直接接收颜色字符串）
export const STD_SHEET_GLASS_TINT = 'rgba(255, 255, 255, 0.45)'
export const STD_SHEET_GLASS_TINT_DARK = 'transparent'
