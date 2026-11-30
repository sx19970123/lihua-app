// 形态契约：每种形态只回答「长什么样、能拖到哪」；核心件不认识具体形态，一律经 ctx.form 问当前形态
import type { SheetProps } from '../sheet-context'
import type { SheetWindow } from '../core/sheet-window'

// 上提阻尼的幅度上限（px）：也是抽屉与露头底部延长段的高度
export const DRAG_MAX = 40

// 默认高度时面板顶与内容区顶的留白（px）：给上提阻尼留出空间，面板顶最多拖到内容区顶
export const TOP_GAP = 40

// 露头停在关闭位继续向下拖的橡皮筋幅度（px）
export const DOWN_RUBBER = 40

// 卡片顶角的上限（px）：顶角缺省与底角对齐，底角超过它时取它
export const CARD_TOP_MAX = 32

// 居中形态大号卡片的宽高（px）
export const CENTER_WIDTH = 540
export const CENTER_HEIGHT = 622

// 居中形态小号卡片的宽高（px）：手机上的卡片形态切到居中时用，约为大号的三分之二
export const CENTER_SMALL_WIDTH = 360
export const CENTER_SMALL_HEIGHT = 420

// 一次定几何的结果
export type SheetGeometry = {
	// 面板顶（页面内容区坐标，px）
	top : number
	// 面板可见高度（px）
	height : number
	// 关闭位的露出高度（px）：露头为头部高度，其余为 0
	closedH : number
	// 关闭位的位移（px）：面板完全退到可见范围之外
	yClosed : number
	// 上提阻尼的渐近幅度（px）
	room : number
}

// 定几何的输入
export type SheetLayoutInput = {
	props : SheetProps
	// 自动高度：高度按内容自然高度走
	auto : boolean
	// 内容自然高度（px，头部实高+默认插槽自然高度）；还没量到为 -1
	naturalH : number
	// 露头的头部高度（px）：关闭位露出高度按它取
	headH : number
}

// 面板四角的样式表圆角半径（px）
export type SheetRadii = { top : number, bottom : number }

// 原生曲率的形状：面板宽与四角半径（px）
export type SheetCornerShape = { width : number, top : number, bottom : number }

export type SheetForm = {
	// 形态名
	name : string
	// 关闭位常驻：面板与内容在挂载时创建，关闭位露出头部
	peek : boolean
	// 支持自动高度
	autoHeight : boolean
	// 面板底部的延长段（px）：上提越界时从底部补位
	reserve : number
	// 上提阻尼的幅度上限（px）
	dragMax : number
	// 固定宽度（px）：居中形态为卡片宽度，贴底形态为 0
	cardWidth : (props : SheetProps) => number
	// 入场时长不超过全长（行程比面板高时）
	enterCap : boolean
	// 按窗口量测结果定几何
	layout : (win : SheetWindow, input : SheetLayoutInput) => SheetGeometry
	// 面板样式里的水平定位：左右边距
	style : (win : SheetWindow, props : SheetProps) => any
	// 面板显示中的修饰类（接在基类后）；参数=本形态在这个平台上用原生曲率
	cls : (nativeCorner : boolean) => string
	// 面板四角的样式表圆角；满宽的贴底形态返回 null
	radii : (win : SheetWindow, props : SheetProps) => SheetRadii | null
	// 原生连续曲率的形状；不用原生的形态返回 null
	corner : (win : SheetWindow, props : SheetProps) => SheetCornerShape | null
}
