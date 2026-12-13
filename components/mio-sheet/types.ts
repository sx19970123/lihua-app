import type { StyleValue } from 'vue'
import type { BackBehavior } from '@/utils/mio/components/back-manager'
// @mio:standard
import type { GlassOptions } from '@/utils/mio/components/glass'
// @mio:end

export interface MioSheetProps {
	// 各形态共用的面板，包含背景、标题和正文。位移和尺寸由组件维护。
	rootClass?: string
	// 可见面板的附加样式，位移和尺寸由组件维护。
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
	// 微信端若本次滑动中途才到顶，需松手后重新下拉。
	closeOnContentDrag?: boolean
	// 省略时读取 mio-refresh-scroll 的顶部状态。原生 scroll-view 可用 useSheetScroll() 手动传入边界。
	// 显式传 false 禁止从正文下拉收起。静态正文传 true 可下拉收起。
	bodyAtTop?: boolean | null
	// 省略时读取 mio-refresh-scroll 的底部及分页状态。微信滚动正文到底后继续上推不触发面板阻尼。
	bodyAtBottom?: boolean | null
	// 正文是否可纵向滚动。静态正文或内容短于滚动视口时传 false，允许正文触发上提阻尼。
	bodyScrollable?: boolean
	// 默认 true。允许越过展开位并产生上提阻尼和回弹。微信小程序仅头部和静态正文支持。
	liftEnabled?: boolean
	// 默认 true。显示遮罩，并启用 Sheet 的返回键处理。
	overlay?: boolean
	// 省略时顶部留白；0 < height ≤ 1 按可用高度的比例计算，大于 1 按像素计算。
	// height=1 且开启上提时，顶部预留阻尼行程。贴底叠层的后续面板按相邻层顶边和间距定高。
	// 居中形态按尺寸档定高。
	height?: number
	// 默认 false。开启后按头部和默认插槽内容的自然高度量高，封顶为可用高度并覆盖 height。居中形态忽略此项。
	// 使用滚动容器时，由调用方为面板指定高度。
	autoHeight?: boolean
	// 头部形态：handle=把手，header=标题栏，none=顶部留白。不传时露头形态为 handle，否则为 header
	head?: string
	// drawer：贴底抽屉（默认）；peek：收起时露出头部；card：与屏幕边缘留出间距的贴底卡片。
	// 大屏窗口足够宽时自动切换为居中卡片。此时按尺寸档布局，收起后隐藏整张卡片。
	mode?: string
	// 边界距（px）：卡片是面板与页面边缘的距离，默认 8
	inset?: number
	// 卡片的顶部圆角（px）：居中形态四角同值，默认取主圆角；iOS 26+ 贴底底角随窗口变化；手机上不传时与底角对齐，底角超过 32 时取 32
	radius?: number
	// 手机卡片的底角取不到屏幕圆角时的兜底半径（px），覆盖全局兜底
	radiusBottom?: number
	// @mio:standard
	// 面板使用非交互玻璃背景，不接管拖动手势。
	glass?: GlassOptions
	// 省略时随默认 Q 弹关闭按钮启用。自定义玻璃插槽可显式开启。
	allowGlassOverflow?: boolean | null
	// @mio:end
}

export type MioSheetEmit = {
	// 开合目标变化时通知调用方同步 v-model，可早于动画完成。
	(e : 'update:visible', value : boolean) : void
	// 面板到达展开位时触发。中途反向会取消待发事件。
	(e : 'open') : void
	// 面板到达关闭位时触发，Peek 回到露头位也算。中途反向会取消待发事件。
	(e : 'close') : void
}

export type MioSheetExpose = {
	// 主动收起面板，Peek 回到露头位。
	close : () => void
	// 自动高度模式下重新测量插槽。
	fit : () => void
	// 按内容动画的逐帧增量调整高度，单位 px。
	fitBy : (delta : number) => void
}
