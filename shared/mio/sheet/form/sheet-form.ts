// 形态契约：每种形态只回答「长什么样、能拖到哪」；核心件不认识具体形态，一律经 ctx.form 问当前形态
import type { SheetProps } from '../sheet-context'
import type { SheetWindow } from '../core/sheet-window'
import { MIO_GAP_3XL } from '@/utils/mio/tokens'

// 默认高度的顶部留白，也是满高面板开启上提时预留的空间（px）。
export const TOP_GAP = 40
// 上提时可利用更多已有的顶部空白，不占用静止时的面板高度。
export const MAX_LIFT = 80

// 露头停在关闭位继续向下拖的橡皮筋幅度（px）
export const DOWN_RUBBER = 40

// 省略或使用 header 时按实测值露头，数值仅表示像素。
export function fixedPeekHeight(value ?: SheetProps['peekHeight']) : number | null {
	return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : null
}

// 卡片顶角的上限（px）：顶角缺省与底角对齐，底角超过它时取它
export const CARD_TOP_MAX = 32

export const positiveRadius = (radius : number | undefined, fallback : number = 0) : number => {
	return radius != null && Number.isFinite(radius) && radius > 0 ? radius : fallback
}

// 居中形态四周留白的阈值（px，取 iPad 日历分享面板压缩时的上下留白）：两侧留白收到它仍放不下宽度才退回手机形态；
// 下留白收到它就压矮卡片
export const CENTER_GAP = MIO_GAP_3XL

// 居中形态的迟滞量（px）：从手机形态切回居中时每边要多留这么多（已在居中则留白不小于阈值就保持），
// 拖窗口停在临界点时不会来回切
export const CENTER_HYST = 16

// 一次定几何的结果
export type SheetGeometry = {
	// 面板顶（页面内容区坐标，px）
	top : number
	// 面板高度（px）
	height : number
	// 收起位保留的高度（px）
	closedH : number
	// 关闭位的位移（px）：面板完全退到可见范围之外
	yClosed : number
}

// 布局、样式和原生裁剪使用相同的边距与圆角，其他字段由实例控制。
export type SheetFormProps = Pick<SheetProps, 'inset' | 'radius' | 'radiusBottom' | 'height' | 'liftEnabled'>

// 定几何的输入
export type SheetLayoutInput = {
	stackTop ?: number | null
	props : SheetFormProps
	// 多段抽屉的外层高度取最高档。
	anchorHeight ?: number
	// 自动高度：高度按内容自然高度走
	auto : boolean
	// 自然布局后的面板实高（px），仅用于手势与开合行程，未量时为 -1
	naturalH : number
	// 当前收起位可见的总高度（px）。
	closedH : number
}

// 面板四角的样式表圆角半径（px）
export type SheetRadii = { top : number, bottom : number }

// 原生曲率的形状：面板宽与四角半径（px）
export type SheetCornerShape = { width : number, top : number, bottom : number }

export type SheetFormStyle = { left : string, right : string }

export type SheetForm = {
	// 居中：卡片在页面里上下左右居中、尺寸固定不随窗口变
	centered : boolean
	// 浮动面板在收起位仍保留内容和拖动入口。
	peek : boolean
	// 固定宽度（px）：居中形态为卡片宽度，贴底形态为 0；窗口放不放得下按它判
	cardWidth : number
	// 按窗口量测结果定几何
	layout : (win : SheetWindow, input : SheetLayoutInput) => SheetGeometry
	// 面板样式里由形态决定的部分：水平定位（左右边距，像素值）。
	// 宽度不在这里给——居中形态的宽度只写在形态的样式类里，切回贴底形态时才不用把复位值写回去；卡片因此有显式宽度，
	// 左右定位只挪位置、不改尺寸
	style : (win : SheetWindow, props : SheetFormProps) => SheetFormStyle
	// 面板显示中的修饰类（接在基类后）；参数=本形态在这个平台上用原生曲率
	cls : (customCorners : boolean) => string
	// 面板四角的样式表圆角；满宽的贴底形态返回 null
	radii : (win : SheetWindow, props : SheetFormProps) => SheetRadii | null
	// 原生连续曲率的形状；不用原生的形态返回 null
	corner : (win : SheetWindow, props : SheetFormProps) => SheetCornerShape | null
}
