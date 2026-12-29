import type { StyleValue } from 'vue'
import type { MioMotion } from '@/shared/mio/config/types/base'
import type { MioGlobalConfig } from '@/shared/mio/config/types/global'
import type { BackBehavior } from '@/utils/mio/components/overlay-layer'
import type { GlassOptions } from '@/utils/mio/components/glass'

export interface MioSheetProps {
	// 各形态共用的面板，包含背景、标题和正文。位移和尺寸由组件维护。
	rootClass?: string
	// 可用半透明 backgroundColor 和 backdropFilter 自定义磨砂背景。iOS 液态玻璃生效时优先使用原生背景。
	// 位移和尺寸由组件维护。
	rootStyle?: StyleValue
	// 展开状态，支持 v-model:visible，默认 false。
	visible?: boolean
	// 标题栏默认文案，省略时为空，可由 #title 覆盖。
	title?: string
	// 默认 true，允许默认关闭按钮、遮罩点击、返回键及下拉关闭。设为 false 时由调用方控制开合。
	closable?: boolean
	// 返回时拦截、关闭 Sheet 或放行页面返回。省略时沿用遮罩及 closable 的默认规则。
	backBehavior?: BackBehavior
	// 默认 true，允许拖动面板，受 closable 约束。
	draggable?: boolean
	// 默认 true，允许在正文顶部起手下拉收起。mio-refresh-scroll 启用刷新时优先刷新。
	// iOS 列表仍在顶部回弹时，本次下拉留给列表。归位后重新下拉可收起。
	// 微信端若本次滑动中途才到顶，需松手后重新下拉。
	closeOnContentDrag?: boolean
	// 省略时读取 mio-refresh-scroll 的顶部状态。原生 scroll-view 可传入 useSheetScroll() 的 atTop。
	// 显式传 false 禁止从正文下拉收起。固定高度的静态正文传 true 可下拉收起。
	bodyAtTop?: boolean | null
	// 默认 true，列表自行处理上滑和底部回弹。固定高度的静态正文传 false 可上提面板。
	bodyScrollable?: boolean
	// 必要动效保留跟手，开合和松手使用短缓动，不做越界拉伸。
	motion?: MioMotion
	// 默认 true。允许头部和静态正文越过展开位，产生上提阻尼和回弹。
	liftEnabled?: boolean
	// 默认 true。显示遮罩，并启用 Sheet 的返回键处理。
	overlay?: boolean
	// 独立贴底面板省略高度时随内容撑开，超出可用高度后正文内部滚动。
	// 自带 mio-refresh-scroll 或 scroll-view 的内容放入 #body，省略高度时占满可用空间。
	// 0 < height ≤ 1 按可用高度的比例计算，大于 1 按像素计算。height=1 开启上提时预留阻尼行程。
	// 居中形态按尺寸档定高。堆叠面板沿用栈的间距与高度规则。
	height?: number
	// 独立贴底抽屉的停靠高度，单位同 height，优先于 height。0 为完全收起。
	anchors?: number[]
	// 当前档位的原始值（如 0.3），支持 v-model:anchor。未指定时从最低展开档开始。
	anchor?: number
	// 头部形态：handle=把手，header=标题栏，none=顶部留白。默认 header。
	head?: string
	// drawer 为贴底抽屉（默认），card 为底角适配设备的同心卡片。
	// 大屏窗口足够宽时自动切换为居中卡片。此时按尺寸档布局，收起后隐藏整张卡片。
	mode?: 'drawer' | 'card'
	// 边界距（px）：卡片是面板与页面边缘的距离，默认 8
	inset?: number
	// 卡片的顶部圆角（px）：居中形态四角同值，默认取主圆角；iOS 26+ 贴底底角随窗口变化；手机上不传时与底角对齐，底角超过 32 时取 32
	radius?: number
	// 手机卡片的底角取不到屏幕圆角时的兜底半径（px），覆盖全局兜底
	radiusBottom?: number
	// 面板使用非交互玻璃背景，不接管拖动手势。
	glass?: GlassOptions
	// 省略时随默认 Q 弹关闭按钮启用。自定义玻璃插槽可显式开启。
	allowGlassOverflow?: boolean | null
}

export interface SheetConfig extends
	Pick<MioGlobalConfig, 'motion'>,
	Pick<MioSheetProps, 'inset' | 'radius'> {}

export type MioSheetEmit = {
	// 开合目标变化时通知调用方同步 v-model，可早于动画完成。
	(e : 'update:visible', value : boolean) : void
	// 只在目标档位变化时通知，拖动中不逐帧派发。
	(e : 'update:anchor', value : number) : void
	// 面板到达展开位时触发。中途反向会取消待发事件。
	(e : 'open') : void
	// 面板到达关闭位时触发。中途反向会取消待发事件。
	(e : 'close') : void
}

export type MioSheetExpose = {
	// 主动收起面板。
	close : () => void
}
