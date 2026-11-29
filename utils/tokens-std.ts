// 尺度 token 的 JS 侧镜像（与 styles/tokens-std.scss 同名同值，改值两处成对改）：供 @keyframes 与 TS 算式使用

// 正文行盒
export const STD_LEADING_LG = 22
// 列表行纵向内距
export const STD_LIST_PAD_Y = 15
// 列表行/树节点高度 = 行盒 + 留白×2（消费：app-tree 滚动区算高）
export const STD_ROW_HEIGHT = STD_LEADING_LG + STD_LIST_PAD_Y * 2

// 小字行盒
export const STD_LEADING_SM = 18
// 树空态纵向内距（与 .app-tree-empty 的 padding 同值）
export const STD_TREE_EMPTY_PAD_Y = 8
// 树空态高度 = sm 行盒 + 留白×2（消费：app-tree 空态槽高）
export const STD_TREE_EMPTY_HEIGHT = STD_LEADING_SM + STD_TREE_EMPTY_PAD_Y * 2

// 遮罩不透明度（与 --std-mask 的 alpha 同值；原生条带的透明度只能由 JS 下发）
export const STD_MASK_ALPHA = 0.5

// 主圆角（与 --std-radius 同值；消费：贴屏卡片读不到屏幕圆角时的兜底半径）
export const STD_RADIUS = 12

// 主色/文本主色亮暗双值（JS 侧消费=内置 loading 不支持 CSS 变量）
export const STD_PRIMARY = '#3b82f6'
export const STD_PRIMARY_DARK = '#60a5fa'
export const STD_EMPHASIS = '#000'
export const STD_EMPHASIS_DARK = '#fff'

// 强调底色亮暗双值（与 --std-emphasis-bg 同值；JS 侧消费=安卓连续曲率底色层的填色）
export const STD_EMPHASIS_BG = '#fff'
export const STD_EMPHASIS_BG_DARK = '#242628'
