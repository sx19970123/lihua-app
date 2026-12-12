// 居中：宽窗口上的形态，卡片按整个窗口上下左右居中、宽高固定不随窗口变。尺寸档按屏幕短边选（设备定了就不随拖窗口变）：
// 大平板 / 平板 / 小平板与折叠屏展开态三档，手机上的卡片形态切到居中时用小号。
// 四周留白有阈值：窗口变矮时上下留白同步收窄，下留白收到阈值后卡片压矮；窗口变窄时左右留白同步收窄，
// 收到阈值仍放不下宽度才退回手机形态。
// 卡片宽度只写在样式类的档位修饰类里（须与这里同值）：写层的内联不写宽度，切回贴底形态时不用复位；
// 窗口再怎么变、读数再怎么滞后，卡片的宽度都不会变。高度与位置（top/left）与贴底形态走同一条路——按量到的窗口下发像素值，
// 拖窗口时比读数慢一拍再居中。
// 不用百分比与负外边距居中、高度不写进类里：iOS 拍平引擎对面板这种父节点高度为 0 的 fixed 元素，纵向百分比会解析成 0，
// 类里的高度不落（模拟器实测）
import { CENTER_GAP, MAX_LIFT, positiveRadius } from './sheet-form'
import type { SheetForm, SheetGeometry, SheetLayoutInput } from './sheet-form'
import type { SheetWindow } from '../core/sheet-window'
import type { SheetProps } from '../sheet-context'
import { MIO_RADIUS } from '@/utils/mio/tokens'

// 一档卡片的宽高（px）
export type CenterSize = { width : number, height : number }

// 三档尺寸：宽高比同为约 1.135
export const CENTER_LG : CenterSize = { width: 578, height: 656 }
export const CENTER_MD : CenterSize = { width: 500, height: 568 }
export const CENTER_SM : CenterSize = { width: 420, height: 476 }
// 小号：手机上的卡片形态切到居中时用，约为大号的三分之二
export const CENTER_SMALL : CenterSize = { width: 360, height: 420 }

// 尺寸档按屏幕短边分（px）：不小于 LG_MIN 用大号，不小于 MD_MIN 用中号，否则小号
export const CENTER_LG_MIN = 1000
export const CENTER_MD_MIN = 780

const px = (n : number) : string => n + 'px'

// 建一个居中形态：tier=尺寸档的修饰类后缀（小号为 small）
const createCenterForm = (name : string, tier : string, size : CenterSize) : SheetForm => {
	return {
		name,
		centered : true,
		peek : false,
		autoHeight : false,
		cardWidth : (_props : SheetProps) : number => size.width,
		enterCap : true,
		// 卡片按整个窗口上下居中（页面根之上还有原生导航栏：origin），顶不越过内容区顶（导航栏之下）。
		// 窗口变矮时卡片可压矮，给底部留白和可选的上提行程让位。
		// 定出的面板顶与高度交给写层按像素下发
		layout : (win : SheetWindow, input : SheetLayoutInput) : SheetGeometry => {
			// 页面根的高、整个窗口的高
			const rootH = win.areaTop + win.areaH + win.barBottom
			const fullH = win.fullH
			let height = Math.max(1, Math.min(size.height, rootH - CENTER_GAP * 2))
			// 矮窗口也给上提留出空间，必要时从卡片高度里让出。
			const liftRoom = Math.max(0, Math.min(MAX_LIFT, win.areaH - CENTER_GAP - 1))
			const topMin = win.areaTop + (input.props.liftEnabled === true ? liftRoom : 0)
			const top = Math.max(topMin, Math.round((fullH - height) / 2) - win.origin)
			if (rootH - top - height < CENTER_GAP) {
				height = Math.max(1, rootH - top - CENTER_GAP)
			}
			return {
				top,
				height,
				closedH : 0,
				// 关闭位：面板顶落到页面根底，整块在页面之外
				yClosed : rootH - top
			}
		},
		// 左右：卡片宽度之外的宽度两侧平分；右边显式写 0，盖掉卡片形态留下的边界距
		style : (win : SheetWindow, _props : SheetProps) => {
			return { left: px(Math.max(0, Math.round((win.width - size.width) / 2))), right: '0px' }
		},
		cls : (_customCorners : boolean) : string => {
			return 'mio-sheet-panel-card mio-sheet-panel-center mio-sheet-panel-center--' + tier
		},
		// 四角同半径：传了 radius 用传的，默认取主圆角
		radii : (_win : SheetWindow, props : SheetProps) : { top : number, bottom : number } => {
			const r = positiveRadius(props.radius, MIO_RADIUS)
			return { top: r, bottom: r }
		},
		// 圆角小，样式表圆角足够，不用原生曲率
		corner : (_win : SheetWindow, _props : SheetProps) => {
			return null
		}
	}
}

export const centerLg = createCenterForm('center-lg', 'lg', CENTER_LG)
export const centerMd = createCenterForm('center-md', 'md', CENTER_MD)
export const centerSm = createCenterForm('center-sm', 'sm', CENTER_SM)
export const centerSmall = createCenterForm('center-small', 'small', CENTER_SMALL)
